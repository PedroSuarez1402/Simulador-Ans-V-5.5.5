"""Pruebas unitarias para el parser de datasheets PDF (familias multicolumna y curvas MCS) y presupuesto ITU-R P.530."""

import sys
from pathlib import Path

backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from sqlmodel import Session, SQLModel, create_engine

from app.api.v1.endpoints.rf import compute_rf_budget
from app.domain.rf_math import normalize_rx_sensitivity_map
from app.infrastructure.database.models.radio import Radio
from app.api.v1.schemas.rf import RFBudgetRequest
from app.infrastructure.parsers.pdf_parser import (
    _extract_multicolumn_antenna_family,
    _extract_rx_sensitivity_structure,
    _extract_tx_power_dbm,
)


def test_tx_power_range_and_mcs_sensitivity_extraction():
    """Verifica que el parser extraiga +28 dBm de un rango '+3 to +28 dBm' y estructure mcs_min/mcs_max por canal."""
    sample_cambium_text = (
        "Datasheet | ePMP 6 GHz Force 4600C "
        "Transmit Power Range: +3 to +28 dBm (combined, to regional EIRP limit) (1 dB interval) "
        "Nominal Receive Sensitivity (w/FEC) @20 MHz Channel: MCS 0 = -92 dBm to MCS 13 (4096 QAM-5/6) = -53 dBm (per chain) "
        "Nominal Receive Sensitivity (w/FEC) @40 MHz Channel: MCS 0 = -89 dBm to MCS 13 (4096 QAM-5/6) = -50 dBm (per chain) "
        "Nominal Receive Sensitivity (w/FEC) @80 MHz Channel: MCS 0 = -86 dBm to MCS 13 (4096 QAM-5/6) = -47 dBm (per chain) "
        "Nominal Receive Sensitivity (w/FEC) @160 MHz Channel: MCS 0 = -83 dBm to MCS 13 (4096 QAM-5/6) = -44 dBm (per chain)"
    )

    tx_dbm = _extract_tx_power_dbm(sample_cambium_text, [])
    assert tx_dbm == 28.0

    rx_map = _extract_rx_sensitivity_structure(sample_cambium_text, [], [20, 40, 80, 160])
    assert rx_map["20"]["mcs_min"] == -92.0
    assert rx_map["20"]["mcs_max"] == -53.0
    assert rx_map["40"]["mcs_min"] == -89.0
    assert rx_map["40"]["mcs_max"] == -50.0
    assert rx_map["80"]["mcs_min"] == -86.0
    assert rx_map["80"]["mcs_max"] == -47.0
    assert rx_map["160"]["mcs_min"] == -83.0
    assert rx_map["160"]["mcs_max"] == -44.0
    assert rx_map["160"]["mcs"]["MCS0"] == -83.0
    assert rx_map["160"]["mcs"]["MCS13"] == -44.0


def test_multicolumn_antenna_family_parser():
    """Verifica que una tabla multicolumna genere registros independientes por cada columna (diámetro/ganancia)."""
    sample_algcom_text = (
        "ULTRA HIGH PERFORMANCE ANTENNA UHP-6500 | 5.9 - 7.125 GHz\n"
        "27-03 31-06 34-09 36-12 38-18\n"
        "Diameter (m) 0.3 0.6 0.9 1.2 1.8\n"
        "Low Frequency Gain (dBi) 25.0 29.8 32.6 35.1 38.1\n"
        "Mid Frequency Gain (dBi) 26.1 31.0 33.4 36.0 38.8\n"
        "High Frequency Gain (dBi) 27.1 31.5 34.1 36.5 39.1\n"
        "Beamwidth 3 dB (°) 8.3 4.2 3.3 2.3 1.8\n"
        "Front to Back Ratio (dB) > 45 > 52 > 56 > 60 > 65\n"
        "Connector Reverse Female SMA\n"
    )
    compact = " ".join(sample_algcom_text.split())
    items = _extract_multicolumn_antenna_family(
        sample_algcom_text, compact, [], "ALGcom", "ALGcom_UHP-6500_DS.pdf", 5.9, 7.125
    )

    assert len(items) == 5
    models = [x["modelo"] for x in items]
    assert models == [
        "UHP-6500-27-03-DP",
        "UHP-6500-31-06-DP",
        "UHP-6500-34-09-DP",
        "UHP-6500-36-12-DP",
        "UHP-6500-38-18-DP",
    ]
    item_12m = next(x for x in items if x["modelo"] == "UHP-6500-36-12-DP")
    assert item_12m["diametro_m"] == 1.2
    assert item_12m["ganancia_dbi"] == 36.5
    assert item_12m["ganancia_low_dbi"] == 35.1
    assert item_12m["ganancia_mid_dbi"] == 36.0
    assert item_12m["ganancia_high_dbi"] == 36.5
    assert item_12m["beamwidth_deg"] == 2.3


def test_rf_budget_with_structured_mcs_sensitivity():
    """Verifica el cruce del nivel RX contra los umbrales MCS0..MCS13 (escenario LINKPlanner 31.32 km Force 4600C + 36.5 dBi)."""
    sqlite_engine = create_engine("sqlite:///:memory:")
    SQLModel.metadata.create_all(sqlite_engine)

    with Session(sqlite_engine) as session:
        radio = Radio(
            fabricante="Cambium Networks",
            modelo="ePMP Force 4600C",
            frec_min_ghz=5.725,
            frec_max_ghz=7.125,
            tx_power_dbm=28.0,
            anchos_banda_mhz=[20, 40, 80, 160],
            mimo="2x2",
            modulacion="4096-QAM",
            throughput_gbps=2.31,
            sensibilidad_rx_dbm=normalize_rx_sensitivity_map(
                {
                    "20": {"mcs_min": -92.0, "mcs_max": -53.0},
                    "40": {"mcs_min": -89.0, "mcs_max": -50.0},
                    "80": {"mcs_min": -86.0, "mcs_max": -47.0},
                    "160": {"mcs_min": -83.0, "mcs_max": -44.0},
                }
            ),
        )
        session.add(radio)
        session.commit()
        session.refresh(radio)

        req = RFBudgetRequest(
            distancia_km=31.32,
            frecuencia_ghz=5.945,
            ancho_canal_mhz=160,
            potencia_tx_dbm=27.0,
            ganancia_antena_a_dbi=36.5,
            ganancia_antena_b_dbi=36.5,
            perdidas_adicionales_db=17.0,
            sensibilidad_rx_dbm=-83.0,
            radio_id=radio.id,
        )
        res = compute_rf_budget(req, session=session)

        assert len(res.tabla_mcs) == 14
        assert res.tabla_mcs[0].umbral_rx_dbm == -83.0
        assert res.tabla_mcs[-1].umbral_rx_dbm == -44.0
        assert res.sensibilidad_rx_dbm == -67.0
        assert res.modo_mcs_alcanzable == "64-QAM 2/3"
        assert res.modulacion_alcanzable == "64-QAM"
        assert res.disponibilidad_estimada_pct >= 99.99
        highest_reachable = [r for r in res.tabla_mcs if r.alcanzable][-1]
        assert highest_reachable.modo == "256-QAM 5/6"


def test_availability_uses_closest_mcs_above_99_99():
    """Verifica que la disponibilidad ITU-R del enlace tome el escalón MCS más próximo >= 99.99%."""
    sqlite_engine = create_engine("sqlite:///:memory:")
    SQLModel.metadata.create_all(sqlite_engine)

    with Session(sqlite_engine) as session:
        req = RFBudgetRequest(
            distancia_km=12.0,
            frecuencia_ghz=5.8,
            ancho_canal_mhz=80,
            potencia_tx_dbm=25.0,
            ganancia_antena_a_dbi=34.0,
            ganancia_antena_b_dbi=34.0,
            perdidas_adicionales_db=2.0,
            altitud_a_m=150.0,
            altitud_b_m=52.0,
            sensibilidad_rx_dbm=-86.0,
            sensibilidad_rx_map={
                "80": {"mcs_min": -86.0, "mcs_max": -47.0},
            },
        )
        res = compute_rf_budget(req, session=session)

        qualifying = [
            row for row in res.tabla_mcs
            if row.alcanzable and row.disponibilidad_pct >= 99.99
        ]
        assert len(qualifying) >= 2
        expected_ref = min(reversed(qualifying), key=lambda r: r.disponibilidad_pct)

        assert res.disponibilidad_estimada_pct == expected_ref.disponibilidad_pct
        assert res.disponibilidad_estimada_pct < res.tabla_mcs[0].disponibilidad_pct
        assert res.modo_mcs_alcanzable == expected_ref.modo
        assert res.modulacion_alcanzable == expected_ref.modulacion
        assert res.capacidad_util_mbps == expected_ref.capacidad_neta_mbps
        assert res.fade_margin_db == expected_ref.fade_margin_db
        assert res.sensibilidad_rx_dbm == expected_ref.umbral_rx_dbm
        expected_outage = round((1.0 - (res.disponibilidad_estimada_pct / 100.0)) * 525600.0, 2)
        assert res.tiempo_fuera_servicio_min_anual == expected_outage
        assert res.cumple_99_99 is True


def test_availability_falls_back_when_no_mcs_reaches_99_99():
    """Verifica que si ningún escalón MCS alcanza 99.99%, se conserve la disponibilidad base del enlace."""
    sqlite_engine = create_engine("sqlite:///:memory:")
    SQLModel.metadata.create_all(sqlite_engine)

    with Session(sqlite_engine) as session:
        req = RFBudgetRequest(
            distancia_km=45.0,
            frecuencia_ghz=5.8,
            ancho_canal_mhz=80,
            potencia_tx_dbm=18.0,
            ganancia_antena_a_dbi=23.0,
            ganancia_antena_b_dbi=23.0,
            perdidas_adicionales_db=4.0,
            altitud_a_m=60.0,
            altitud_b_m=55.0,
            sensibilidad_rx_dbm=-86.0,
        )
        res = compute_rf_budget(req, session=session)

        assert all(row.disponibilidad_pct < 99.99 for row in res.tabla_mcs)
        assert res.disponibilidad_estimada_pct == res.tabla_mcs[0].disponibilidad_pct
        assert res.cumple_99_99 is False


def test_manual_mcs_mode_overrides_active_modulation_and_metrics():
    """Verifica que seleccionar una modulación manual recalcule capacidad, fade margin, disponibilidad y outage."""
    sqlite_engine = create_engine("sqlite:///:memory:")
    SQLModel.metadata.create_all(sqlite_engine)

    with Session(sqlite_engine) as session:
        base_kwargs = dict(
            distancia_km=12.0,
            frecuencia_ghz=5.8,
            ancho_canal_mhz=80,
            potencia_tx_dbm=25.0,
            ganancia_antena_a_dbi=34.0,
            ganancia_antena_b_dbi=34.0,
            perdidas_adicionales_db=2.0,
            altitud_a_m=150.0,
            altitud_b_m=52.0,
            sensibilidad_rx_dbm=-86.0,
            sensibilidad_rx_map={
                "80": {"mcs_min": -86.0, "mcs_max": -47.0},
            },
        )
        auto_res = compute_rf_budget(RFBudgetRequest(**base_kwargs), session=session)
        manual_res = compute_rf_budget(
            RFBudgetRequest(**base_kwargs, modo_mcs_manual="64-QAM 2/3"),
            session=session,
        )

        target_row = next(r for r in auto_res.tabla_mcs if r.modo == "64-QAM 2/3")
        assert manual_res.modo_mcs_alcanzable == "64-QAM 2/3"
        assert manual_res.modulacion_alcanzable == "64-QAM"
        assert manual_res.capacidad_util_mbps == target_row.capacidad_neta_mbps
        assert manual_res.fade_margin_db == target_row.fade_margin_db
        assert manual_res.sensibilidad_rx_dbm == target_row.umbral_rx_dbm
        assert manual_res.disponibilidad_estimada_pct == target_row.disponibilidad_pct
        assert len(manual_res.tabla_mcs) == len(auto_res.tabla_mcs)
