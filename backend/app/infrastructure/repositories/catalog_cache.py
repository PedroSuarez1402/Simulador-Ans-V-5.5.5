"""Caché thread-safe en memoria con TTL para el catálogo de Radios y Antenas."""

from __future__ import annotations

import threading
import time
from typing import Dict, List, Optional, Tuple

from sqlmodel import Session, select

from app.infrastructure.database.models.antenna import Antenna
from app.infrastructure.database.models.radio import Radio

CATALOG_CACHE_TTL_SECONDS = 60.0

_lock = threading.Lock()
_radios_cache: Dict[str, Tuple[float, List[Radio], Dict[int, Radio]]] = {}
_antennas_cache: Dict[str, Tuple[float, List[Antenna], Dict[int, Antenna]]] = {}


def _db_cache_key(session: Optional[Session]) -> Optional[str]:
    """Retorna la clave de motor DB o None si es SQLite en memoria (tests aislados)."""
    if session is None:
        return None
    try:
        bind = session.get_bind()
        url_str = str(getattr(bind, "url", ""))
        if not url_str or ":memory:" in url_str or url_str == "sqlite://":
            return None
        return url_str
    except Exception:
        return None


def _clone_radios(rows: List[Radio]) -> List[Radio]:
    return [Radio.model_construct(**r.model_dump()) for r in rows]


def _clone_antennas(rows: List[Antenna]) -> List[Antenna]:
    return [Antenna.model_construct(**a.model_dump()) for a in rows]


def get_cached_radios(session: Session) -> List[Radio]:
    """Retorna todos los radios desde caché en RAM (60s TTL) o consulta MySQL."""
    db_key = _db_cache_key(session)
    if db_key is None:
        return list(session.exec(select(Radio)).all())

    now = time.monotonic()
    with _lock:
        entry = _radios_cache.get(db_key)
        if entry is not None and entry[0] > now:
            return entry[1]

    fresh = _clone_radios(list(session.exec(select(Radio)).all()))
    by_id = {int(r.id): r for r in fresh if r.id is not None}
    with _lock:
        _radios_cache[db_key] = (time.monotonic() + CATALOG_CACHE_TTL_SECONDS, fresh, by_id)
    return fresh


def get_cached_antennas(session: Session) -> List[Antenna]:
    """Retorna todas las antenas desde caché en RAM (60s TTL) o consulta MySQL."""
    db_key = _db_cache_key(session)
    if db_key is None:
        return list(session.exec(select(Antenna)).all())

    now = time.monotonic()
    with _lock:
        entry = _antennas_cache.get(db_key)
        if entry is not None and entry[0] > now:
            return entry[1]

    fresh = _clone_antennas(list(session.exec(select(Antenna)).all()))
    by_id = {int(a.id): a for a in fresh if a.id is not None}
    with _lock:
        _antennas_cache[db_key] = (time.monotonic() + CATALOG_CACHE_TTL_SECONDS, fresh, by_id)
    return fresh


def get_cached_radio_by_id(session: Optional[Session], radio_id: Optional[int]) -> Optional[Radio]:
    """Obtiene un Radio por ID aprovechando la caché del catálogo."""
    if session is None or radio_id is None:
        return None
    db_key = _db_cache_key(session)
    if db_key is None:
        return session.get(Radio, radio_id)

    now = time.monotonic()
    with _lock:
        entry = _radios_cache.get(db_key)
        if entry is not None and entry[0] > now:
            return entry[2].get(int(radio_id))

    get_cached_radios(session)
    with _lock:
        entry = _radios_cache.get(db_key)
        return entry[2].get(int(radio_id)) if entry is not None else None


def get_cached_antenna_by_id(
    session: Optional[Session], antenna_id: Optional[int]
) -> Optional[Antenna]:
    """Obtiene una Antena por ID aprovechando la caché del catálogo."""
    if session is None or antenna_id is None:
        return None
    db_key = _db_cache_key(session)
    if db_key is None:
        return session.get(Antenna, antenna_id)

    now = time.monotonic()
    with _lock:
        entry = _antennas_cache.get(db_key)
        if entry is not None and entry[0] > now:
            return entry[2].get(int(antenna_id))

    get_cached_antennas(session)
    with _lock:
        entry = _antennas_cache.get(db_key)
        return entry[2].get(int(antenna_id)) if entry is not None else None


def invalidate_radios_cache() -> None:
    """Invalida todas las entradas cacheadas de Radios tras mutaciones CRUD/ingesta."""
    with _lock:
        _radios_cache.clear()


def invalidate_antennas_cache() -> None:
    """Invalida todas las entradas cacheadas de Antenas tras mutaciones CRUD/ingesta."""
    with _lock:
        _antennas_cache.clear()


def invalidate_all_catalog_caches() -> None:
    """Limpia las cachés en memoria de Radios y Antenas."""
    with _lock:
        _radios_cache.clear()
        _antennas_cache.clear()
