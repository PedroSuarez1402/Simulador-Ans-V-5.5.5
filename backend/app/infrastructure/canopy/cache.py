"""Caché LRU en memoria con TTL acotado y diagnóstico para dosel arbóreo y edificaciones."""

import copy
from collections import OrderedDict
import threading
import time
from typing import Any, Dict, Tuple

from app.core.config import settings


def _clone_cached_data(data: Any) -> Any:
    """Clonación defensiva eficiente sin la sobrecarga de deepcopy."""
    if isinstance(data, list):
        return [float(x) if isinstance(x, (int, float)) else x for x in data]
    if isinstance(data, tuple):
        return tuple(_clone_cached_data(x) for x in data)
    return copy.deepcopy(data)


class BoundedTTLCache:
    """Caché LRU en memoria con expiración temporal (TTL), límite acotado y seguridad multihilo."""

    def __init__(self, maxsize: int = 500, ttl_seconds: float = 86400.0, name: str = "cache"):
        self.maxsize = max(1, int(maxsize))
        self.ttl_seconds = max(0.0, float(ttl_seconds))
        self.name = name
        self._store: OrderedDict[str, Tuple[float, Any]] = OrderedDict()
        self._lock = threading.Lock()
        self._hits = 0
        self._misses = 0
        self._evictions = 0
        self._expirations = 0

    def get(self, key: str, default: Any = None) -> Any:
        with self._lock:
            if key not in self._store:
                self._misses += 1
                return default
            inserted_at, val = self._store[key]
            if self.ttl_seconds > 0 and (time.time() - inserted_at) > self.ttl_seconds:
                del self._store[key]
                self._expirations += 1
                self._misses += 1
                return default
            self._store.move_to_end(key)
            self._hits += 1

        return _clone_cached_data(val)

    def set(self, key: str, val: Any) -> None:
        cloned = _clone_cached_data(val)
        with self._lock:
            if key in self._store:
                self._store.move_to_end(key)
            self._store[key] = (time.time(), cloned)
            if len(self._store) > self.maxsize:
                self._store.popitem(last=False)
                self._evictions += 1

    def __contains__(self, key: str) -> bool:
        with self._lock:
            if key not in self._store:
                return False
            inserted_at, _ = self._store[key]
            if self.ttl_seconds > 0 and (time.time() - inserted_at) > self.ttl_seconds:
                del self._store[key]
                self._expirations += 1
                return False
            return True

    def __getitem__(self, key: str) -> Any:
        res = self.get(key)
        if res is None:
            raise KeyError(key)
        return res

    def __setitem__(self, key: str, val: Any) -> None:
        self.set(key, val)

    def __len__(self) -> int:
        with self._lock:
            return len(self._store)

    def invalidate(self, key: str) -> bool:
        with self._lock:
            if key in self._store:
                del self._store[key]
                return True
            return False

    def clear(self, reset_stats: bool = False) -> None:
        with self._lock:
            self._store.clear()
            if reset_stats:
                self._hits = 0
                self._misses = 0
                self._evictions = 0
                self._expirations = 0

    def get_stats(self) -> Dict[str, Any]:
        with self._lock:
            total_queries = self._hits + self._misses
            hit_ratio = round((self._hits / total_queries) * 100, 2) if total_queries > 0 else 0.0
            return {
                "name": self.name,
                "current_size": len(self._store),
                "maxsize": self.maxsize,
                "ttl_seconds": self.ttl_seconds,
                "hits": self._hits,
                "misses": self._misses,
                "evictions": self._evictions,
                "expirations": self._expirations,
                "hit_ratio_pct": hit_ratio,
            }


_CANOPY_CACHE = BoundedTTLCache(
    maxsize=settings.CANOPY_CACHE_MAX_SIZE,
    ttl_seconds=settings.CANOPY_CACHE_TTL_SECONDS,
    name="canopy_cache",
)
_BUILDINGS_CACHE = BoundedTTLCache(
    maxsize=settings.BUILDINGS_CACHE_MAX_SIZE,
    ttl_seconds=settings.BUILDINGS_CACHE_TTL_SECONDS,
    name="buildings_cache",
)


def invalidate_canopy_and_buildings(cache_key: str) -> None:
    """Invalida de forma atómica y coherente la clave en ambas cachés."""
    _CANOPY_CACHE.invalidate(cache_key)
    _BUILDINGS_CACHE.invalidate(cache_key)


def get_canopy_cache_diagnostics() -> Dict[str, Any]:
    """Retorna métricas de diagnóstico sobre el uso y estado de las cachés en memoria."""
    return {
        "canopy": _CANOPY_CACHE.get_stats(),
        "buildings": _BUILDINGS_CACHE.get_stats(),
    }


def clear_canopy_and_buildings_cache(reset_stats: bool = False) -> None:
    """Limpia de forma controlada ambas cachés en memoria."""
    _CANOPY_CACHE.clear(reset_stats=reset_stats)
    _BUILDINGS_CACHE.clear(reset_stats=reset_stats)
