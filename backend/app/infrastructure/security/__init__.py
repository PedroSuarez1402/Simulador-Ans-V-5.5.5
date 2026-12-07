"""Exportaciones del paquete de seguridad de infraestructura SSO."""

from app.infrastructure.security.core_jwt_verifier import (
    SSO_COOKIE_NAME,
    CoreJwtVerificationError,
    CoreJwtVerifier,
    extract_sso_token,
)
from app.infrastructure.security.core_permission_resolver import (
    RBAC_INVALIDATION_CHANNEL,
    CoreAuthSessionError,
    CorePermissionResolver,
)
from app.infrastructure.security.shadow_user_sync import ShadowUserSyncService

__all__ = [
    "SSO_COOKIE_NAME",
    "CoreJwtVerificationError",
    "CoreJwtVerifier",
    "extract_sso_token",
    "RBAC_INVALIDATION_CHANNEL",
    "CoreAuthSessionError",
    "CorePermissionResolver",
    "ShadowUserSyncService",
]
