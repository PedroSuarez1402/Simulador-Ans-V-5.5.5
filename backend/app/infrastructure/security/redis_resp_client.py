"""Cliente ligero Redis RESP2 sobre sockets estándar para lectura RBAC y Pub/Sub."""

import logging
import socket
import threading
from typing import Callable, Optional
from urllib.parse import urlparse

logger = logging.getLogger(__name__)


class RedisRespClient:
    """Cliente minimalista RESP2 (PING, GET, SUBSCRIBE) sin dependencias externas obligatorias."""

    def __init__(self, redis_url: str, timeout_seconds: float = 1.5) -> None:
        self._parsed = urlparse(redis_url.strip())
        if self._parsed.scheme not in ("redis", "rediss") or not self._parsed.hostname:
            raise ValueError(f"REDIS_URL inválida: {redis_url}")
        self._host = self._parsed.hostname
        self._port = int(self._parsed.port or 6379)
        self._password = self._parsed.password
        self._username = self._parsed.username
        self._db = int(self._parsed.path.lstrip("/") or 0) if self._parsed.path.strip("/") else 0
        self._timeout = timeout_seconds
        self._io_lock = threading.Lock()
        self._sub_stop = threading.Event()
        self._sub_sock: Optional[socket.socket] = None
        self._sub_thread: Optional[threading.Thread] = None

    def ping(self) -> bool:
        """Verifica conectividad ejecutando AUTH/SELECT y PING."""
        with self._io_lock:
            sock = self._open_authenticated_socket()
            try:
                self._send_command(sock, "PING")
                resp = self._read_resp_reply(sock)
                return resp == "PONG"
            finally:
                sock.close()

    def get(self, key: str) -> Optional[str]:
        """Ejecuta GET <key> y retorna la cadena almacenada o None si no existe."""
        with self._io_lock:
            sock = self._open_authenticated_socket()
            try:
                self._send_command(sock, "GET", key)
                resp = self._read_resp_reply(sock)
                return resp if isinstance(resp, str) else None
            finally:
                sock.close()

    def subscribe_in_background(
        self,
        channel: str,
        on_message: Callable[[str], None],
    ) -> None:
        """Inicia una suscripción Pub/Sub en hilo daemon para invalidaciones en vivo."""
        self._sub_stop.clear()
        sock = self._open_authenticated_socket()
        sock.settimeout(1.0)
        self._send_command(sock, "SUBSCRIBE", channel)
        # Consumir confirmación inicial de SUBSCRIBE
        self._read_resp_reply(sock)
        self._sub_sock = sock

        def _listen_loop() -> None:
            while not self._sub_stop.is_set():
                try:
                    reply = self._read_resp_reply(sock)
                except socket.timeout:
                    continue
                except OSError:
                    break
                except Exception as exc:
                    logger.debug("Error leyendo mensaje Pub/Sub Redis: %s", exc)
                    break

                if (
                    isinstance(reply, list)
                    and len(reply) >= 3
                    and str(reply[0]).lower() == "message"
                    and isinstance(reply[2], str)
                ):
                    try:
                        on_message(reply[2])
                    except Exception:
                        pass

        self._sub_thread = threading.Thread(
            target=_listen_loop,
            name="ans-radio-redis-sub",
            daemon=True,
        )
        self._sub_thread.start()

    def close(self) -> None:
        """Cierra el socket suscriptor en segundo plano."""
        self._sub_stop.set()
        if self._sub_sock is not None:
            try:
                self._sub_sock.close()
            except OSError:
                pass
            self._sub_sock = None

    def _open_authenticated_socket(self) -> socket.socket:
        sock = socket.create_connection((self._host, self._port), timeout=self._timeout)
        sock.settimeout(self._timeout)
        try:
            if self._password:
                if self._username:
                    self._send_command(sock, "AUTH", self._username, self._password)
                else:
                    self._send_command(sock, "AUTH", self._password)
                self._read_resp_reply(sock)
            if self._db > 0:
                self._send_command(sock, "SELECT", str(self._db))
                self._read_resp_reply(sock)
            return sock
        except Exception:
            sock.close()
            raise

    @staticmethod
    def _send_command(sock: socket.socket, *args: str) -> None:
        parts = [f"*{len(args)}\r\n".encode("ascii")]
        for arg in args:
            encoded = arg.encode("utf-8")
            parts.append(f"${len(encoded)}\r\n".encode("ascii"))
            parts.append(encoded + b"\r\n")
        sock.sendall(b"".join(parts))

    @classmethod
    def _read_line(cls, sock: socket.socket) -> bytes:
        buf = bytearray()
        while True:
            chunk = sock.recv(1)
            if not chunk:
                raise ConnectionError("Conexión cerrada por Redis")
            buf.extend(chunk)
            if buf.endswith(b"\r\n"):
                return bytes(buf[:-2])

    @classmethod
    def _read_exact(cls, sock: socket.socket, size: int) -> bytes:
        chunks = bytearray()
        while len(chunks) < size:
            chunk = sock.recv(size - len(chunks))
            if not chunk:
                raise ConnectionError("Conexión truncada por Redis")
            chunks.extend(chunk)
        return bytes(chunks)

    @classmethod
    def _read_resp_reply(cls, sock: socket.socket) -> object:
        line = cls._read_line(sock)
        if not line:
            return None
        prefix = chr(line[0])
        payload = line[1:]

        if prefix == "+":
            return payload.decode("utf-8", errors="replace")
        if prefix == "-":
            raise RuntimeError(payload.decode("utf-8", errors="replace"))
        if prefix == ":":
            return int(payload)
        if prefix == "$":
            length = int(payload)
            if length == -1:
                return None
            raw = cls._read_exact(sock, length)
            cls._read_exact(sock, 2)  # CRLF
            return raw.decode("utf-8", errors="replace")
        if prefix == "*":
            count = int(payload)
            if count == -1:
                return None
            return [cls._read_resp_reply(sock) for _ in range(count)]
        raise ValueError(f"Respuesta RESP desconocida: {line!r}")
