"""Endpoints REST para generar el Reporte Ejecutivo de Instalación en PDF y la Lista de Materiales (BOM)."""

import re
import threading
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlmodel import Session

from app.api.v1.endpoints.rf import compute_rf_budget
from app.core.config import settings
from app.core.database import get_session
from app.models.antenna import Antenna
from app.models.radio import Radio
from app.schemas.report import (
    BOMItemSchema,
    ChainDefaultBOMRequest,
    ChainInstallationReportRequest,
    DefaultBOMRequest,
    InstallationReportRequest,
)
from app.schemas.rf import RFBudgetRequest
from app.services.geo_service import haversine_distance
from app.services.kmz_service import export_chain_kmz_3d, generate_link_kmz_bytes
from app.services.report_service import (
    generate_chain_bom,
    generate_chain_installation_report_pdf,
    generate_default_bom,
    generate_installation_report_pdf,
)
from app.services.rf_service import default_rx_sensitivity_for_bw

router = APIRouter()

_REPORT_SEMAPHORE = threading.BoundedSemaphore(settings.MAX_CONCURRENT_REPORT_JOBS)


@router.post(
    "/default-bom",
    response_model=List[BOMItemSchema],
    status_code=status.HTTP_200_OK,
    summary="Generar Lista de Materiales (BOM) automática según equipos seleccionados",
)
def get_default_bom(
    request: DefaultBOMRequest,
    session: Session = Depends(get_session),
) -> List[BOMItemSchema]:
    """Devuelve la Lista de Materiales (BOM) sugerida para logística y compras."""
    radio_a: Optional[Radio] = session.get(Radio, request.radio_a_id) if request.radio_a_id else None
    radio_b: Optional[Radio] = (
        session.get(Radio, request.radio_b_id)
        if (not request.symmetric and request.radio_b_id)
        else radio_a
    )
    antenna_a: Optional[Antenna] = session.get(Antenna, request.antenna_a_id) if request.antenna_a_id else None
    antenna_b: Optional[Antenna] = (
        session.get(Antenna, request.antenna_b_id)
        if (not request.symmetric and request.antenna_b_id)
        else antenna_a
    )

    return generate_default_bom(
        radio_a=radio_a,
        radio_b=radio_b,
        antenna_a=antenna_a,
        antenna_b=antenna_b,
        symmetric=request.symmetric,
        height_a_m=request.height_a_m,
        height_b_m=request.height_b_m,
    )


@router.post(
    "/installation-pdf",
    status_code=status.HTTP_200_OK,
    summary="Generar Reporte Ejecutivo de Instalación en PDF (estilo LINKPlanner) con BOM",
    responses={
        200: {
            "content": {"application/pdf": {}},
            "description": "Documento PDF de alta resolución listo para descarga.",
        }
    },
)
def create_installation_report_pdf(
    request: InstallationReportRequest,
    session: Session = Depends(get_session),
) -> Response:
    """Genera el archivo PDF ejecutivo con resumen de enlace, perfil de alta resolución, BOM y disponibilidad 99.99%."""
    radio_a: Optional[Radio] = session.get(Radio, request.radio_a_id) if request.radio_a_id else None
    radio_b: Optional[Radio] = (
        session.get(Radio, request.radio_b_id)
        if (not request.symmetric and request.radio_b_id)
        else radio_a
    )
    antenna_a: Optional[Antenna] = session.get(Antenna, request.antenna_a_id) if request.antenna_a_id else None
    antenna_b: Optional[Antenna] = (
        session.get(Antenna, request.antenna_b_id)
        if (not request.symmetric and request.antenna_b_id)
        else antenna_a
    )

    dist_km = haversine_distance(request.lat_a, request.lon_a, request.lat_b, request.lon_b)
    if dist_km <= 0.001 and request.puntos and len(request.puntos) > 1:
        dist_km = float(request.puntos[-1].distancia_km)

    gain_a = float(antenna_a.ganancia_dbi) if antenna_a else 28.0
    gain_b = float(antenna_b.ganancia_dbi) if antenna_b else gain_a

    elev_a_amsl = float(request.puntos[0].elevacion_terreno_m) if request.puntos else 632.0
    elev_b_amsl = float(request.puntos[-1].elevacion_terreno_m) if request.puntos else 265.0
    alt_a_amsl = elev_a_amsl + float(request.height_a_m)
    alt_b_amsl = elev_b_amsl + float(request.height_b_m)

    # Calcular presupuesto RF y tabla MCS mediante el motor riguroso ITU-R P.530-17
    rf_req = RFBudgetRequest(
        distancia_km=max(0.1, dist_km),
        frecuencia_ghz=request.frecuencia_ghz,
        ancho_canal_mhz=request.ancho_canal_mhz,
        potencia_tx_dbm=request.potencia_tx_dbm,
        ganancia_antena_a_dbi=gain_a,
        ganancia_antena_b_dbi=gain_b,
        perdidas_adicionales_db=request.perdidas_adicionales_db,
        altitud_a_m=alt_a_amsl,
        altitud_b_m=alt_b_amsl,
        sensibilidad_rx_dbm=default_rx_sensitivity_for_bw(request.ancho_canal_mhz),
        margen_disponibilidad_min_db=request.margen_disponibilidad_min_db,
        factor_k=request.factor_k,
        radio_id=request.radio_a_id,
    )
    rf_res = compute_rf_budget(rf_req, session=session)
    budget_dict = rf_res.model_dump()

    acquired = _REPORT_SEMAPHORE.acquire(timeout=20.0)
    if not acquired:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Servidor ocupado generando otros reportes de alta resolución. Por favor reintente en unos segundos.",
        )
    try:
        pdf_bytes = generate_installation_report_pdf(
            request=request,
            radio_a=radio_a,
            radio_b=radio_b,
            antenna_a=antenna_a,
            antenna_b=antenna_b,
            budget_data=budget_dict,
        )
    finally:
        _REPORT_SEMAPHORE.release()

    safe_a = re.sub(r"[^A-Za-z0-9_-]+", "_", request.site_a_name).strip("_") or "SitioA"
    safe_b = re.sub(r"[^A-Za-z0-9_-]+", "_", request.site_b_name).strip("_") or "SitioB"
    filename = f"Reporte_Instalacion_{safe_a}_a_{safe_b}.pdf"

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post(
    "/kmz",
    status_code=status.HTTP_200_OK,
    summary="Exportar Radioenlace y Zona de Fresnel a KMZ 3D para Google Earth",
    responses={
        200: {
            "content": {"application/vnd.google-earth.kmz": {}},
            "description": "Archivo KMZ 3D con torres, LOS, elipsoide Fresnel 3D, árboles y edificaciones.",
        }
    },
)
def create_link_kmz_3d(
    request: InstallationReportRequest,
    session: Session = Depends(get_session),
) -> Response:
    """Genera el archivo .kmz 3D para visualización interactiva en Google Earth Pro y Google Earth Web."""
    radio_a: Optional[Radio] = session.get(Radio, request.radio_a_id) if request.radio_a_id else None
    radio_b: Optional[Radio] = (
        session.get(Radio, request.radio_b_id)
        if (not request.symmetric and request.radio_b_id)
        else radio_a
    )
    antenna_a: Optional[Antenna] = session.get(Antenna, request.antenna_a_id) if request.antenna_a_id else None
    antenna_b: Optional[Antenna] = (
        session.get(Antenna, request.antenna_b_id)
        if (not request.symmetric and request.antenna_b_id)
        else antenna_a
    )

    dist_km = haversine_distance(request.lat_a, request.lon_a, request.lat_b, request.lon_b)
    if dist_km <= 0.001 and request.puntos and len(request.puntos) > 1:
        dist_km = float(request.puntos[-1].distancia_km)

    gain_a = float(antenna_a.ganancia_dbi) if antenna_a else 28.0
    gain_b = float(antenna_b.ganancia_dbi) if antenna_b else gain_a

    elev_a_amsl = float(request.puntos[0].elevacion_terreno_m) if request.puntos else 632.0
    elev_b_amsl = float(request.puntos[-1].elevacion_terreno_m) if request.puntos else 265.0
    alt_a_amsl = elev_a_amsl + float(request.height_a_m)
    alt_b_amsl = elev_b_amsl + float(request.height_b_m)

    rf_req = RFBudgetRequest(
        distancia_km=max(0.1, dist_km),
        frecuencia_ghz=request.frecuencia_ghz,
        ancho_canal_mhz=request.ancho_canal_mhz,
        potencia_tx_dbm=request.potencia_tx_dbm,
        ganancia_antena_a_dbi=gain_a,
        ganancia_antena_b_dbi=gain_b,
        perdidas_adicionales_db=request.perdidas_adicionales_db,
        altitud_a_m=alt_a_amsl,
        altitud_b_m=alt_b_amsl,
        sensibilidad_rx_dbm=default_rx_sensitivity_for_bw(request.ancho_canal_mhz),
        margen_disponibilidad_min_db=request.margen_disponibilidad_min_db,
        factor_k=request.factor_k,
        radio_id=request.radio_a_id,
    )
    rf_res = compute_rf_budget(rf_req, session=session)
    budget_dict = rf_res.model_dump()

    acquired = _REPORT_SEMAPHORE.acquire(timeout=20.0)
    if not acquired:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Servidor ocupado generando otros modelos KMZ 3D. Por favor reintente en unos segundos.",
        )
    try:
        kmz_bytes = generate_link_kmz_bytes(
            request=request,
            radio_a=radio_a,
            radio_b=radio_b,
            antenna_a=antenna_a,
            antenna_b=antenna_b,
            budget_data=budget_dict,
        )
    finally:
        _REPORT_SEMAPHORE.release()

    safe_a = re.sub(r"[^A-Za-z0-9_-]+", "_", request.site_a_name).strip("_") or "SitioA"
    safe_b = re.sub(r"[^A-Za-z0-9_-]+", "_", request.site_b_name).strip("_") or "SitioB"
    filename = f"Enlace_3D_{safe_a}_a_{safe_b}.kmz"

    return Response(
        content=kmz_bytes,
        media_type="application/vnd.google-earth.kmz",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# =============================================================================
# ENDPOINTS PARA REPORTES Y BOM DE ENLACES ENCADENADOS (MULTI-SALTO)
# =============================================================================

@router.post(
    "/chain-bom",
    response_model=List[BOMItemSchema],
    status_code=status.HTTP_200_OK,
    summary="Generar BOM consolidado para cadena multi-salto",
    description="Calcula la lista de materiales consolidada para toda la cadena, considerando repetidores intermedios.",
)
def get_chain_bom(
    request: ChainDefaultBOMRequest,
    session: Session = Depends(get_session),
) -> List[BOMItemSchema]:
    """Genera la lista de materiales para una cadena de saltos."""
    return generate_chain_bom(request.hops, session=session)


@router.post(
    "/chain-pdf",
    status_code=status.HTTP_200_OK,
    summary="Generar Reporte Ejecutivo de Instalación PDF para Cadena Multi-Salto",
    description="Construye un documento PDF corporativo multi-página con el resumen general, perfiles y BOM consolidado.",
)
def create_chain_installation_report_pdf(
    request: ChainInstallationReportRequest,
    session: Session = Depends(get_session),
) -> Response:
    """Genera el reporte PDF consolidado para la red de enlaces encadenados."""
    acquired = _REPORT_SEMAPHORE.acquire(timeout=20.0)
    if not acquired:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Servidor ocupado generando otros reportes técnicos. Por favor reintente en unos segundos.",
        )
    try:
        pdf_bytes = generate_chain_installation_report_pdf(request, session=session)
    finally:
        _REPORT_SEMAPHORE.release()

    safe_title = re.sub(r"[^A-Za-z0-9_-]+", "_", request.project_name).strip("_") or "Proyecto_MultiSalto"
    filename = f"Reporte_Cadena_{safe_title}.pdf"

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{filename}"'},
    )


@router.post(
    "/chain-kmz",
    status_code=status.HTTP_200_OK,
    summary="Exportar Cadena Multi-Salto Completa a KMZ 3D para Google Earth",
    description="Empaqueta todas las torres, líneas de vista y tubos de Fresnel 3D de la cadena completa.",
)
def export_chain_kmz(
    request: ChainInstallationReportRequest,
    session: Session = Depends(get_session),
) -> Response:
    """Exporta el modelo 3D de la cadena completa a archivo KMZ."""
    acquired = _REPORT_SEMAPHORE.acquire(timeout=20.0)
    if not acquired:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Servidor ocupado generando otros modelos KMZ 3D. Por favor reintente en unos segundos.",
        )
    try:
        kmz_bytes = export_chain_kmz_3d(request, session=session)
    finally:
        _REPORT_SEMAPHORE.release()

    safe_title = re.sub(r"[^A-Za-z0-9_-]+", "_", request.project_name).strip("_") or "Cadena_MultiSalto"
    filename = f"Red_3D_{safe_title}.kmz"

    return Response(
        content=kmz_bytes,
        media_type="application/vnd.google-earth.kmz",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
