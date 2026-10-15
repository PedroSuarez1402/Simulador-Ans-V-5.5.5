"""Endpoints auxiliares para gestión e ingesta del catálogo de equipos."""

import json
from pathlib import Path
from typing import Any, Dict
from fastapi import APIRouter, Depends, status
from sqlmodel import Session, func, select
from app.core.database import get_session
from app.models.antenna import Antenna
from app.models.radio import Radio

router = APIRouter()

def find_data_file(filename: str) -> Path:
    """Busca el archivo de datos legacy en múltiples ubicaciones relativas posibles."""
    current = Path(__file__).resolve()
    for parent in current.parents:
        cand = parent / "legacy_streamlit" / "data" / filename
        if cand.exists():
            return cand
    for parent in [Path.cwd(), Path.cwd().parent]:
        cand = parent / "legacy_streamlit" / "data" / filename
        if cand.exists():
            return cand
    return current.parents[4] / "legacy_streamlit" / "data" / filename


RADIOS_JSON = find_data_file("radios.json")
ANTENNAS_JSON = find_data_file("antennas.json")


@router.get(
    "/summary",
    summary="Resumen del catálogo",
    description="Retorna el conteo total de radios y antenas registrados en la base de datos.",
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
    "/seed",
    status_code=status.HTTP_200_OK,
    summary="Poblar catálogo inicial",
    description="Lee los archivos JSON del catálogo de la versión beta e inserta los equipos que no existan aún.",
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

    return {
        "status": "ok",
        "message": "Siembra completada con éxito.",
        "radios_agregados": radios_added,
        "antenas_agregadas": antennas_added,
    }
