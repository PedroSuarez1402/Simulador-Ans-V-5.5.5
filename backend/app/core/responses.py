"""Respuesta JSON de alto rendimiento basada en orjson."""

from typing import Any
import orjson
from fastapi.responses import JSONResponse


class ORJSONResponse(JSONResponse):
    """Serializa respuestas FastAPI con `orjson`, soportando tipos NumPy y claves enteras."""

    def render(self, content: Any) -> bytes:
        return orjson.dumps(
            content,
            option=orjson.OPT_NON_STR_KEYS | orjson.OPT_SERIALIZE_NUMPY,
        )
