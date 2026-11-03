"""Servicio de extracción y parseo geográfico de archivos KMZ / KML en memoria.

Extrae de forma segura todos los nodos puntuales (`<Placemark>` con `<Point>`)
contenidos dentro del archivo `doc.kml` de un contenedor comprimido `.kmz`
(o directamente desde un documento `.kml`), normalizando nombres y coordenadas
decimales WGS-84 (`lat`, `lon`).
"""

from __future__ import annotations

import io
import math
import re
import xml.etree.ElementTree as ET
import zipfile
from typing import Any, Dict, List, Optional, Tuple


MAX_KMZ_SIZE_BYTES = 25 * 1024 * 1024  # 25 MB


def _local_tag(tag: str) -> str:
    """Elimina cualquier namespace XML (ej. '{http://www.opengis.net/kml/2.2}Placemark' -> 'Placemark')."""
    if "}" in tag:
        return tag.rsplit("}", 1)[-1]
    return tag


def _clean_placemark_name(raw_name: str, fallback_index: int) -> str:
    """Limpia prefijos decorativos de exportación 3D conservando intactos los nombres de usuario."""
    name = (raw_name or "").strip()
    if not name:
        return f"Sitio {fallback_index}"

    # Si proviene de un KMZ 3D exportado previamente por ANSLINKS (ej. "🗼 Master: Buenavista (25.0m AGL)")
    if name.startswith("🗼"):
        name = re.sub(r"^🗼\s*(?:Master|Slave)?\s*:?\s*", "", name, flags=re.IGNORECASE).strip()
        name = re.sub(r"\s*\(\d+(?:\.\d+)?\s*m\s*AGL\)\s*$", "", name, flags=re.IGNORECASE).strip()

    return name or f"Sitio {fallback_index}"


def _extract_kml_bytes(file_bytes: bytes, filename: str = "upload.kmz") -> bytes:
    """Extrae `doc.kml` (o el primer `.kml` disponible) en memoria desde un archivo `.kmz` o `.kml`."""
    if not file_bytes:
        raise ValueError("El archivo suministrado está vacío.")

    if len(file_bytes) > MAX_KMZ_SIZE_BYTES:
        raise ValueError("El archivo KMZ excede el tamaño máximo permitido (25 MB).")

    buf = io.BytesIO(file_bytes)
    if zipfile.is_zipfile(buf):
        buf.seek(0)
        with zipfile.ZipFile(buf, mode="r") as zf:
            names = zf.namelist()
            if not names:
                raise ValueError("El archivo KMZ está vacío y no contiene documentos internos.")

            # Priorizar estándar OGC 'doc.kml' (en raíz o subcarpeta) y luego cualquier '*.kml'
            target_kml: Optional[str] = None
            for entry in names:
                lower = entry.lower()
                if lower == "doc.kml" or lower.endswith("/doc.kml"):
                    target_kml = entry
                    break

            if target_kml is None:
                for entry in names:
                    if entry.lower().endswith(".kml"):
                        target_kml = entry
                        break

            if target_kml is None:
                raise ValueError("No se encontró ningún archivo 'doc.kml' ni '.kml' dentro del KMZ.")

            return zf.read(target_kml)

    # Contingencia: si el usuario subió un XML KML plano con extensión .kml o .kmz sin comprimir
    head_sample = file_bytes[:512].lstrip()
    if head_sample.startswith(b"<?xml") or b"<kml" in head_sample[:256].lower():
        return file_bytes

    raise ValueError(
        f"El archivo '{filename}' no es un contenedor KMZ (ZIP) ni un documento KML válido."
    )


def _parse_point_coordinates(coord_text: str) -> Optional[Tuple[float, float]]:
    """Convierte una cadena KML `<coordinates>lon,lat[,alt]</coordinates>` en `(lat, lon)`."""
    if not coord_text or not coord_text.strip():
        return None

    # En KML las tuplas se separan por espacios/saltos de línea; para <Point> tomamos la primera tupla
    first_tuple = coord_text.strip().split()[0]
    parts = [p.strip() for p in first_tuple.split(",")]
    if len(parts) < 2:
        return None

    try:
        lon = float(parts[0])
        lat = float(parts[1])
    except (TypeError, ValueError):
        return None

    if not (math.isfinite(lat) and math.isfinite(lon)):
        return None
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
        return None

    return round(lat, 6), round(lon, 6)


def _find_child_text(elem: ET.Element, child_local_name: str) -> str:
    """Obtiene el texto del primer hijo directo cuyo nombre local coincida."""
    for child in elem:
        if _local_tag(child.tag) == child_local_name:
            return (child.text or "").strip()
    return ""


def _extract_first_point_from_geometry(elem: ET.Element) -> Optional[Tuple[float, float]]:
    """Busca recursivamente un elemento `<Point>` dentro de un `<Placemark>` o `<MultiGeometry>`."""
    for sub in elem.iter():
        if _local_tag(sub.tag) == "Point":
            coords_raw = _find_child_text(sub, "coordinates")
            parsed = _parse_point_coordinates(coords_raw)
            if parsed is not None:
                return parsed
    return None


def _walk_kml_container(
    container: ET.Element,
    results: List[Dict[str, Any]],
    in_synthetic_folder: bool = False,
) -> None:
    """Recorre recursivamente `<Document>`, `<Folder>` y `<Placemark>` extrayendo nodos puntuales."""
    for child in container:
        tag = _local_tag(child.tag)

        if tag in ("Document", "Folder"):
            folder_name = _find_child_text(child, "name")
            # Omitir carpetas sintéticas de advertencias/árboles generadas en exportaciones 3D previas
            is_synthetic = in_synthetic_folder or (
                "Puntos Críticos" in folder_name
                or "Arborización ETH" in folder_name
                or "Edificaciones 2.5D" in folder_name
            )
            _walk_kml_container(child, results, in_synthetic_folder=is_synthetic)

        elif tag == "Placemark":
            if in_synthetic_folder:
                continue

            raw_name = _find_child_text(child, "name")
            if raw_name.startswith("⚠️"):
                continue

            coords = _extract_first_point_from_geometry(child)
            if coords is None:
                continue

            lat, lon = coords
            clean_name = _clean_placemark_name(raw_name, len(results) + 1)
            results.append(
                {
                    "name": clean_name,
                    "lat": lat,
                    "lon": lon,
                }
            )


def parse_kmz_placemarks(file_bytes: bytes, filename: str = "upload.kmz") -> List[Dict[str, Any]]:
    """Extrae todos los `<Placemark>` con `<Point>` desde un archivo `.kmz` o `.kml` en memoria.

    Args:
        file_bytes: Contenido binario del archivo subido.
        filename: Nombre original del archivo para mensajes de validación.

    Returns:
        Lista estructurada de diccionarios `[{"name": str, "lat": float, "lon": float}]`.

    Raises:
        ValueError: Si el archivo es inválido, corrupto o no contiene sintaxis XML KML legible.
    """
    kml_bytes = _extract_kml_bytes(file_bytes, filename=filename)

    try:
        # Decodificar tolerando BOM UTF-8 o codificaciones latinas frecuentes en SIG/Google Earth
        try:
            xml_text = kml_bytes.decode("utf-8-sig")
        except UnicodeDecodeError:
            xml_text = kml_bytes.decode("latin-1")

        root = ET.fromstring(xml_text)
    except ET.ParseError as exc:
        raise ValueError(f"El documento KML interno tiene un formato XML inválido: {exc}") from exc

    placemarks: List[Dict[str, Any]] = []
    if _local_tag(root.tag) == "Placemark":
        coords = _extract_first_point_from_geometry(root)
        if coords is not None:
            raw_name = _find_child_text(root, "name")
            placemarks.append(
                {
                    "name": _clean_placemark_name(raw_name, 1),
                    "lat": coords[0],
                    "lon": coords[1],
                }
            )
    else:
        _walk_kml_container(root, placemarks)

    return placemarks
