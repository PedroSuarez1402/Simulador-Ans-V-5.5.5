"""Servicio JIT Shadow Sync por correo electrónico hacia `users` en `ans_radio`."""

import logging
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Dict, Optional, Tuple

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.infrastructure.database.models.user import User

logger = logging.getLogger(__name__)

SHADOW_SYNC_CACHE_TTL_SECONDS = 300.0


@dataclass(frozen=True)
class _CachedShadowEntry:
    user_id: int
    email: str
    nombre: str
    foto_url: Optional[str]
    cargo: Optional[str]
    is_active: bool
    has_password: bool
    ultimo_acceso: datetime
    created_at: datetime
    updated_at: datetime
    expires_at: float

    def to_user(self) -> User:
        return User.model_construct(
            id=self.user_id,
            email=self.email,
            nombre=self.nombre,
            foto_url=self.foto_url,
            cargo=self.cargo,
            password_hash="__cached__" if self.has_password else None,
            is_active=self.is_active,
            ultimo_acceso=self.ultimo_acceso,
            created_at=self.created_at,
            updated_at=self.updated_at,
        )


def _db_key_for_session(session: Session) -> str:
    try:
        return str(getattr(session.get_bind(), "url", "default"))
    except Exception:
        return "default"


class ShadowUserSyncService:
    """Sincroniza usuarios autenticados en `ans-core` con la tabla local `users` por email."""

    def __init__(self, cache_ttl_seconds: float = SHADOW_SYNC_CACHE_TTL_SECONDS) -> None:
        self._cache_ttl = cache_ttl_seconds
        self._lock = threading.Lock()
        self._cache: Dict[Tuple[str, str], _CachedShadowEntry] = {}
        self._email_locks: Dict[Tuple[str, str], threading.Lock] = {}

    def clear_cache(self) -> None:
        """Limpia la caché en memoria de usuarios sincronizados."""
        with self._lock:
            self._cache.clear()

    def invalidate_email(self, email: str) -> None:
        """Invalida las entradas en caché asociadas a un correo tras actualización de perfil."""
        clean_email = (email or "").strip().lower()
        if not clean_email:
            return
        with self._lock:
            keys = [k for k in self._cache if k[1] == clean_email]
            for k in keys:
                self._cache.pop(k, None)

    def _get_email_lock(self, cache_key: Tuple[str, str]) -> threading.Lock:
        with self._lock:
            lock = self._email_locks.get(cache_key)
            if lock is None:
                lock = threading.Lock()
                self._email_locks[cache_key] = lock
            return lock

    def get_cached_user(
        self,
        db_key: str,
        email: str,
        full_name: Optional[str] = None,
        avatar_url: Optional[str] = None,
    ) -> Optional[User]:
        """Retorna el `User` cacheado en memoria sin abrir conexión MySQL si coincide el perfil."""
        clean_email = (email or "").strip().lower()
        if not clean_email:
            return None

        now_mono = time.monotonic()
        with self._lock:
            cached = self._cache.get((db_key, clean_email))
        if cached is None or cached.expires_at <= now_mono:
            return None

        if full_name and full_name.strip() and cached.nombre != full_name.strip()[:200]:
            return None
        resolved_avatar = (avatar_url or "").strip()[:512] or None
        if resolved_avatar and cached.foto_url != resolved_avatar:
            return None
        return cached.to_user()

    def resolve_local_user(
        self,
        session: Session,
        email: str,
        full_name: Optional[str] = None,
        avatar_url: Optional[str] = None,
    ) -> User:
        """Retorna el `User` local en `ans_radio` preservando su `id` histórico por email."""
        clean_email = (email or "").strip().lower()
        if not clean_email:
            raise ValueError("El email del usuario SSO no puede estar vacío.")

        db_key = _db_key_for_session(session)
        cache_key = (db_key, clean_email)

        hit = self.get_cached_user(db_key, clean_email, full_name=full_name, avatar_url=avatar_url)
        if hit is not None:
            return hit

        email_lock = self._get_email_lock(cache_key)
        with email_lock:
            hit = self.get_cached_user(db_key, clean_email, full_name=full_name, avatar_url=avatar_url)
            if hit is not None:
                return hit

            user = self._upsert_user(
                session=session,
                clean_email=clean_email,
                full_name=full_name,
                avatar_url=avatar_url,
            )
            if user.id is not None:
                now_utc = datetime.now(timezone.utc)
                entry = _CachedShadowEntry(
                    user_id=int(user.id),
                    email=user.email,
                    nombre=user.nombre,
                    foto_url=user.foto_url,
                    cargo=user.cargo,
                    is_active=bool(user.is_active),
                    has_password=bool(user.password_hash),
                    ultimo_acceso=user.ultimo_acceso or now_utc,
                    created_at=user.created_at or now_utc,
                    updated_at=user.updated_at or now_utc,
                    expires_at=time.monotonic() + self._cache_ttl,
                )
                with self._lock:
                    self._cache[cache_key] = entry
            return user

    @staticmethod
    def _upsert_user(
        session: Session,
        clean_email: str,
        full_name: Optional[str],
        avatar_url: Optional[str],
    ) -> User:
        resolved_name = (
            (full_name or "").strip()
            or clean_email.split("@", 1)[0].replace(".", " ").title()
        )[:200]
        resolved_avatar = (avatar_url or "").strip()[:512] or None
        now_utc = datetime.now(timezone.utc)

        existing = session.exec(select(User).where(User.email == clean_email)).first()
        if existing is not None:
            changed = False
            if full_name and full_name.strip() and existing.nombre != resolved_name:
                existing.nombre = resolved_name
                changed = True
            if resolved_avatar and existing.foto_url != resolved_avatar:
                existing.foto_url = resolved_avatar
                changed = True
            if changed:
                existing.updated_at = now_utc
                existing.ultimo_acceso = now_utc
                session.add(existing)
                session.commit()
                session.refresh(existing)
            return existing

        new_user = User(
            email=clean_email,
            nombre=resolved_name,
            foto_url=resolved_avatar,
            is_active=True,
            ultimo_acceso=now_utc,
            created_at=now_utc,
            updated_at=now_utc,
        )
        try:
            session.add(new_user)
            session.commit()
            session.refresh(new_user)
            return new_user
        except IntegrityError:
            session.rollback()
            concurrent_user = session.exec(
                select(User).where(User.email == clean_email)
            ).first()
            if concurrent_user is not None:
                return concurrent_user
            raise
