"""Adaptador de infraestructura para verificación JWT RS256 emitida por `ans-core`."""

import base64
import json
import logging
import threading
import time
from dataclasses import dataclass
from typing import Any, Dict, Optional

import httpx
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa

from app.core.config import settings
from app.domain.permissions import CoreSsoClaims

logger = logging.getLogger(__name__)

SSO_COOKIE_NAME = "ans_access_token"


class CoreJwtVerificationError(Exception):
    """Error de validación criptográfica o de vigencia del token SSO RS256."""

    status_code = 401


@dataclass(frozen=True)
class _CachedPublicKey:
    pem: str
    issuer: str
    public_key: rsa.RSAPublicKey
    from_remote: bool = True


def _b64url_decode(segment: str) -> bytes:
    rem = len(segment) % 4
    if rem > 0:
        segment += "=" * (4 - rem)
    return base64.urlsafe_b64decode(segment.encode("ascii"))


def _parse_json_segment(segment_b64: str, error_message: str) -> Dict[str, Any]:
    try:
        raw = _b64url_decode(segment_b64).decode("utf-8")
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            raise ValueError("Segmento JSON inválido")
        return parsed
    except Exception as exc:
        raise CoreJwtVerificationError(error_message) from exc


def extract_sso_token(
    cookie_token: Optional[str],
    authorization_header: Optional[str],
) -> Optional[str]:
    """Extrae el JWT SSO desde cookie HttpOnly `ans_access_token` o cabecera Bearer."""
    if isinstance(cookie_token, str) and cookie_token.strip():
        return cookie_token.strip()

    if isinstance(authorization_header, str):
        prefix = "bearer "
        stripped = authorization_header.strip()
        if stripped.lower().startswith(prefix):
            bearer = stripped[len(prefix) :].strip()
            if bearer:
                return bearer
    return None


class CoreJwtVerifier:
    """Verifica tokens JWT RS256 usando la llave pública RSA de `ans-core`."""

    def __init__(
        self,
        core_api_url: Optional[str] = None,
        expected_issuer: Optional[str] = None,
        timeout_seconds: float = 5.0,
    ) -> None:
        self._core_api_url = (core_api_url or settings.ANS_CORE_API_URL).strip().rstrip("/")
        self._expected_issuer = (expected_issuer or settings.JWT_ISSUER or "ans-core").strip()
        self._timeout_seconds = timeout_seconds
        self._lock = threading.Lock()
        self._cached_key: Optional[_CachedPublicKey] = None
        self._test_override_key: Optional[_CachedPublicKey] = None

    def clear_cache(self) -> None:
        """Limpia la llave pública cacheada en memoria (y cualquier override de pruebas)."""
        with self._lock:
            self._cached_key = None
            self._test_override_key = None

    def set_public_key_for_testing(
        self, pem: Optional[str], issuer: str = "ans-core"
    ) -> None:
        """Inyecta o limpia una llave pública PEM para pruebas unitarias deterministas."""
        with self._lock:
            if pem is None:
                self._test_override_key = None
                return
            loaded = serialization.load_pem_public_key(pem.encode("utf-8"))
            if not isinstance(loaded, rsa.RSAPublicKey):
                raise ValueError("La llave pública de prueba debe ser RSA.")
            self._test_override_key = _CachedPublicKey(
                pem=pem,
                issuer=issuer,
                public_key=loaded,
                from_remote=False,
            )

    def verify_access_token(self, token: str) -> CoreSsoClaims:
        """Valida algoritmo RS256, firma criptográfica, emisor `ans-core` y expiración."""
        if not token or not isinstance(token, str):
            raise CoreJwtVerificationError("Token SSO ausente o inválido.")

        parts = token.strip().split(".")
        if len(parts) != 3:
            raise CoreJwtVerificationError("Formato de token SSO JWT malformado.")

        header_b64, payload_b64, signature_b64 = parts
        header = _parse_json_segment(header_b64, "Encabezado de token SSO corrupto.")
        if header.get("alg") != "RS256":
            raise CoreJwtVerificationError("Algoritmo JWT no soportado (se requiere RS256).")

        try:
            signature = _b64url_decode(signature_b64)
        except Exception as exc:
            raise CoreJwtVerificationError("Firma de token SSO malformada.") from exc

        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")

        had_cached = self._has_cached_key()
        key_data = self._get_public_key(force_refresh=False)
        signature_valid = self._verify_rsa_signature(signing_input, signature, key_data.public_key)

        # Ante rotación de llaves o reinicio de ans-core en desarrollo, refrescar una vez
        if not signature_valid and had_cached and key_data.from_remote:
            logger.info("Firma RS256 rechazada con llave cacheada; refrescando public-key de ans-core.")
            key_data = self._get_public_key(force_refresh=True)
            signature_valid = self._verify_rsa_signature(signing_input, signature, key_data.public_key)

        if not signature_valid:
            raise CoreJwtVerificationError("Firma criptográfica RS256 del token SSO inválida.")

        payload = _parse_json_segment(payload_b64, "Carga útil del token SSO corrupta.")
        issuer = payload.get("iss") if isinstance(payload.get("iss"), str) else ""
        if issuer not in {key_data.issuer, self._expected_issuer}:
            raise CoreJwtVerificationError("Emisor (issuer) del token SSO inválido.")

        now_seconds = int(time.time())
        exp = payload.get("exp")
        if not isinstance(exp, (int, float)) or int(exp) <= now_seconds:
            raise CoreJwtVerificationError("La sesión SSO ha expirado. Inicia sesión nuevamente.")

        sub = str(payload.get("sub") or "").strip()
        email = str(payload.get("email") or "").strip().lower()
        if not sub or not email:
            raise CoreJwtVerificationError("Claims obligatorios ausentes en el token SSO.")

        raw_role_id = payload.get("roleId")
        role_id = int(raw_role_id) if isinstance(raw_role_id, int) and not isinstance(raw_role_id, bool) else 0

        auth_method = "google" if payload.get("authMethod") == "google" else "password"
        raw_permissions = payload.get("permissions")
        permissions = (
            tuple(p for p in raw_permissions if isinstance(p, str))
            if isinstance(raw_permissions, list)
            else ()
        )
        raw_iat = payload.get("iat")
        iat = int(raw_iat) if isinstance(raw_iat, (int, float)) else None

        return CoreSsoClaims(
            sub=sub,
            email=email,
            role_id=role_id,
            auth_method=auth_method,
            permissions=permissions,
            iss=issuer,
            iat=iat,
            exp=int(exp),
        )

    def _has_cached_key(self) -> bool:
        with self._lock:
            return self._test_override_key is not None or self._cached_key is not None

    def _get_public_key(self, force_refresh: bool) -> _CachedPublicKey:
        with self._lock:
            if self._test_override_key is not None:
                return self._test_override_key
            if not force_refresh and self._cached_key is not None:
                return self._cached_key

            fetched = self._fetch_public_key_from_core()
            self._cached_key = fetched
            return fetched

    def _fetch_public_key_from_core(self) -> _CachedPublicKey:
        endpoint = f"{self._core_api_url}/auth/public-key"
        try:
            with httpx.Client(timeout=self._timeout_seconds) as client:
                response = client.get(endpoint)
        except Exception as exc:
            raise CoreJwtVerificationError(
                f"No se pudo contactar a ans-core ({endpoint}) para verificar la llave SSO: {exc}"
            ) from exc

        if response.status_code != 200:
            raise CoreJwtVerificationError(
                f"Error consultando la llave pública SSO en ans-core (HTTP {response.status_code})."
            )

        body = response.json()
        pem = str(body.get("publicKey") or "").strip() if isinstance(body, dict) else ""
        if not pem:
            raise CoreJwtVerificationError("ans-core devolvió una llave pública RS256 vacía.")

        try:
            loaded = serialization.load_pem_public_key(pem.encode("utf-8"))
        except Exception as exc:
            raise CoreJwtVerificationError("Llave pública RS256 devuelta por ans-core inválida.") from exc

        if not isinstance(loaded, rsa.RSAPublicKey):
            raise CoreJwtVerificationError("La llave pública de ans-core no es RSA.")

        issuer = str(body.get("issuer") or self._expected_issuer).strip() or self._expected_issuer
        return _CachedPublicKey(pem=pem, issuer=issuer, public_key=loaded, from_remote=True)

    @staticmethod
    def _verify_rsa_signature(
        signing_input: bytes,
        signature: bytes,
        public_key: rsa.RSAPublicKey,
    ) -> bool:
        try:
            public_key.verify(
                signature,
                signing_input,
                padding.PKCS1v15(),
                hashes.SHA256(),
            )
            return True
        except InvalidSignature:
            return False
        except Exception:
            return False
