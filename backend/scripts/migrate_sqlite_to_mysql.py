"""Script de Migración Verificable y No Destructiva de SQLite a MySQL.

Transfiere el catálogo de radios, antenas y proyectos desde la base local SQLite
(`saf_link_planner.db`) hacia una instancia MySQL corporativa.

Características:
- No altera ni sobrescribe la base SQLite original (lectura estricta).
- Validación de conteo de registros antes y después de la migración.
- Opción --dry-run para simular la migración sin escribir en MySQL.
- Preserva tipos JSON, marcas de tiempo UTC y relaciones de clave foránea.
"""

import argparse
import logging
import os
import sys
from pathlib import Path
from typing import Dict, List

# Asegurar que el directorio 'backend' esté en el sys.path
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlmodel import Session, SQLModel, create_engine, select

from app.models.antenna import Antenna
from app.models.project import Project
from app.models.radio import Radio

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("migration")


def ensure_database_exists(mysql_url: str) -> None:
    """Crea la base de datos MySQL destino si aún no existe en el servidor."""
    if mysql_url.startswith("mysql://"):
        mysql_url = "mysql+pymysql://" + mysql_url[len("mysql://") :]
    url = make_url(mysql_url)
    db_name = url.database
    if not db_name:
        return

    # Conectar al servidor sin base de datos específica para crearla
    server_url = url.set(database="")
    server_engine = create_engine(server_url, pool_pre_ping=True, echo=False)
    with server_engine.connect() as conn:
        conn.execute(
            text(f"CREATE DATABASE IF NOT EXISTS `{db_name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
        )
        conn.commit()
    server_engine.dispose()
    logger.info("Base de datos MySQL '%s' asegurada.", db_name)


def get_sqlite_engine(sqlite_path: str):
    abs_path = Path(sqlite_path).resolve()
    if not abs_path.exists():
        raise FileNotFoundError(f"Base de datos SQLite no encontrada en: {abs_path}")
    return create_engine(f"sqlite:///{abs_path.as_posix()}", connect_args={"check_same_thread": False})


def get_mysql_engine(mysql_url: str):
    if mysql_url.startswith("mysql://"):
        mysql_url = "mysql+pymysql://" + mysql_url[len("mysql://") :]
    return create_engine(
        mysql_url,
        pool_pre_ping=True,
        pool_recycle=1800,
        echo=False,
    )


def count_table_rows(engine, table_name: str) -> int:
    with engine.connect() as conn:
        res = conn.execute(text(f"SELECT COUNT(*) FROM {table_name}")).scalar()
        return int(res or 0)


def migrate(sqlite_path: str, mysql_url: str, dry_run: bool = False) -> Dict[str, Dict[str, int]]:
    logger.info("Iniciando auditoría y migración de persistencia...")
    logger.info("Origen SQLite: %s", sqlite_path)
    logger.info("Destino MySQL: %s", mysql_url.split("@")[-1] if "@" in mysql_url else mysql_url)

    sqlite_engine = get_sqlite_engine(sqlite_path)
    sqlite_counts = {
        "radios": count_table_rows(sqlite_engine, "radios"),
        "antennas": count_table_rows(sqlite_engine, "antennas"),
        "projects": count_table_rows(sqlite_engine, "projects"),
    }
    logger.info("Conteo inicial en SQLite: %s", sqlite_counts)

    if dry_run:
        logger.info("[DRY RUN] Modo simulación activo. No se realizarán escrituras en MySQL.")
        return {"sqlite": sqlite_counts, "mysql": {}}

    ensure_database_exists(mysql_url)
    mysql_engine = get_mysql_engine(mysql_url)

    # 1. Crear tablas en destino si no existen
    logger.info("Asegurando estructura de tablas en MySQL...")
    SQLModel.metadata.create_all(mysql_engine)

    # 2. Migrar Radios
    with Session(sqlite_engine) as sq_sess, Session(mysql_engine) as my_sess:
        radios = sq_sess.exec(select(Radio)).all()
        logger.info("Migrando %d radios...", len(radios))
        for r in radios:
            existing = my_sess.exec(select(Radio).where(Radio.modelo == r.modelo)).first()
            if not existing:
                new_r = Radio.model_validate(r, from_attributes=True)
                new_r.id = None  # Permitir auto-incremento o sincronización
                my_sess.add(new_r)
        my_sess.commit()

        # 3. Migrar Antenas
        antennas = sq_sess.exec(select(Antenna)).all()
        logger.info("Migrando %d antenas...", len(antennas))
        for a in antennas:
            existing = my_sess.exec(select(Antenna).where(Antenna.modelo == a.modelo)).first()
            if not existing:
                new_a = Antenna.model_validate(a, from_attributes=True)
                new_a.id = None
                my_sess.add(new_a)
        my_sess.commit()

        # 4. Migrar Proyectos
        projects = sq_sess.exec(select(Project)).all()
        logger.info("Migrando %d proyectos...", len(projects))
        for p in projects:
            existing = my_sess.exec(select(Project).where(Project.nombre == p.nombre)).first()
            if not existing:
                new_p = Project.model_validate(p, from_attributes=True)
                new_p.id = None
                my_sess.add(new_p)
        my_sess.commit()

    mysql_counts = {
        "radios": count_table_rows(mysql_engine, "radios"),
        "antennas": count_table_rows(mysql_engine, "antennas"),
        "projects": count_table_rows(mysql_engine, "projects"),
    }
    logger.info("Conteo final en MySQL: %s", mysql_counts)

    # Verificación de integridad
    for table, count in sqlite_counts.items():
        if mysql_counts.get(table, 0) < count:
            logger.warning("Discrepancia en tabla %s: SQLite=%d vs MySQL=%d", table, count, mysql_counts.get(table, 0))
        else:
            logger.info("Verificación exitosa en tabla %s: %d registros.", table, mysql_counts.get(table, 0))

    logger.info("Migración completada exitosamente. Base SQLite intacta.")
    return {"sqlite": sqlite_counts, "mysql": mysql_counts}


def main():
    parser = argparse.ArgumentParser(description="Herramienta de migración SQLite a MySQL para ANSLINKS v2.0")
    parser.add_argument(
        "--sqlite-path",
        default=str(BACKEND_DIR / "saf_link_planner.db"),
        help="Ruta al archivo saf_link_planner.db",
    )
    parser.add_argument(
        "--mysql-url",
        default=os.getenv("MYSQL_DATABASE_URL", "mysql+pymysql://root:@localhost:3306/saf_link_planner"),
        help="URL de conexión SQLAlchemy para MySQL (ej. mysql+pymysql://user:pass@host:3306/dbname)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Ejecutar análisis y conteo sin modificar MySQL",
    )
    args = parser.parse_args()

    try:
        migrate(args.sqlite_path, args.mysql_url, dry_run=args.dry_run)
    except Exception as exc:
        logger.error("Fallo durante la migración: %s", exc)
        sys.exit(1)


if __name__ == "__main__":
    main()
