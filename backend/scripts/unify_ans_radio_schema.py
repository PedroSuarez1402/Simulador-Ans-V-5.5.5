"""Script idempotente de unificación de esquema MySQL hacia `ans_radio`.

1. Crea la base de datos aislada `ans_radio` (utf8mb4_unicode_ci) si no existe.
2. Ejecuta las migraciones de Alembic (`upgrade head`) sobre `ans_radio`.
3. Si existe el esquema previo `anslinks_v2` (u origen definido en `SOURCE_RADIO_DB`),
   copia de forma idempotente `radios`, `antennas`, `users` y `projects` preservando
   exactamente los mismos IDs primarios y llaves foráneas sin eliminar el origen.
"""

import logging
import os
import sys
from pathlib import Path
from typing import Dict, List

import pymysql
from alembic import command
from alembic.config import Config
from sqlalchemy.engine import make_url

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import settings
from app.core.database import init_db

logging.basicConfig(level=logging.INFO, format="%(levelname)s [%(name)s] %(message)s")
logger = logging.getLogger("unify_ans_radio_schema")

TABLES_IN_FK_ORDER = ("radios", "antennas", "users", "projects")


def _connect_mysql_from_settings(database: str | None = None) -> pymysql.connections.Connection:
    url = make_url(settings.get_database_url())
    if not url.drivername.startswith("mysql"):
        raise RuntimeError(f"Se requiere MySQL en DATABASE_URL, recibido: {url.drivername}")

    return pymysql.connect(
        host=url.host or "localhost",
        port=int(url.port or 3306),
        user=url.username or "root",
        password=url.password or "",
        database=database,
        charset="utf8mb4",
        autocommit=False,
    )


def _get_existing_databases(conn: pymysql.connections.Connection) -> set[str]:
    with conn.cursor() as cur:
        cur.execute("SHOW DATABASES")
        return {row[0] for row in cur.fetchall()}


def _get_table_columns(
    conn: pymysql.connections.Connection, db_name: str, table_name: str
) -> List[str]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT COLUMN_NAME
            FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s
            ORDER BY ORDINAL_POSITION
            """,
            (db_name, table_name),
        )
        return [row[0] for row in cur.fetchall()]


def _get_tables(conn: pymysql.connections.Connection, db_name: str) -> set[str]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT TABLE_NAME
            FROM INFORMATION_SCHEMA.TABLES
            WHERE TABLE_SCHEMA = %s AND TABLE_TYPE = 'BASE TABLE'
            """,
            (db_name,),
        )
        return {row[0] for row in cur.fetchall()}


def _run_alembic_upgrade() -> None:
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", settings.get_database_url())
    command.upgrade(alembic_cfg, "head")


def _copy_table_preserving_ids(
    conn: pymysql.connections.Connection,
    source_db: str,
    target_db: str,
    table_name: str,
) -> Dict[str, int]:
    source_cols = _get_table_columns(conn, source_db, table_name)
    target_cols = set(_get_table_columns(conn, target_db, table_name))
    common_cols = [col for col in source_cols if col in target_cols]

    if not common_cols:
        return {"source_count": 0, "inserted_or_kept": 0, "target_count": 0}

    cols_sql = ", ".join(f"`{c}`" for c in common_cols)
    with conn.cursor() as cur:
        cur.execute(f"SELECT COUNT(*) FROM `{source_db}`.`{table_name}`")
        source_count = int(cur.fetchone()[0])

        if source_count > 0:
            cur.execute(
                f"INSERT IGNORE INTO `{target_db}`.`{table_name}` ({cols_sql}) "
                f"SELECT {cols_sql} FROM `{source_db}`.`{table_name}`"
            )
            inserted = int(cur.rowcount or 0)
        else:
            inserted = 0

        if "id" in common_cols:
            cur.execute(f"SELECT COALESCE(MAX(`id`), 0) + 1 FROM `{target_db}`.`{table_name}`")
            next_ai = int(cur.fetchone()[0])
            cur.execute(f"ALTER TABLE `{target_db}`.`{table_name}` AUTO_INCREMENT = %s", (next_ai,))

        cur.execute(f"SELECT COUNT(*) FROM `{target_db}`.`{table_name}`")
        target_count = int(cur.fetchone()[0])

    conn.commit()
    return {
        "source_count": source_count,
        "inserted_or_kept": inserted,
        "target_count": target_count,
    }


def main() -> None:
    target_url = make_url(settings.get_database_url())
    target_db = target_url.database or "ans_radio"
    source_db = os.environ.get("SOURCE_RADIO_DB", "anslinks_v2").strip()

    root_conn = _connect_mysql_from_settings(database=None)
    try:
        with root_conn.cursor() as cur:
            cur.execute(
                f"CREATE DATABASE IF NOT EXISTS `{target_db}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
        root_conn.commit()
        logger.info("Esquema '%s' verificado/creado en MySQL.", target_db)
    finally:
        root_conn.close()

    _run_alembic_upgrade()
    init_db()
    logger.info("Migraciones Alembic y tablas base aplicadas sobre '%s'.", target_db)

    sync_conn = _connect_mysql_from_settings(database=target_db)
    try:
        databases = _get_existing_databases(sync_conn)
        if not source_db or source_db == target_db or source_db not in databases:
            logger.info(
                "No se requiere copia desde esquema origen '%s' (ausente o igual al destino).",
                source_db,
            )
            return

        source_tables = _get_tables(sync_conn, source_db)
        target_tables = _get_tables(sync_conn, target_db)

        for table_name in TABLES_IN_FK_ORDER:
            if table_name not in source_tables or table_name not in target_tables:
                continue
            stats = _copy_table_preserving_ids(sync_conn, source_db, target_db, table_name)
            logger.info(
                "Tabla %s.%s -> %s.%s | origen=%d | insertados=%d | total_destino=%d",
                source_db,
                table_name,
                target_db,
                table_name,
                stats["source_count"],
                stats["inserted_or_kept"],
                stats["target_count"],
            )
    finally:
        sync_conn.close()


if __name__ == "__main__":
    main()
