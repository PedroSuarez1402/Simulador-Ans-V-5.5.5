"""Endpoints auxiliares para gestión e ingesta multiformato del catálogo de equipos RF (PDF, Excel/CSV, JSON)."""

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Dict
from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from sqlmodel import Session, func, select
from app.core.config import settings
from app.core.database import get_session
from app.core.security import require_permission
from app.domain.permissions import RADIO_CATALOG_MANAGE, RADIO_MODULE_ACCESS
from app.infrastructure.database.models.antenna import Antenna
from app.infrastructure.database.models.radio import Radio
from app.infrastructure.repositories.catalog_cache import (
    invalidate_all_catalog_caches,
    invalidate_antennas_cache,
    invalidate_radios_cache,
)
from app.infrastructure.parsers.pdf_parser import (
    generate_template_bytes,
    parse_antenna_pdf_bytes,
    parse_bulk_spreadsheet,
    parse_radio_pdf_bytes,
)

router = APIRouter()

def find_seed_file(filename: str) -> Path:
    # Retorna la ruta al archivo JSON de semillas iniciales del catálogo.
    current = Path(__file__).resolve()
    for parent in current.parents:
        cand = parent / "app" / "infrastructure" / "database" / "seeds" / filename
        if cand.exists():
            return cand
        cand_direct = parent / "infrastructure" / "database" / "seeds" / filename
        if cand_direct.exists():
            return cand_direct
    return current.parent.parent.parent / "infrastructure" / "database" / "seeds" / filename


RADIOS_JSON = find_seed_file("radios.json")
ANTENNAS_JSON = find_seed_file("antennas.json")


@router.get(
    "/summary",
    summary="Resumen del catálogo",
    description="Retorna el conteo total de radios y antenas registrados en la base de datos.",
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def get_catalog_summary(session: Session = Depends(get_session)) -> Dict[str, Any]:
    """Retorna estadísticas del catálogo activo."""
    total_radios = session.exec(select(func.count(Radio.id))).one()
    total_antennas = session.exec(select(func.count(Antenna.id))).one()
    return {
        "status": "ok",
        "total_radios": total_radios,
        "total_antennas": total_antennas,
    }


@router.post(
    "/parse-pdf",
    status_code=status.HTTP_200_OK,
    summary="Analizar datasheet PDF con pdfplumber",
    description=(
        "Extrae automáticamente tablas y parámetros técnicos de catálogos PDF de fabricantes "
        "(Mimosa, Cambium, Ubiquiti, SAF, ALGcom). Permite previsualizar antes de guardar o guardar directo."
    ),
    dependencies=[Depends(require_permission(RADIO_CATALOG_MANAGE))],
)
async def parse_datasheet_pdf(
    file: UploadFile = File(..., description="Archivo PDF del datasheet del fabricante"),
    kind: str = Query("radios", pattern="^(radios|antennas)$", description="Tipo de equipo: radios o antennas"),
    auto_save: bool = Query(False, description="Si es True, inserta o actualiza inmediatamente en la base de datos"),
    session: Session = Depends(get_session),
) -> Dict[str, Any]:
    """Analiza un PDF de radio o antena y retorna las referencias detectadas."""
    max_bytes = settings.MAX_DATASHEET_UPLOAD_SIZE_MB * 1024 * 1024
    chunk_size = 64 * 1024
    chunks = []
    total_read = 0

    try:
        while True:
            chunk = await file.read(chunk_size)
            if not chunk:
                break
            total_read += len(chunk)
            if total_read > max_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail=f"El archivo excede el tamaño máximo permitido de {settings.MAX_DATASHEET_UPLOAD_SIZE_MB} MB.",
                )
            chunks.append(chunk)
    finally:
        await file.close()

    if total_read == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El archivo PDF subido está vacío (0 bytes).",
        )

    content = b"".join(chunks)
    del chunks

    if b"%PDF-" not in content[:1024]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El archivo subido no es un PDF válido (no se detectó la firma estándar %PDF-).",
        )

    filename = file.filename or "datasheet.pdf"

    try:
        if kind == "radios":
            items, raw_text = parse_radio_pdf_bytes(content, filename=filename)
        else:
            items, raw_text = parse_antenna_pdf_bytes(content, filename=filename)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Error al procesar el PDF '{filename}': {exc}") from exc

    saved_count = 0
    updated_count = 0
    if auto_save:
        for item in items:
            if kind == "radios":
                existing = session.exec(select(Radio).where(Radio.modelo == item["modelo"])).first()
                if existing:
                    for k, v in item.items():
                        setattr(existing, k, v)
                    existing.updated_at = datetime.now(timezone.utc)
                    session.add(existing)
                    updated_count += 1
                else:
                    session.add(Radio(**item))
                    saved_count += 1
            else:
                existing = session.exec(select(Antenna).where(Antenna.modelo == item["modelo"])).first()
                if existing:
                    for k, v in item.items():
                        setattr(existing, k, v)
                    existing.updated_at = datetime.now(timezone.utc)
                    session.add(existing)
                    updated_count += 1
                else:
                    session.add(Antenna(**item))
                    saved_count += 1
        session.commit()
        if kind == "radios":
            invalidate_radios_cache()
        else:
            invalidate_antennas_cache()

    return {
        "status": "ok",
        "kind": kind,
        "filename": filename,
        "items": items,
        "saved_count": saved_count,
        "updated_count": updated_count,
        "text_preview": (raw_text or "")[:1500],
    }


@router.get(
    "/template/{kind}",
    summary="Descargar plantilla Excel/CSV para carga masiva",
    description="Genera una plantilla descargable (.xlsx o .csv) para subir 50+ referencias de radios o antenas de golpe.",
    dependencies=[Depends(require_permission(RADIO_MODULE_ACCESS))],
)
def download_catalog_template(
    kind: str,
    fmt: str = Query("xlsx", pattern="^(xlsx|csv)$", description="Formato de plantilla: xlsx o csv"),
) -> Response:
    """Retorna el archivo binario de plantilla Excel o CSV."""
    if kind not in ("radios", "antennas"):
        raise HTTPException(status_code=400, detail="El tipo debe ser 'radios' o 'antennas'.")
    data_bytes, filename, media_type = generate_template_bytes(kind=kind, fmt=fmt)
    return Response(
        content=data_bytes,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post(
    "/import-bulk/{kind}",
    status_code=status.HTTP_200_OK,
    summary="Importar lote masivo desde Excel o CSV",
    description="Procesa una hoja de cálculo (.xlsx o .csv) con múltiples referencias y las inserta/actualiza en la BD.",
    dependencies=[Depends(require_permission(RADIO_CATALOG_MANAGE))],
)
async def import_bulk_catalog(
    kind: str,
    file: UploadFile = File(..., description="Archivo .xlsx o .csv con referencias de radios o antenas"),
    session: Session = Depends(get_session),
) -> Dict[str, Any]:
    """Importa masivamente radios o antenas desde Excel/CSV."""
    if kind not in ("radios", "antennas"):
        raise HTTPException(status_code=400, detail="El tipo debe ser 'radios' o 'antennas'.")
    max_bytes = settings.MAX_DATASHEET_UPLOAD_SIZE_MB * 1024 * 1024
    chunk_size = 64 * 1024
    chunks = []
    total_read = 0

    try:
        while True:
            chunk = await file.read(chunk_size)
            if not chunk:
                break
            total_read += len(chunk)
            if total_read > max_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail=f"El archivo excede el tamaño máximo permitido de {settings.MAX_DATASHEET_UPLOAD_SIZE_MB} MB.",
                )
            chunks.append(chunk)
    finally:
        await file.close()

    if total_read == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El archivo subido está vacío (0 bytes).",
        )

    content = b"".join(chunks)
    del chunks
    filename = file.filename or f"lote_{kind}.xlsx"

    try:
        items = parse_bulk_spreadsheet(content, filename=filename, kind=kind)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Error al leer el archivo '{filename}': {exc}") from exc

    added = 0
    updated = 0
    for item in items:
        if kind == "radios":
            existing = session.exec(select(Radio).where(Radio.modelo == item["modelo"])).first()
            if existing:
                for k, v in item.items():
                    setattr(existing, k, v)
                existing.updated_at = datetime.now(timezone.utc)
                session.add(existing)
                updated += 1
            else:
                session.add(Radio(**item))
                added += 1
        else:
            existing = session.exec(select(Antenna).where(Antenna.modelo == item["modelo"])).first()
            if existing:
                for k, v in item.items():
                    setattr(existing, k, v)
                existing.updated_at = datetime.now(timezone.utc)
                session.add(existing)
                updated += 1
            else:
                session.add(Antenna(**item))
                added += 1

    session.commit()
    if kind == "radios":
        invalidate_radios_cache()
    else:
        invalidate_antennas_cache()
    return {
        "status": "ok",
        "kind": kind,
        "filename": filename,
        "total_procesados": len(items),
        "agregados": added,
        "actualizados": updated,
    }



@router.post(
    "/seed",
    status_code=status.HTTP_200_OK,
    summary="Poblar catálogo inicial",
    description="Lee los archivos JSON del catálogo de la versión beta e inserta los equipos que no existan aún.",
    dependencies=[Depends(require_permission(RADIO_CATALOG_MANAGE))],
)
def seed_catalog(session: Session = Depends(get_session)) -> Dict[str, Any]:
    """Siembra los radios y antenas predeterminados en la base de datos."""
    radios_added = 0
    antennas_added = 0

    # 1. Cargar Radios
    if RADIOS_JSON.exists():
        try:
            with open(RADIOS_JSON, "r", encoding="utf-8") as f:
                radios_data = json.load(f)
            for r in radios_data:
                model_name = str(r.get("model", "")).strip()
                if not model_name:
                    continue
                exists = session.exec(select(Radio).where(Radio.modelo == model_name)).first()
                if not exists:
                    radio = Radio(
                        fabricante=str(r.get("manufacturer") or "Desconocido").strip(),
                        modelo=model_name,
                        frec_min_ghz=r.get("frequency_min_ghz"),
                        frec_max_ghz=r.get("frequency_max_ghz"),
                        tx_power_dbm=r.get("max_output_power_dbm"),
                        ganancia_integrada_dbi=r.get("integrated_antenna_gain_dbi") or 0.0,
                        throughput_gbps=r.get("throughput_gbps"),
                        anchos_banda_mhz=r.get("bandwidths_mhz"),
                        mimo=r.get("mimo"),
                        modulacion=r.get("modulation"),
                        sensibilidad_rx_dbm=r.get("rx_sensitivity_dbm"),
                        archivo_origen=r.get("source_file"),
                        notas=r.get("notes"),
                    )
                    session.add(radio)
                    radios_added += 1
            session.commit()
        except Exception as e:
            session.rollback()
            return {"status": "error", "message": f"Error al sembrar radios: {e}"}

    # 2. Cargar Antenas
    if ANTENNAS_JSON.exists():
        try:
            with open(ANTENNAS_JSON, "r", encoding="utf-8") as f:
                antennas_data = json.load(f)
            for a in antennas_data:
                model_name = str(a.get("model", "")).strip()
                if not model_name:
                    continue
                exists = session.exec(select(Antenna).where(Antenna.modelo == model_name)).first()
                if not exists:
                    gain = a.get("gain_dbi") or a.get("gain_high_dbi") or 0.0
                    antenna = Antenna(
                        fabricante=str(a.get("manufacturer") or "Desconocido").strip(),
                        modelo=model_name,
                        ganancia_dbi=float(gain),
                        ganancia_low_dbi=a.get("gain_low_dbi"),
                        ganancia_mid_dbi=a.get("gain_mid_dbi"),
                        ganancia_high_dbi=a.get("gain_high_dbi"),
                        beamwidth_deg=a.get("beamwidth_deg"),
                        diametro_m=a.get("diameter_m"),
                        frec_min_ghz=a.get("frequency_min_ghz"),
                        frec_max_ghz=a.get("frequency_max_ghz"),
                        polarizacion=a.get("polarization"),
                        relacion_frente_espalda_db=float(str(a.get("front_to_back_ratio_db") or "").replace(">", "").replace("dB", "").strip() or 0.0) if a.get("front_to_back_ratio_db") else None,
                        aislamiento_puertos_db=float(str(a.get("port_isolation_db") or "").replace(">", "").replace("dB", "").strip() or 0.0) if a.get("port_isolation_db") else None,
                        vswr=a.get("vswr"),
                        tipo_conector=a.get("connector"),
                        blindaje_radomo=a.get("shielding"),
                        peso_kg=a.get("weight_kg"),
                        viento_operacional_kmh=a.get("operational_wind_kmh"),
                        viento_supervivencia_kmh=a.get("survival_wind_kmh"),
                        archivo_origen=a.get("source_file"),
                        notas=a.get("notes"),
                    )
                    session.add(antenna)
                    antennas_added += 1
            session.commit()
        except Exception as e:
            session.rollback()
            return {"status": "error", "message": f"Error al sembrar antenas: {e}"}

    invalidate_all_catalog_caches()
    return {
        "status": "ok",
        "message": "Siembra completada con éxito.",
        "radios_agregados": radios_added,
        "antenas_agregadas": antennas_added,
    }
