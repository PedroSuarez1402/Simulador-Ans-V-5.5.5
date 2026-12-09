"""Servicio JIT Shadow Sync por `core_user_id` inmutable hacia `users` en `ans_radio`."""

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
    core_user_id: Optional[str]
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
            core_user_id=self.core_user_id,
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


def _normalize_core_id(core_user_id: Optional[str]) -> Optional[str]:
    cleaned = (core_user_id or "").strip()
    return cleaned[:128] if cleaned else None


def _build_cache_key(
    db_key: str,
    clean_email: str,
    clean_core_id: Optional[str],
) -> Tuple[str, str]:
    identity = f"core:{clean_core_id}" if clean_core_id else f"email:{clean_email}"
    return (db_key, identity)


class ShadowUserSyncService:
    """Sincroniza usuarios de `ans-core` con `users`, priorizando `core_user_id` inmutable."""

    def __init__(self, cache_ttl_seconds: float = SHADOW_SYNC_CACHE_TTL_SECONDS) -> None:
        self._cache_ttl = cache_ttl_seconds
        self._lock = threading.Lock()
        self._cache: Dict[Tuple[str, str], _CachedShadowEntry] = {}
        self._identity_locks: Dict[Tuple[str, str], threading.Lock] = {}

    def clear_cache(self) -> None:
        """Limpia la caché en memoria de usuarios sincronizados."""
        with self._lock:
            self._cache.clear()

    def invalidate_email(self, email: str) -> None:
        """Invalida entradas en caché cuyo correo coincida, sin importar su clave."""
        clean_email = (email or "").strip().lower()
        if not clean_email:
            return
        with self._lock:
            keys = [
                k
                for k, entry in self._cache.items()
                if entry.email == clean_email or k[1] == f"email:{clean_email}"
            ]
            for k in keys:
                self._cache.pop(k, None)

    def invalidate_core_user_id(self, core_user_id: Optional[str]) -> None:
        """Invalida entradas en caché asociadas a un `core_user_id` inmutable."""
        clean_core_id = _normalize_core_id(core_user_id)
        if not clean_core_id:
            return
        with self._lock:
            keys = [
                k
                for k, entry in self._cache.items()
                if entry.core_user_id == clean_core_id or k[1] == f"core:{clean_core_id}"
            ]
            for k in keys:
                self._cache.pop(k, None)

    def _get_identity_lock(self, cache_key: Tuple[str, str]) -> threading.Lock:
        with self._lock:
            lock = self._identity_locks.get(cache_key)
            if lock is None:
                lock = threading.Lock()
                self._identity_locks[cache_key] = lock
            return lock

    def get_cached_user(
        self,
        db_key: str,
        email: str,
        full_name: Optional[str] = None,
        avatar_url: Optional[str] = None,
        core_user_id: Optional[str] = None,
    ) -> Optional[User]:
        """Retorna el `User` cacheado sin abrir MySQL si correo, ID inmutable y perfil coinciden."""
        clean_email = (email or "").strip().lower()
        clean_core_id = _normalize_core_id(core_user_id)
        if not clean_email:
            return None

        cache_key = _build_cache_key(db_key, clean_email, clean_core_id)
        now_mono = time.monotonic()
        with self._lock:
            cached = self._cache.get(cache_key)
        if cached is None or cached.expires_at <= now_mono:
            return None

        if cached.email != clean_email:
            return None
        if clean_core_id and cached.core_user_id != clean_core_id:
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
        core_user_id: Optional[str] = None,
    ) -> User:
        """Retorna el `User` local en `ans_radio` preservando su `id` histórico vía `core_user_id`."""
        clean_email = (email or "").strip().lower()
        clean_core_id = _normalize_core_id(core_user_id)
        if not clean_email:
            raise ValueError("El email del usuario SSO no puede estar vacío.")

        db_key = _db_key_for_session(session)
        cache_key = _build_cache_key(db_key, clean_email, clean_core_id)

        hit = self.get_cached_user(
            db_key,
            clean_email,
            full_name=full_name,
            avatar_url=avatar_url,
            core_user_id=clean_core_id,
        )
        if hit is not None:
            return hit

        identity_lock = self._get_identity_lock(cache_key)
        with identity_lock:
            hit = self.get_cached_user(
                db_key,
                clean_email,
                full_name=full_name,
                avatar_url=avatar_url,
                core_user_id=clean_core_id,
            )
            if hit is not None:
                return hit

            user = self._upsert_user(
                session=session,
                clean_email=clean_email,
                clean_core_id=clean_core_id,
                full_name=full_name,
                avatar_url=avatar_url,
            )
            if user.id is not None:
                now_utc = datetime.now(timezone.utc)
                entry = _CachedShadowEntry(
                    user_id=int(user.id),
                    core_user_id=user.core_user_id,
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
        clean_core_id: Optional[str],
        full_name: Optional[str],
        avatar_url: Optional[str],
    ) -> User:
        resolved_name = (
            (full_name or "").strip()
            or clean_email.split("@", 1)[0].replace(".", " ").title()
        )[:200]
        resolved_avatar = (avatar_url or "").strip()[:512] or None
        now_utc = datetime.now(timezone.utc)

        # 1. Búsqueda primaria por identificador inmutable `core_user_id`
        if clean_core_id:
            existing_by_core = session.exec(
                select(User).where(User.core_user_id == clean_core_id)
            ).first()
            if existing_by_core is not None:
                changed = False
                if existing_by_core.email != clean_email:
                    existing_by_core.email = clean_email
                    changed = True
                if full_name and full_name.strip() and existing_by_core.nombre != resolved_name:
                    existing_by_core.nombre = resolved_name
                    changed = True
                if resolved_avatar and existing_by_core.foto_url != resolved_avatar:
                    existing_by_core.foto_url = resolved_avatar
                    changed = True
                if changed:
                    existing_by_core.updated_at = now_utc
                    existing_by_core.ultimo_acceso = now_utc
                    session.add(existing_by_core)
                    try:
                        session.commit()
                    except IntegrityError as exc:
                        session.rollback()
                        raise ValueError(
                            "Conflicto de identidad SSO: el nuevo correo ya pertenece a otra cuenta local."
                        ) from exc
                    session.refresh(existing_by_core)
                return existing_by_core

        # 2. Auto-vinculación de usuario legado por correo electrónico
        existing_by_email = session.exec(
            select(User).where(User.email == clean_email)
        ).first()
        if existing_by_email is not None:
            changed = False
            if clean_core_id:
                if existing_by_email.core_user_id is None or existing_by_email.core_user_id == "":
                    existing_by_email.core_user_id = clean_core_id
                    changed = True
                elif existing_by_email.core_user_id != clean_core_id:
                    raise ValueError(
                        "Conflicto de identidad SSO: el correo ya está vinculado a otra identidad."
                    )
            if full_name and full_name.strip() and existing_by_email.nombre != resolved_name:
                existing_by_email.nombre = resolved_name
                changed = True
            if resolved_avatar and existing_by_email.foto_url != resolved_avatar:
                existing_by_email.foto_url = resolved_avatar
                changed = True
            if changed:
                existing_by_email.updated_at = now_utc
                existing_by_email.ultimo_acceso = now_utc
                session.add(existing_by_email)
                try:
                    session.commit()
                except IntegrityError as exc:
                    session.rollback()
                    raise ValueError(
                        "Conflicto de identidad SSO: no fue posible enlazar la cuenta local."
                    ) from exc
                session.refresh(existing_by_email)
            return existing_by_email

        # 3. Creación JIT de nuevo usuario espejo
        new_user = User(
            core_user_id=clean_core_id,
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
            if clean_core_id:
                concurrent_core = session.exec(
                    select(User).where(User.core_user_id == clean_core_id)
                ).first()
                if concurrent_core is not None:
                    return concurrent_core
            concurrent_email = session.exec(
                select(User).where(User.email == clean_email)
            ).first()
            if concurrent_email is not None:
                return concurrent_email
            raise
