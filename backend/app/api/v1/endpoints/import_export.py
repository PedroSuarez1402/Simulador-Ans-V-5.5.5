"""Endpoints REST para importación e interoperabilidad de archivos geográficos (KMZ / KML)."""

from typing import List
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field

from app.core.security import require_permission
from app.domain.permissions import RADIO_MODULE_ACCESS

from app.infrastructure.parsers.kmz_parser import MAX_KMZ_SIZE_BYTES, parse_kmz_placemarks

router = APIRouter()


class KmzPointSchema(BaseModel):
    """Representa un nodo geográfico puntual extraído desde un archivo KMZ/KML."""

    name: str = Field(..., description="Nombre del Placemark extraído del documento KML")
    lat: float = Field(..., ge=-90.0, le=90.0, description="Latitud WGS-84 en grados decimales")
    lon: float = Field(..., ge=-180.0, le=180.0, description="Longitud WGS-84 en grados decimales")


@router.post(
    "/kmz",
    response_model=List[KmzPointSchema],
    status_code=status.HTTP_200_OK,
    summary="Importar puntos de emplazamiento desde archivo KMZ / KML",
    description=(
        "Extrae en memoria el archivo doc.kml desde un paquete .kmz (usando zipfile estándar), "
        "localiza todos los <Placemark> que contienen geometría <Point> y retorna la lista "
        "estructurada de coordenadas para asignación interactiva de nodos."
    ),
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
async def import_kmz_file(
    file: UploadFile = File(..., description="Archivo .kmz o .kml con los sitios del proyecto"),
) -> List[KmzPointSchema]:
    """Procesa un archivo KMZ/KML en memoria y retorna los puntos detectados."""
    filename = file.filename or "upload.kmz"
    content = await file.read()

    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El archivo KMZ subido está vacío.",
        )

    if len(content) > MAX_KMZ_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="El archivo KMZ supera el límite máximo permitido de 25 MB.",
        )

    try:
        raw_points = parse_kmz_placemarks(content, filename=filename)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error inesperado procesando archivo KMZ: {exc}",
        ) from exc

    if not raw_points:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No se encontraron marcadores de posición (<Placemark> con <Point>) dentro del archivo KMZ.",
        )

    return [KmzPointSchema(**pt) for pt in raw_points]
