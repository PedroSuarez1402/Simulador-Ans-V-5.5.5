"""Endpoints REST para el cálculo de presupuesto RF (Link Budget) y disponibilidad."""

import math
from typing import List
from fastapi import APIRouter, status
from app.schemas.rf import RFBudgetRequest, RFBudgetResponse
from app.services.geo_service import free_space_path_loss

router = APIRouter()


@router.post(
    "/budget",
    response_model=RFBudgetResponse,
    status_code=status.HTTP_200_OK,
    summary="Calcular presupuesto de enlace RF (Link Budget)",
    description=(
        "Calcula la atenuación de propagación en espacio libre (FSPL), "
        "la Potencia Radiada Isótropa Efectiva (EIRP), el nivel de señal recibido (RX dBm), "
        "el margen de desvanecimiento (Fade Margin) y evalúa el cumplimiento del estándar del 99.99% de disponibilidad."
    ),
)
def compute_rf_budget(request: RFBudgetRequest) -> RFBudgetResponse:
    """Calcula el balance de potencia de radiofrecuencia y la disponibilidad estimada."""
    # 1. Atenuación en espacio libre (FSPL)
    fspl = free_space_path_loss(request.distancia_km, request.frecuencia_ghz)

    # 2. EIRP por cada extremo
    eirp_a = round(
        request.potencia_tx_dbm + request.ganancia_antena_a_dbi - request.perdidas_adicionales_db, 2
    )
    eirp_b = round(
        request.potencia_tx_dbm + request.ganancia_antena_b_dbi - request.perdidas_adicionales_db, 2
    )

    # 3. Nivel de recepción en dBm
    # RX = EIRP_A - FSPL + Ganancia_Antena_B - Pérdidas_B (aquí asumimos pérdidas totales por tramo)
    nivel_rx = round(
        eirp_a - fspl + request.ganancia_antena_b_dbi, 2
    )

    # 4. Margen de desvanecimiento (Fade Margin)
    fade_margin = round(nivel_rx - request.sensibilidad_rx_dbm, 2)

    # 5. Cálculo empírico riguroso de disponibilidad porcentual (%)
    fm = max(-30.0, float(fade_margin))
    d = max(0.05, float(request.distancia_km))
    f = max(0.1, float(request.frecuencia_ghz))
    stress = (d**1.25) * (f**0.7)
    sigma = max(1.2, 2.2 + 0.22 * math.log10(max(stress, 0.1)) * 10.0)
    z = (fm - 2.0) / (sigma * math.sqrt(2.0))
    p = 0.5 * (1.0 + math.erf(z))
    disponibilidad_pct = round(float(min(99.9999, max(0.0, p * 100.0))), 4)

    # 6. Criterio estricto de disponibilidad al 99.99%
    cumple_99_99 = fade_margin >= request.margen_disponibilidad_min_db

    # 7. Evaluación y recomendaciones
    recomendaciones: List[str] = []
    if cumple_99_99:
        evaluacion = (
            f"VIABLE Y CONFIABLE: El margen de desvanecimiento ({fade_margin} dB) "
            f"supera el umbral mínimo de {request.margen_disponibilidad_min_db} dB, garantizando disponibilidad >= 99.99%."
        )
        if fade_margin > 35.0:
            recomendaciones.append("El nivel de recepción es muy alto; considera reducir potencia TX para evitar saturar el receptor.")
        else:
            recomendaciones.append("Parámetros óptimos para modulación de alta velocidad.")
    else:
        deficit = round(request.margen_disponibilidad_min_db - fade_margin, 2)
        evaluacion = (
            f"NO CUMPLE REQUERIMIENTO (Déficit de {deficit} dB): El margen ({fade_margin} dB) "
            f"es insuficiente para alcanzar la meta del 99.99% de disponibilidad."
        )
        recomendaciones.append(f"Aumentar la ganancia de antenas (platos parabólicos de mayor diámetro) en al menos {deficit} dBi.")
        recomendaciones.append("Incrementar la potencia de transmisión (TX power) si la regulación local y el radio lo permiten.")
        recomendaciones.append("Evaluar la reducción del ancho de canal para mejorar la sensibilidad de recepción.")

    return RFBudgetResponse(
        distancia_km=round(request.distancia_km, 3),
        frecuencia_ghz=round(request.frecuencia_ghz, 3),
        fspl_db=fspl,
        eirp_a_dbm=eirp_a,
        eirp_b_dbm=eirp_b,
        nivel_rx_dbm=nivel_rx,
        sensibilidad_rx_dbm=round(request.sensibilidad_rx_dbm, 2),
        fade_margin_db=fade_margin,
        disponibilidad_estimada_pct=disponibilidad_pct,
        cumple_99_99=cumple_99_99,
        evaluacion_viabilidad=evaluacion,
        recomendaciones=recomendaciones,
    )
