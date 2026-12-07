"""Dominio puro de permisos RBAC y contratos de identidad SSO para Radio Enlaces."""

from dataclasses import dataclass
from typing import Optional, Tuple

RADIO_MODULE_ACCESS = "radio.module.access"
RADIO_CATALOG_MANAGE = "radio.catalog.manage"
RADIO_REPORTS_EXPORT = "radio.reports.export"

OFFICIAL_RADIO_PERMISSIONS: Tuple[str, ...] = (
    RADIO_MODULE_ACCESS,
    RADIO_CATALOG_MANAGE,
    RADIO_REPORTS_EXPORT,
)


@dataclass(frozen=True)
class CoreSsoClaims:
    """Claims verificados de un token JWT RS256 emitido por `ans-core`."""

    sub: str
    email: str
    role_id: int
    auth_method: str
    permissions: Tuple[str, ...]
    iss: str
    iat: Optional[int] = None
    exp: Optional[int] = None


@dataclass(frozen=True)
class ResolvedCoreAccess:
    """Estado de acceso y permisos activos resueltos en tiempo real."""

    permissions: Tuple[str, ...]
    user_status: bool = True
    full_name: Optional[str] = None
    avatar_url: Optional[str] = None
