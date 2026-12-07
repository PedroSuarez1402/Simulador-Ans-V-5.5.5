"""Script idempotente de migración de usuarios: `ans_radio.users` -> `ans_core.users`.

Lee los usuarios existentes de la BD de Radio Enlaces (`ans_radio.users`) y los inserta
de forma segura en `ans_core.users` asignando el rol `Ingeniero Integral` por defecto
(o `Super Admin` si el correo coincide con `INITIAL_ADMIN_EMAIL` de `ans-core`).
Preserva `full_name`, `avatar_url`, `google_id` y `password_hash` sin sobrescribir usuarios
ya existentes en `ans_core`.
"""

import logging
import os
import sys
import uuid
from pathlib import Path
from typing import Dict, Optional

import pymysql
from dotenv import dotenv_values
from sqlalchemy.engine import make_url

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import settings

logging.basicConfig(level=logging.INFO, format="%(levelname)s [%(name)s] %(message)s")
logger = logging.getLogger("migrate_users_to_ans_core")

DEFAULT_CORE_ENV_PATH = Path("c:/laragon/www/ans-core/backend/.env")


def _resolve_initial_admin_email() -> str:
    env_email = (os.environ.get("INITIAL_ADMIN_EMAIL") or "").strip().lower()
    if env_email:
        return env_email

    local_env_path = BACKEND_DIR / ".env"
    if local_env_path.exists():
        try:
            local_env = dotenv_values(local_env_path)
            local_email = str(local_env.get("INITIAL_ADMIN_EMAIL") or "").strip().lower()
            if local_email:
                return local_email
        except OSError:
            pass

    if DEFAULT_CORE_ENV_PATH.exists():
        try:
            core_env = dotenv_values(DEFAULT_CORE_ENV_PATH)
            file_email = str(core_env.get("INITIAL_ADMIN_EMAIL") or "").strip().lower()
            if file_email:
                return file_email
        except OSError:
            pass
    return ""


def _resolve_mysql_params(raw_url: str, default_db: str) -> Dict[str, object]:
    normalized = raw_url.strip()
    if normalized.startswith("mysql://"):
        normalized = "mysql+pymysql://" + normalized[len("mysql://") :]
    url = make_url(normalized)
    return {
        "host": url.host or "localhost",
        "port": int(url.port or 3306),
        "user": url.username or "root",
        "password": url.password or "",
        "database": url.database or default_db,
    }


def _connect_core_db() -> pymysql.connections.Connection:
    explicit_core_url = (os.environ.get("ANS_CORE_DATABASE_URL") or "").strip()
    if explicit_core_url:
        params = _resolve_mysql_params(explicit_core_url, "ans_core")
    else:
        params = _resolve_mysql_params(settings.get_database_url(), "ans_radio")
        params["database"] = (os.environ.get("ANS_CORE_DB_NAME") or "ans_core").strip()

    return pymysql.connect(
        host=str(params["host"]),
        port=int(params["port"]),
        user=str(params["user"]),
        password=str(params["password"]),
        database=str(params["database"]),
        charset="utf8mb4",
        autocommit=False,
        cursorclass=pymysql.cursors.DictCursor,
    )


def _connect_radio_db() -> pymysql.connections.Connection:
    params = _resolve_mysql_params(settings.get_database_url(), "ans_radio")
    return pymysql.connect(
        host=str(params["host"]),
        port=int(params["port"]),
        user=str(params["user"]),
        password=str(params["password"]),
        database=str(params["database"]),
        charset="utf8mb4",
        autocommit=False,
        cursorclass=pymysql.cursors.DictCursor,
    )


def main() -> int:
    initial_admin_email = _resolve_initial_admin_email()
    radio_conn = _connect_radio_db()
    core_conn = _connect_core_db()

    try:
        with core_conn.cursor() as core_cur:
            core_cur.execute(
                "SELECT id, name FROM roles WHERE name IN (%s, %s)",
                ("Ingeniero Integral", "Super Admin"),
            )
            roles_rows = core_cur.fetchall()

        roles_by_name = {row["name"]: int(row["id"]) for row in roles_rows}
        default_role_id = roles_by_name.get("Ingeniero Integral")
        super_admin_role_id = roles_by_name.get("Super Admin")

        if default_role_id is None:
            raise RuntimeError(
                "No se encontró el rol 'Ingeniero Integral' en ans_core.roles. "
                "Ejecuta primero el seeder de ans-core."
            )

        with radio_conn.cursor() as radio_cur:
            radio_cur.execute(
                "SELECT id, email, nombre, foto_url, google_sub, password_hash, is_active "
                "FROM users ORDER BY id ASC"
            )
            local_users = radio_cur.fetchall()

        logger.info(
            "Procesando %d usuario(s) desde Radio Enlaces hacia ans_core...",
            len(local_users),
        )

        migrated_count = 0
        updated_nulls_count = 0
        skipped_count = 0
        error_count = 0

        with core_conn.cursor() as core_cur:
            for user in local_users:
                clean_email = str(user.get("email") or "").strip().lower()
                if not clean_email:
                    skipped_count += 1
                    continue

                try:
                    core_cur.execute(
                        "SELECT id, avatar_url, google_id, password_hash "
                        "FROM users WHERE LOWER(email) = %s LIMIT 1",
                        (clean_email,),
                    )
                    existing = core_cur.fetchone()

                    safe_google_id: Optional[str] = (
                        str(user["google_sub"]).strip()[:120]
                        if user.get("google_sub")
                        else None
                    )
                    if safe_google_id:
                        core_cur.execute(
                            "SELECT id FROM users WHERE google_id = %s LIMIT 1",
                            (safe_google_id,),
                        )
                        google_conflict = core_cur.fetchone()
                        if google_conflict and (
                            existing is None or google_conflict["id"] != existing["id"]
                        ):
                            safe_google_id = None

                    safe_avatar = (
                        str(user["foto_url"]).strip()[:500] if user.get("foto_url") else None
                    )
                    safe_password_hash = (
                        str(user["password_hash"]).strip()[:255]
                        if user.get("password_hash")
                        else None
                    )

                    if existing is not None:
                        # No sobrescribir usuarios existentes en ans_core; solo completar campos NULL faltantes
                        fields_to_fill = []
                        params = []
                        if not existing.get("avatar_url") and safe_avatar:
                            fields_to_fill.append("avatar_url = %s")
                            params.append(safe_avatar)
                        if not existing.get("google_id") and safe_google_id:
                            fields_to_fill.append("google_id = %s")
                            params.append(safe_google_id)
                        if not existing.get("password_hash") and safe_password_hash:
                            fields_to_fill.append("password_hash = %s")
                            params.append(safe_password_hash)

                        if fields_to_fill:
                            params.append(existing["id"])
                            core_cur.execute(
                                f"UPDATE users SET {', '.join(fields_to_fill)}, updated_at = NOW(3) "
                                "WHERE id = %s",
                                tuple(params),
                            )
                            core_conn.commit()
                            updated_nulls_count += 1
                        else:
                            skipped_count += 1
                        continue

                    is_initial_admin = (
                        bool(initial_admin_email)
                        and clean_email == initial_admin_email
                        and super_admin_role_id is not None
                    )
                    assigned_role_id = (
                        super_admin_role_id if is_initial_admin else default_role_id
                    )
                    full_name = (
                        str(user.get("nombre") or "").strip()
                        or clean_email.split("@", 1)[0]
                    )[:150]
                    status_flag = 1 if bool(user.get("is_active", True)) else 0
                    new_core_id = str(uuid.uuid4())

                    core_cur.execute(
                        """
                        INSERT INTO users (
                            id, email, full_name, avatar_url, google_id,
                            password_hash, status, role_id, created_at, updated_at
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, NOW(3), NOW(3))
                        """,
                        (
                            new_core_id,
                            clean_email,
                            full_name,
                            safe_avatar,
                            safe_google_id,
                            safe_password_hash,
                            status_flag,
                            assigned_role_id,
                        ),
                    )
                    core_conn.commit()
                    migrated_count += 1
                except Exception as exc:
                    core_conn.rollback()
                    error_count += 1
                    logger.error("Error migrando %s: %s", clean_email, exc)

        logger.info(
            "Resumen migración -> Total: %d | Insertados: %d | Completados (NULLs): %d | Existentes omitidos: %d | Errores: %d",
            len(local_users),
            migrated_count,
            updated_nulls_count,
            skipped_count,
            error_count,
        )
        return 1 if error_count > 0 else 0
    finally:
        radio_conn.close()
        core_conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
