"""Patrón Flyweight aplicado a Datos Topográficos y Celdas SRTM/Copernicus DEM.

PROBLEMA RESUELTO:
En cálculos Punto a Multipunto (PMP) o cadenas Multi-Salto densas, múltiples rayos RF
atraviesan las mismas celdas geográficas (especialmente en las inmediaciones de la
Estación Base AP). Descargar y almacenar repetidamente la misma cota de elevación
consume ancho de banda, tiempo de respuesta y memoria RAM.

SOLUCIÓN (PATRÓN FLYWEIGHT):
- Estado Intrínseco (Compartido / Inmutable): `ElevationTileFlyweight(tile_key, lat_grid, lon_grid, elevation_m)`
  indexado por coordenadas redondeadas a resolución de grilla (~11m con 4 decimales).
- Estado Extrínseco (Contextual por enlace): `sample_index`, `distancia_km` desde el sitio A,
  `cota_los_m` y `fresnel` propios de cada trayectoria particular.
- `ElevationFlyweightFactory`: Pool estático thread-safe con política LRU acotada que reutiliza
  instancias `ElevationTileFlyweight` en memoria.
"""

from collections import OrderedDict
from dataclasses import dataclass
import threading
from typing import Any, Dict, List, Optional, Tuple

from app.domain.entities import GeoPoint
from app.domain.interfaces import ElevationProviderPort
from app.infrastructure.elevation.dem_provider import (
    get_elevation_profile,
    is_elevation_cached,
)


@dataclass(frozen=True, slots=True)
class ElevationTileFlyweight:
    """Objeto Flyweight inmutable (estado intrínseco de una celda topográfica SRTM/DEM).

    El uso de `slots=True` y `frozen=True` reduce drásticamente la huella de memoria RAM
    por cada punto topográfico cacheado.
    """

    tile_key: str
    lat_grid: float
    lon_grid: float
    elevation_m: float


class ElevationFlyweightFactory:
    """Fábrica y caché compartida (Flyweight Pool) de celdas de elevación topográfica.

    Mantiene un diccionario estático acotado y thread-safe de celdas (`tiles`) geográficas
    para evitar almacenar o consultar cotas duplicadas en ráfagas PMP y Multi-Salto.
    """

    _MAX_TILES: int = 25_000
    _tile_pool: "OrderedDict[str, ElevationTileFlyweight]" = OrderedDict()
    _lock: threading.Lock = threading.Lock()
    _hits: int = 0
    _misses: int = 0

    @classmethod
    def make_tile_key(cls, lat: float, lon: float, decimals: int = 4) -> str:
        """Calcula la clave canónica de grilla geográfica (por defecto 4 decimales ≈ 11m)."""
        return f"{round(float(lat), decimals):.{decimals}f},{round(float(lon), decimals):.{decimals}f}"

    @classmethod
    def register_tiles_batch(
        cls,
        coords_and_elevs: List[Tuple[float, float, float]],
        decimals: int = 4,
    ) -> List[ElevationTileFlyweight]:
        """Registra o recupera un lote de celdas topográficas adquiriendo el lock una sola vez."""
        prepared = [
            (
                f"{round(float(lat), decimals):.{decimals}f},{round(float(lon), decimals):.{decimals}f}",
                round(float(lat), decimals),
                round(float(lon), decimals),
                round(float(elev_m), 2),
            )
            for lat, lon, elev_m in coords_and_elevs
        ]
        result: List[ElevationTileFlyweight] = []
        with cls._lock:
            for key, lat_g, lon_g, elev_g in prepared:
                existing = cls._tile_pool.get(key)
                if existing is not None:
                    cls._tile_pool.move_to_end(key)
                    cls._hits += 1
                    result.append(existing)
                    continue
                cls._misses += 1
                flyweight = ElevationTileFlyweight(
                    tile_key=key,
                    lat_grid=lat_g,
                    lon_grid=lon_g,
                    elevation_m=elev_g,
                )
                cls._tile_pool[key] = flyweight
                if len(cls._tile_pool) > cls._MAX_TILES:
                    cls._tile_pool.popitem(last=False)
                result.append(flyweight)
        return result

    @classmethod
    def get_or_create_tile(
        cls,
        lat: float,
        lon: float,
        elevation_m: float,
        decimals: int = 4,
    ) -> ElevationTileFlyweight:
        """Retorna el Flyweight compartido para la celda `(lat, lon)` o lo registra en el pool."""
        key = cls.make_tile_key(lat, lon, decimals=decimals)
        with cls._lock:
            existing = cls._tile_pool.get(key)
            if existing is not None:
                cls._tile_pool.move_to_end(key)
                cls._hits += 1
                return existing

            cls._misses += 1
            flyweight = ElevationTileFlyweight(
                tile_key=key,
                lat_grid=round(float(lat), decimals),
                lon_grid=round(float(lon), decimals),
                elevation_m=round(float(elevation_m), 2),
            )
            cls._tile_pool[key] = flyweight
            if len(cls._tile_pool) > cls._MAX_TILES:
                cls._tile_pool.popitem(last=False)
            return flyweight

    @classmethod
    def get_cached_elevation(cls, lat: float, lon: float, decimals: int = 4) -> Optional[float]:
        """Consulta si una celda geográfica ya tiene elevación en el Flyweight Pool."""
        key = cls.make_tile_key(lat, lon, decimals=decimals)
        with cls._lock:
            tile = cls._tile_pool.get(key)
            if tile is not None:
                cls._tile_pool.move_to_end(key)
                cls._hits += 1
                return tile.elevation_m
            cls._misses += 1
            return None

    @classmethod
    def stats(cls) -> Dict[str, int]:
        """Retorna métricas de uso de memoria y aciertos del pool Flyweight."""
        with cls._lock:
            return {
                "cached_tiles": len(cls._tile_pool),
                "max_tiles": cls._MAX_TILES,
                "hits": cls._hits,
                "misses": cls._misses,
            }

    @classmethod
    def clear(cls) -> None:
        """Limpia el pool Flyweight de celdas topográficas."""
        with cls._lock:
            cls._tile_pool.clear()
            cls._hits = 0
            cls._misses = 0
        with _INFLIGHT_PROFILE_LOCK:
            _PROFILE_CACHE.clear()


_MAX_PROFILE_CACHE = 256
_PROFILE_CACHE: "OrderedDict[Tuple[Any, ...], Tuple[Tuple[float, float, float, float], ...]]" = (
    OrderedDict()
)
_INFLIGHT_PROFILE_LOCK = threading.Lock()
_INFLIGHT_PROFILES: Dict[Tuple[Any, ...], List[Any]] = {}


def _cached_profile_query(
    lat_a_r: float,
    lon_a_r: float,
    lat_b_r: float,
    lon_b_r: float,
    samples: int,
    provider: str,
    smooth: bool,
) -> Tuple[Tuple[float, float, float, float], ...]:
    """Consulta y registra en la caché LRU acotada únicamente trayectorias reales completas."""
    key_tuple = (lat_a_r, lon_a_r, lat_b_r, lon_b_r, samples, provider, smooth)
    with _INFLIGHT_PROFILE_LOCK:
        hit = _PROFILE_CACHE.get(key_tuple)
        if hit is not None:
            _PROFILE_CACHE.move_to_end(key_tuple)
            return hit

    raw_points = get_elevation_profile(
        lat_a=lat_a_r,
        lon_a=lon_a_r,
        lat_b=lat_b_r,
        lon_b=lon_b_r,
        samples=samples,
        provider=provider,
        smooth=smooth,
    )
    tiles = ElevationFlyweightFactory.register_tiles_batch(
        [(pt["lat"], pt["lon"], pt["elevacion_m"]) for pt in raw_points]
    )
    compact = tuple(
        (
            float(pt["distancia_km"]),
            float(pt["lat"]),
            float(pt["lon"]),
            tile.elevation_m,
        )
        for pt, tile in zip(raw_points, tiles)
    )
    with _INFLIGHT_PROFILE_LOCK:
        _PROFILE_CACHE[key_tuple] = compact
        _PROFILE_CACHE.move_to_end(key_tuple)
        if len(_PROFILE_CACHE) > _MAX_PROFILE_CACHE:
            _PROFILE_CACHE.popitem(last=False)
    return compact


def _fetch_cached_profile_single_flight(
    key_tuple: Tuple[float, float, float, float, int, str, bool],
) -> Tuple[Tuple[float, float, float, float], ...]:
    """Coalescing single-flight que propaga fallos del proveedor sin re-disparar consultas en cooldown."""
    holder: Optional[List[Any]] = None
    is_leader = False
    with _INFLIGHT_PROFILE_LOCK:
        hit = _PROFILE_CACHE.get(key_tuple)
        if hit is not None:
            _PROFILE_CACHE.move_to_end(key_tuple)
            return hit
        holder = _INFLIGHT_PROFILES.get(key_tuple)
        if holder is None:
            holder = [threading.Event(), None]
            _INFLIGHT_PROFILES[key_tuple] = holder
            is_leader = True

    if not is_leader and holder is not None:
        holder[0].wait(timeout=30.0)
        with _INFLIGHT_PROFILE_LOCK:
            hit = _PROFILE_CACHE.get(key_tuple)
            if hit is not None:
                _PROFILE_CACHE.move_to_end(key_tuple)
                return hit
        if holder[1] is not None:
            raise holder[1]
        return _cached_profile_query(*key_tuple)

    assert holder is not None
    try:
        return _cached_profile_query(*key_tuple)
    except Exception as exc:
        holder[1] = exc
        raise
    finally:
        holder[0].set()
        with _INFLIGHT_PROFILE_LOCK:
            if _INFLIGHT_PROFILES.get(key_tuple) is holder:
                _INFLIGHT_PROFILES.pop(key_tuple, None)


class FlyweightElevationAdapter(ElevationProviderPort):
    """Adaptador de Infraestructura que implementa `ElevationProviderPort` respaldado por Flyweight."""

    def __init__(self, provider: str = "open_meteo", decimals: int = 5) -> None:
        self.provider = provider
        self.decimals = decimals

    def _build_key_tuple(
        self,
        lat_a: float,
        lon_a: float,
        lat_b: float,
        lon_b: float,
        samples: int,
        smooth: bool,
    ) -> Tuple[float, float, float, float, int, str, bool]:
        return (
            round(float(lat_a), self.decimals),
            round(float(lon_a), self.decimals),
            round(float(lat_b), self.decimals),
            round(float(lon_b), self.decimals),
            int(samples),
            self.provider,
            bool(smooth),
        )

    def is_profile_cached(
        self,
        lat_a: float,
        lon_a: float,
        lat_b: float,
        lon_b: float,
        samples: int = 100,
        smooth: bool = True,
    ) -> bool:
        """Retorna True si el tramo ya existe en `_PROFILE_CACHE` o `_ELEVATION_CACHE`."""
        key_tuple = self._build_key_tuple(lat_a, lon_a, lat_b, lon_b, samples, smooth)
        with _INFLIGHT_PROFILE_LOCK:
            if key_tuple in _PROFILE_CACHE:
                return True
        return is_elevation_cached(
            lat_a=lat_a,
            lon_a=lon_a,
            lat_b=lat_b,
            lon_b=lon_b,
            samples=samples,
            provider=self.provider,
        )

    def fetch_profile(
        self,
        lat_a: float,
        lon_a: float,
        lat_b: float,
        lon_b: float,
        samples: int = 100,
        smooth: bool = True,
    ) -> List[Dict[str, float]]:
        """Recupera el perfil topográfico combinando el Flyweight Pool intrínseco con distancias extrínsecas."""
        import app.api.v1.endpoints.elevation as elev_ep

        fetch_fn = getattr(elev_ep, "get_elevation_profile", get_elevation_profile)
        if fetch_fn is not get_elevation_profile:
            # Si un test unitario inyectó un mock sobre el controlador, respetarlo y registrar en Flyweight
            raw_points = fetch_fn(
                lat_a=lat_a,
                lon_a=lon_a,
                lat_b=lat_b,
                lon_b=lon_b,
                samples=samples,
                provider=self.provider,
                smooth=smooth,
            )
            tiles = ElevationFlyweightFactory.register_tiles_batch(
                [(pt["lat"], pt["lon"], pt["elevacion_m"]) for pt in raw_points]
            )
            return [
                {
                    "distancia_km": float(pt["distancia_km"]),
                    "lat": float(pt["lat"]),
                    "lon": float(pt["lon"]),
                    "elevacion_m": tile.elevation_m,
                }
                for pt, tile in zip(raw_points, tiles)
            ]

        key_tuple = (
            round(float(lat_a), self.decimals),
            round(float(lon_a), self.decimals),
            round(float(lat_b), self.decimals),
            round(float(lon_b), self.decimals),
            int(samples),
            self.provider,
            bool(smooth),
        )
        compact_tuple = _fetch_cached_profile_single_flight(key_tuple)
        return [
            {
                "distancia_km": dist_km,
                "lat": lat,
                "lon": lon,
                "elevacion_m": elev_m,
            }
            for dist_km, lat, lon, elev_m in compact_tuple
        ]
