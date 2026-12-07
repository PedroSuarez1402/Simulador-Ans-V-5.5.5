"""Utilidades y fixtures de prueba para autenticación SSO RS256 y permisos RBAC."""

import base64
from contextlib import contextmanager
import json
import time
from typing import Iterator, Optional, Sequence, Tuple

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa

from app.core.security import (
    get_sso_jwt_verifier,
    get_sso_permission_resolver,
    reset_sso_security_caches,
)
from app.domain.permissions import CoreSsoClaims, ResolvedCoreAccess


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def generate_test_rsa_keypair() -> Tuple[rsa.RSAPrivateKey, str]:
    """Genera un par de llaves RSA-2048 efímero para firmar JWT RS256 en pruebas."""
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_pem = (
        private_key.public_key()
        .public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )
        .decode("utf-8")
    )
    return private_key, public_pem


def sign_test_rs256_token(
    private_key: rsa.RSAPrivateKey,
    *,
    sub: str = "core-user-uuid-1",
    email: str = "qa.radio@anscomunicaciones.com.co",
    role_id: int = 1,
    auth_method: str = "password",
    permissions: Sequence[str] = (),
    issuer: str = "ans-core",
    expires_in_seconds: int = 3600,
) -> str:
    """Firma un JWT RS256 compatible con el contrato emitido por `ans-core`."""
    now = int(time.time())
    header = {"alg": "RS256", "typ": "JWT"}
    payload = {
        "sub": sub,
        "email": email,
        "roleId": role_id,
        "authMethod": auth_method,
        "permissions": list(permissions),
        "iss": issuer,
        "iat": now,
        "exp": now + expires_in_seconds,
    }
    header_b64 = _b64url_encode(
        json.dumps(header, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    payload_b64 = _b64url_encode(
        json.dumps(payload, separators=(",", ":")).encode("utf-8")
    )
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    signature = private_key.sign(signing_input, padding.PKCS1v15(), hashes.SHA256())
    return f"{header_b64}.{payload_b64}.{_b64url_encode(signature)}"


@contextmanager
def configure_test_sso(
    permissions: Sequence[str],
    *,
    email: str = "qa.radio@anscomunicaciones.com.co",
    sub: str = "core-user-uuid-1",
    role_id: int = 1,
    auth_method: str = "password",
    full_name: Optional[str] = "Ingeniero QA Radio",
    user_status: bool = True,
) -> Iterator[Tuple[str, rsa.RSAPrivateKey, str]]:
    """Configura llave RSA de prueba + permisos resueltos y limpia cachés al salir."""
    reset_sso_security_caches()
    private_key, public_pem = generate_test_rsa_keypair()

    verifier = get_sso_jwt_verifier()
    resolver = get_sso_permission_resolver()
    verifier.set_public_key_for_testing(public_pem, issuer="ans-core")
    resolver.set_test_resolver(
        lambda _claims, _token: ResolvedCoreAccess(
            permissions=tuple(permissions) if user_status else (),
            user_status=user_status,
            full_name=full_name,
            avatar_url=None,
        )
    )

    token = sign_test_rs256_token(
        private_key,
        sub=sub,
        email=email,
        role_id=role_id,
        auth_method=auth_method,
        permissions=permissions,
    )
    try:
        yield token, private_key, public_pem
    finally:
        reset_sso_security_caches()


def make_test_claims(
    *,
    sub: str = "core-user-uuid-1",
    email: str = "qa.radio@anscomunicaciones.com.co",
    role_id: int = 1,
    permissions: Sequence[str] = (),
) -> CoreSsoClaims:
    """Construye una instancia `CoreSsoClaims` para pruebas unitarias de infraestructura."""
    return CoreSsoClaims(
        sub=sub,
        email=email,
        role_id=role_id,
        auth_method="password",
        permissions=tuple(permissions),
        iss="ans-core",
    )
