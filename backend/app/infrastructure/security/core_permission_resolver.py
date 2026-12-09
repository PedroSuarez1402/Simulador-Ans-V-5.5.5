"""Resolutor en tiempo real de permisos RBAC contra Redis o `/api/core/auth/me`."""

import hashlib
import json
import logging
import threading
import time
from dataclasses import dataclass
from typing import Any, Callable, Dict, Optional, Tuple

import httpx

from app.core.config import settings
from app.domain.permissions import CoreSsoClaims, ResolvedCoreAccess
from app.infrastructure.security.redis_resp_client import RedisRespClient

logger = logging.getLogger(__name__)

RBAC_INVALIDATION_CHANNEL = "ans:rbac:invalidated"
HTTP_MICRO_CACHE_TTL_SECONDS = 5.0
REDIS_LOCAL_CACHE_TTL_SECONDS = 30.0
MAX_HTTP_ME_CACHE_ENTRIES = 2048

HttpMeCacheKey = Tuple[str, int, str]


def _token_fingerprint(raw_token: str) -> str:
    return hashlib.sha256((raw_token or "").encode("utf-8")).hexdigest()[:16]


class CoreAuthSessionError(Exception):
    """Error resolviendo la sesión o permisos activos contra `ans-core`."""

    status_code = 401


@dataclass
class _RedisRoleCacheEntry:
    status: bool
    permissions: Tuple[str, ...]
    expires_at: float


@dataclass
class _HttpMeCacheEntry:
    access: ResolvedCoreAccess
    expires_at: float


class _InFlightMeSlot:
    """Sincronizador single-flight por `core_user_id` para evitar estampidas HTTP."""

    def __init__(self) -> None:
        self.event = threading.Event()
        self.result: Optional[ResolvedCoreAccess] = None
        self.error: Optional[BaseException] = None


class CorePermissionResolver:
    """Resuelve permisos activos vía Redis (`rbac:role:{id}`) o `/auth/me` con micro-caché 5s."""

    def __init__(
        self,
        redis_url: Optional[str] = None,
        core_api_url: Optional[str] = None,
        http_cache_ttl_seconds: float = HTTP_MICRO_CACHE_TTL_SECONDS,
        timeout_seconds: float = 5.0,
    ) -> None:
        raw_redis = settings.REDIS_URL if redis_url is None else redis_url
        self._redis_url = raw_redis.strip()
        self._core_api_url = (core_api_url or settings.ANS_CORE_API_URL).strip().rstrip("/")
        self._http_cache_ttl = http_cache_ttl_seconds
        self._timeout_seconds = timeout_seconds

        self._lock = threading.Lock()
        self._redis_role_cache: Dict[int, _RedisRoleCacheEntry] = {}
        self._http_me_cache: Dict[HttpMeCacheKey, _HttpMeCacheEntry] = {}
        self._in_flight_me: Dict[HttpMeCacheKey, _InFlightMeSlot] = {}

        self._redis_client: Optional[RedisRespClient] = None
        self._redis_available = False
        self._redis_initialized = False
        self._fallback_logged = False
        self._http_client: Optional[httpx.Client] = None
        self._test_resolver_override: Optional[
            Callable[[CoreSsoClaims, str], ResolvedCoreAccess]
        ] = None

    def set_test_resolver(
        self,
        resolver: Optional[Callable[[CoreSsoClaims, str], ResolvedCoreAccess]],
    ) -> None:
        """Inyecta o limpia un resolvedor determinista para pruebas."""
        with self._lock:
            self._test_resolver_override = resolver

    def clear_cache(self) -> None:
        """Limpia cachés locales de roles y `/auth/me`."""
        with self._lock:
            self._redis_role_cache.clear()
            self._http_me_cache.clear()
            self._in_flight_me.clear()

    def close(self) -> None:
        """Cierra conexiones abiertas de Redis Pub/Sub y el pool HTTP persistente."""
        with self._lock:
            self._redis_available = False
            if self._redis_client is not None:
                self._redis_client.close()
                self._redis_client = None
            if self._http_client is not None:
                self._http_client.close()
                self._http_client = None

    def _get_http_client(self) -> httpx.Client:
        with self._lock:
            if self._http_client is None or self._http_client.is_closed:
                self._http_client = httpx.Client(
                    timeout=self._timeout_seconds,
                    limits=httpx.Limits(max_connections=64, max_keepalive_connections=32),
                )
            return self._http_client

    def resolve_access(self, claims: CoreSsoClaims, raw_token: str) -> ResolvedCoreAccess:
        """Obtiene permisos efectivos y estado activo del usuario autenticado."""
        with self._lock:
            override = self._test_resolver_override
        if override is not None:
            return override(claims, raw_token)

        self._ensure_redis_initialized()
        if self._redis_available and claims.role_id > 0:
            redis_result = self._read_role_from_redis(claims.role_id)
            if redis_result is not None:
                role_active, perms = redis_result
                return ResolvedCoreAccess(
                    permissions=perms if role_active else (),
                    user_status=True,
                )

        return self._resolve_via_core_me(claims.sub, claims.role_id, raw_token)

    def _ensure_redis_initialized(self) -> None:
        with self._lock:
            if self._redis_initialized:
                return
            self._redis_initialized = True
            if not self._redis_url:
                self._log_fallback("REDIS_URL vacío; resolviendo permisos vía /auth/me (micro-caché 5s).")
                return
            try:
                client = RedisRespClient(self._redis_url, timeout_seconds=1.5)
                if not client.ping():
                    raise RuntimeError("Redis PING falló")
                client.subscribe_in_background(
                    RBAC_INVALIDATION_CHANNEL,
                    self._handle_invalidation_message,
                )
                self._redis_client = client
                self._redis_available = True
                logger.info("Conectado a Redis RBAC + Pub/Sub (%s).", RBAC_INVALIDATION_CHANNEL)
            except Exception as exc:
                self._redis_available = False
                self._log_fallback(
                    f"Redis no disponible en entorno local ({exc}); usando /auth/me (micro-caché 5s)."
                )

    def _handle_invalidation_message(self, raw_message: str) -> None:
        try:
            parsed = json.loads(raw_message)
            role_id = parsed.get("roleId") if isinstance(parsed, dict) else None
            if isinstance(role_id, int):
                with self._lock:
                    self._redis_role_cache.pop(role_id, None)
        except Exception:
            pass

    def _read_role_from_redis(
        self, role_id: int
    ) -> Optional[Tuple[bool, Tuple[str, ...]]]:
        now = time.monotonic()
        with self._lock:
            cached = self._redis_role_cache.get(role_id)
            if cached and cached.expires_at > now:
                return cached.status, cached.permissions
            client = self._redis_client

        if client is None:
            return None

        try:
            raw = client.get(f"rbac:role:{role_id}")
            if not raw:
                return None
            parsed = json.loads(raw)
            if not isinstance(parsed, dict):
                return None
            status_val = parsed.get("status")
            raw_perms = parsed.get("permissions")
            if not isinstance(status_val, bool) or not isinstance(raw_perms, list):
                return None
            perms = tuple(p for p in raw_perms if isinstance(p, str))
            with self._lock:
                self._redis_role_cache[role_id] = _RedisRoleCacheEntry(
                    status=status_val,
                    permissions=perms,
                    expires_at=time.monotonic() + REDIS_LOCAL_CACHE_TTL_SECONDS,
                )
            return status_val, perms
        except Exception as exc:
            with self._lock:
                self._redis_available = False
            self._log_fallback(f"Error leyendo Redis ({exc}); degradando resolución RBAC a /auth/me.")
            return None

    def _resolve_via_core_me(
        self, core_user_id: str, role_id: int, raw_token: str
    ) -> ResolvedCoreAccess:
        now = time.monotonic()
        leader = False
        slot: Optional[_InFlightMeSlot] = None
        cache_key: HttpMeCacheKey = (core_user_id, int(role_id), _token_fingerprint(raw_token))

        with self._lock:
            cached = self._http_me_cache.get(cache_key)
            if cached and cached.expires_at > now:
                return cached.access

            existing_slot = self._in_flight_me.get(cache_key)
            if existing_slot is not None:
                slot = existing_slot
            else:
                slot = _InFlightMeSlot()
                self._in_flight_me[cache_key] = slot
                leader = True

        if not leader:
            slot.event.wait(timeout=self._timeout_seconds + 2.0)
            if slot.error is not None:
                raise slot.error
            if slot.result is not None:
                return slot.result
            raise CoreAuthSessionError("Timeout esperando resolución de permisos en ans-core.")

        try:
            access = self._fetch_core_me(cache_key, raw_token)
            slot.result = access
            with self._lock:
                if len(self._http_me_cache) >= MAX_HTTP_ME_CACHE_ENTRIES:
                    self._http_me_cache.clear()
                self._http_me_cache[cache_key] = _HttpMeCacheEntry(
                    access=access,
                    expires_at=time.monotonic() + self._http_cache_ttl,
                )
            return access
        except BaseException as exc:
            slot.error = exc
            raise
        finally:
            with self._lock:
                if self._in_flight_me.get(cache_key) is slot:
                    self._in_flight_me.pop(cache_key, None)
            slot.event.set()

    def _fetch_core_me(self, cache_key: HttpMeCacheKey, raw_token: str) -> ResolvedCoreAccess:
        endpoint = f"{self._core_api_url}/auth/me"
        headers = {
            "Authorization": f"Bearer {raw_token}",
            "Cookie": f"ans_access_token={raw_token}",
            "Cache-Control": "no-store",
        }
        try:
            if isinstance(httpx.Client, type):
                response = self._get_http_client().get(endpoint, headers=headers)
            else:
                with httpx.Client(timeout=self._timeout_seconds) as client:
                    response = client.get(endpoint, headers=headers)
        except Exception as exc:
            raise CoreAuthSessionError(
                f"No se pudo validar permisos en ans-core ({endpoint}): {exc}"
            ) from exc

        if response.status_code == 401:
            with self._lock:
                self._http_me_cache.pop(cache_key, None)
            raise CoreAuthSessionError("Sesión SSO inválida o revocada en ans-core.")

        if response.status_code != 200:
            raise CoreAuthSessionError(
                f"Error consultando permisos activos en ans-core (HTTP {response.status_code})."
            )

        data: Dict[str, Any] = response.json() if response.content else {}
        user_obj = data.get("user") if isinstance(data.get("user"), dict) else {}
        user_status = user_obj.get("status") is not False
        raw_perms = data.get("permissions")
        permissions = (
            tuple(p for p in raw_perms if isinstance(p, str))
            if user_status and isinstance(raw_perms, list)
            else ()
        )
        full_name = (
            str(user_obj.get("fullName")).strip()
            if isinstance(user_obj.get("fullName"), str)
            else None
        )
        avatar_url = (
            str(user_obj.get("avatarUrl")).strip() or None
            if isinstance(user_obj.get("avatarUrl"), str)
            else None
        )

        return ResolvedCoreAccess(
            permissions=permissions,
            user_status=user_status,
            full_name=full_name,
            avatar_url=avatar_url,
        )

    def _log_fallback(self, message: str) -> None:
        if not self._fallback_logged:
            self._fallback_logged = True
            logger.info("[CorePermissionResolver] %s", message)
