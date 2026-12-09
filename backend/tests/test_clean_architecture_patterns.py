"""Pruebas unitarias para la arquitectura limpia (Clean Architecture) y patrones de diseño:
1. Patrón Flyweight (`ElevationTileFlyweight` y `ElevationFlyweightFactory`)
2. Patrón Facade (`LinkBudgetFacade`)
3. Patrón Strategy (`ReportStrategy`, `PTPReportStrategy`, `MultiHopReportStrategy`, `PMPReportStrategy`)
"""

from unittest.mock import patch
from sqlmodel import Session, SQLModel, create_engine

from app.domain.entities import GeoPoint, RFSimulationInput, TopologyKind
from app.domain.interfaces import ReportStrategy
from app.infrastructure.elevation import ElevationFlyweightFactory, ElevationTileFlyweight
from app.api.v1.schemas.profile import ProfilePoint
from app.api.v1.schemas.report import (
    ChainHopReportConfig,
    ChainInstallationReportRequest,
    InstallationReportRequest,
)
from app.api.v1.schemas.rf import RFBudgetRequest
from app.use_cases.report_generation import (
    MultiHopReportStrategy,
    PMPReportStrategy,
    PTPReportStrategy,
    ReportGeneratorContext,
    resolve_report_strategy,
)
from app.use_cases.rf_calculation import LinkBudgetFacade


def test_flyweight_shares_intrinsic_elevation_tiles():
    """Verifica que ElevationFlyweightFactory reutilice la misma instancia en RAM para coordenadas de la misma celda."""
    ElevationFlyweightFactory.clear()

    # Dos puntos separados por pocos centímetros caen en la misma celda de 4 decimales (~11m)
    t1 = ElevationFlyweightFactory.get_or_create_tile(1.60911, -78.72011, 24.5)
    t2 = ElevationFlyweightFactory.get_or_create_tile(1.60914, -78.72013, 24.5)

    assert isinstance(t1, ElevationTileFlyweight)
    assert t1 is t2
    stats = ElevationFlyweightFactory.stats()
    assert stats["cached_tiles"] == 1
    assert stats["hits"] >= 1


def test_link_budget_facade_executes_rf_and_full_simulation():
    """Verifica que LinkBudgetFacade orqueste el cálculo RF y la simulación completa."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)

    with Session(engine) as session:
        facade = LinkBudgetFacade(session=session)
        req = RFBudgetRequest(
            distancia_km=12.5,
            frecuencia_ghz=5.8,
            ancho_canal_mhz=40,
            potencia_tx_dbm=27.0,
            ganancia_antena_a_dbi=28.0,
            ganancia_antena_b_dbi=28.0,
            perdidas_adicionales_db=2.0,
            altitud_a_m=450.0,
            altitud_b_m=420.0,
            sensibilidad_rx_dbm=-89.0,
            factor_k=1.333,
        )
        res = facade.execute(req)
        assert res.fspl_db > 100.0
        assert res.disponibilidad_estimada_pct > 99.0
        assert len(res.tabla_mcs) >= 12


def test_report_strategy_selection_and_pdf_generation():
    """Verifica que el Patrón Strategy seleccione y ejecute PTP, MultiHop y PMP correctamente."""
    pts = [
        ProfilePoint(
            sample_index=0,
            distancia_km=0.0,
            lat=1.609,
            lon=-78.720,
            elevacion_terreno_m=20.0,
            cota_los_m=56.0,
            fresnel_superior_m=56.0,
            fresnel_inferior_m=56.0,
            altura_arbol_m=4.0,
            margen_despeje_m=15.0,
            status="🟢 Despejado",
        ),
        ProfilePoint(
            sample_index=1,
            distancia_km=10.0,
            lat=1.550,
            lon=-78.600,
            elevacion_terreno_m=40.0,
            cota_los_m=70.0,
            fresnel_superior_m=80.0,
            fresnel_inferior_m=60.0,
            altura_arbol_m=6.0,
            margen_despeje_m=14.0,
            status="🟢 Despejado",
        ),
    ]

    # 1. Estrategia PTP
    ptp_req = InstallationReportRequest(
        project_name="Enlace Troncal Tumaco",
        site_a_name="Nodo A",
        lat_a=1.609,
        lon_a=-78.720,
        height_a_m=36.0,
        site_b_name="Nodo B",
        lat_b=1.550,
        lon_b=-78.600,
        height_b_m=30.0,
        puntos=pts,
        bom_items=[],
    )
    strat_ptp = resolve_report_strategy(ptp_req, session=None)
    assert isinstance(strat_ptp, PTPReportStrategy)
    assert isinstance(strat_ptp, ReportStrategy)
    assert strat_ptp.topology_kind == TopologyKind.PTP
    pdf_ptp = ReportGeneratorContext(strat_ptp).execute_generation(ptp_req)
    assert pdf_ptp.startswith(b"%PDF")

    # 2. Estrategia Multi-Salto Lineal (A -> B -> C)
    mh_req = ChainInstallationReportRequest(
        project_name="Red Multi-Salto Nariño",
        hops=[
            ChainHopReportConfig(
                hop_index=0,
                site_from_name="Sitio A",
                lat_a=1.609,
                lon_a=-78.720,
                height_a_m=36.0,
                site_to_name="Sitio B",
                lat_b=1.550,
                lon_b=-78.600,
                height_b_m=30.0,
                puntos=pts,
            ),
            ChainHopReportConfig(
                hop_index=1,
                site_from_name="Sitio B",
                lat_a=1.550,
                lon_a=-78.600,
                height_a_m=30.0,
                site_to_name="Sitio C",
                lat_b=1.490,
                lon_b=-78.500,
                height_b_m=25.0,
                puntos=pts,
            ),
        ],
        bom_items=[],
    )
    strat_mh = resolve_report_strategy(mh_req, session=None)
    assert isinstance(strat_mh, MultiHopReportStrategy)
    assert strat_mh.topology_kind == TopologyKind.MULTIHOP
    pdf_mh = ReportGeneratorContext(strat_mh).execute_generation(mh_req)
    assert pdf_mh.startswith(b"%PDF")

    # 3. Estrategia PMP Radial (AP -> CPE 1, AP -> CPE 2)
    pmp_req = ChainInstallationReportRequest(
        project_name="Sector Multipunto AP Tumaco",
        hops=[
            ChainHopReportConfig(
                hop_index=0,
                site_from_name="AP Central",
                lat_a=1.609,
                lon_a=-78.720,
                height_a_m=40.0,
                site_to_name="CPE Suscriptor 1",
                lat_b=1.550,
                lon_b=-78.600,
                height_b_m=15.0,
                puntos=pts,
            ),
            ChainHopReportConfig(
                hop_index=1,
                site_from_name="AP Central",
                lat_a=1.609,
                lon_a=-78.720,
                height_a_m=40.0,
                site_to_name="CPE Suscriptor 2",
                lat_b=1.580,
                lon_b=-78.650,
                height_b_m=12.0,
                puntos=pts,
            ),
        ],
        bom_items=[],
    )
    strat_pmp = resolve_report_strategy(pmp_req, session=None)
    assert isinstance(strat_pmp, PMPReportStrategy)
    assert strat_pmp.topology_kind == TopologyKind.PMP
    pdf_pmp = ReportGeneratorContext(strat_pmp).execute_generation(pmp_req)
    assert pdf_pmp.startswith(b"%PDF")


def test_rx_and_eirp_invariant_to_additional_losses():
    """Verifica que EIRP y RX Estimado dependen solo de TX, ganancias y distancia (FSPL), y que las pérdidas adicionales solo afectan al Fade Margin."""
    from app.domain.rf_math import evaluate_rf_budget
    from app.api.v1.schemas.rf import RFBudgetRequest

    req_zero_loss = RFBudgetRequest(
        distancia_km=74.751,
        frecuencia_ghz=6.43,
        ancho_canal_mhz=20,
        potencia_tx_dbm=28.0,
        ganancia_antena_a_dbi=36.5,
        ganancia_antena_b_dbi=36.5,
        perdidas_adicionales_db=0.0,
        sensibilidad_rx_dbm=-92.0,
    )
    req_with_loss = RFBudgetRequest(
        distancia_km=74.751,
        frecuencia_ghz=6.43,
        ancho_canal_mhz=20,
        potencia_tx_dbm=28.0,
        ganancia_antena_a_dbi=36.5,
        ganancia_antena_b_dbi=36.5,
        perdidas_adicionales_db=4.0,
        sensibilidad_rx_dbm=-92.0,
    )

    res_0 = evaluate_rf_budget(req_zero_loss)
    res_4 = evaluate_rf_budget(req_with_loss)

    assert res_0.eirp_a_dbm == 64.5
    assert res_4.eirp_a_dbm == 64.5
    assert res_0.nivel_rx_dbm == res_4.nivel_rx_dbm
    assert round(res_0.tabla_mcs[0].fade_margin_db - res_4.tabla_mcs[0].fade_margin_db, 2) == 4.0


def test_antenna_gain_interpolation_by_frequency():
    """Verifica que resolve_antenna_gain_dbi interpole la ganancia según low/mid/high y frecuencia operativa."""
    from app.domain.rf_math import resolve_antenna_gain_dbi

    uhp_5800_35 = {
        "ganancia_dbi": 36.0,
        "ganancia_low_dbi": 33.1,
        "ganancia_mid_dbi": 34.8,
        "ganancia_high_dbi": 36.0,
        "frec_min_ghz": 4.9,
        "frec_max_ghz": 6.425,
    }

    assert resolve_antenna_gain_dbi(uhp_5800_35, 4.8) == 33.1
    assert resolve_antenna_gain_dbi(uhp_5800_35, 4.9) == 33.1
    assert resolve_antenna_gain_dbi(uhp_5800_35, 5.6625) == 34.8
    assert resolve_antenna_gain_dbi(uhp_5800_35, 6.425) == 36.0
    assert resolve_antenna_gain_dbi(uhp_5800_35, 6.6) == 36.0

    # A 5.42 GHz debe interpolar entre low (33.1 @ 4.9 GHz) y mid (34.8 @ 5.6625 GHz)
    gain_542 = resolve_antenna_gain_dbi(uhp_5800_35, 5.42)
    assert gain_542 == 34.26

    # Antena sin sub-bandas mantiene ganancia_dbi fija
    assert resolve_antenna_gain_dbi({"ganancia_dbi": 30.0}, 5.42) == 30.0


def test_dual_fade_margin_favorable_and_unfavorable_with_worst_case_itur():
    """Verifica los dos casos de Fade Margin (Base ± Pérdidas adicionales) y evaluación ITU-R sobre el peor caso."""
    from app.domain.rf_math import calculate_itu_p530_multipath, evaluate_rf_budget, free_space_path_loss
    from app.api.v1.schemas.rf import RFBudgetRequest

    # Caso exacto planteado: TX + G_A + G_B - FSPL ≈ -45 dBm con Sens. RX = -90 dBm y pérdidas = 5 dB
    req = RFBudgetRequest(
        distancia_km=47.72,
        frecuencia_ghz=5.42,
        ancho_canal_mhz=20,
        potencia_tx_dbm=28.0,
        ganancia_antena_a_dbi=33.85,
        ganancia_antena_b_dbi=33.85,
        perdidas_adicionales_db=5.0,
        altitud_a_m=100.0,
        altitud_b_m=100.0,
        sensibilidad_rx_dbm=-90.0,
    )
    res = evaluate_rf_budget(req)
    fspl = free_space_path_loss(47.72, 5.42)
    expected_rx = round(28.0 + 33.85 + 33.85 - fspl, 2)
    base_fm = round(expected_rx - (-90.0), 2)

    assert res.nivel_rx_dbm == expected_rx
    assert res.tabla_mcs[0].fade_margin_db == round(base_fm - 5.0, 2)
    assert res.fade_margin_favorable_db == round(res.fade_margin_desfavorable_db + 10.0, 2)
    assert res.fade_margin_db == res.fade_margin_desfavorable_db

    # ITU-R debe evaluarse exactamente con el caso poco favorable (peor caso)
    _, avail_worst, _, _, _ = calculate_itu_p530_multipath(
        fade_margin_db=res.fade_margin_desfavorable_db,
        distancia_km=req.distancia_km,
        frecuencia_ghz=req.frecuencia_ghz,
        altitud_a_m=100.0,
        altitud_b_m=100.0,
        has_explicit_heights=True,
    )
    assert res.disponibilidad_estimada_pct == avail_worst


def test_thermal_noise_floor_calculation_and_budget():
    """Verifica el cálculo de Ruido de Piso Térmico: N = -174 + 10*log10(BW_Hz) + NF."""
    from app.domain.rf_math import calculate_thermal_noise_floor, evaluate_rf_budget
    from app.api.v1.schemas.rf import RFBudgetRequest

    assert calculate_thermal_noise_floor(20, 5.0) == -95.99
    assert calculate_thermal_noise_floor(80, 5.0) == -89.97
    assert calculate_thermal_noise_floor(5, 5.0) == -102.01
    assert calculate_thermal_noise_floor(40, 4.0) == -93.98

    req = RFBudgetRequest(
        distancia_km=30.0,
        frecuencia_ghz=5.8,
        ancho_canal_mhz=20,
        potencia_tx_dbm=27.0,
        ganancia_antena_a_dbi=30.0,
        ganancia_antena_b_dbi=30.0,
        perdidas_adicionales_db=2.0,
        noise_figure_db=5.0,
    )
    res = evaluate_rf_budget(req)
    assert res.ruido_piso_dbm == -95.99
    assert res.figura_ruido_db == 5.0


def test_rx_level_viability_semaphore_classifications():
    """Verifica los 4 rangos exactos del semáforo de viabilidad según nivel_rx_dbm."""
    from app.domain.rf_math import classify_rx_level_viability, evaluate_rf_budget
    from app.api.v1.schemas.rf import RFBudgetRequest

    assert classify_rx_level_viability(-35.0)[0] == "SATURADO"
    assert "superior a -39 dBm" in classify_rx_level_viability(-38.9)[1]
    assert classify_rx_level_viability(-39.0)[0] == "ÓPTIMO"
    assert classify_rx_level_viability(-45.0)[0] == "ÓPTIMO"
    assert classify_rx_level_viability(-49.0)[0] == "ÓPTIMO"
    assert classify_rx_level_viability(-49.1)[0] == "REGULAR"
    assert classify_rx_level_viability(-56.0)[0] == "REGULAR"
    assert classify_rx_level_viability(-56.1)[0] == "NO ACEPTABLE"

    # Enlace en rango ÓPTIMO (-39 a -49 dBm)
    opt_req = RFBudgetRequest(
        distancia_km=14.2,
        frecuencia_ghz=5.8,
        ancho_canal_mhz=80,
        potencia_tx_dbm=24.0,
        ganancia_antena_a_dbi=30.5,
        ganancia_antena_b_dbi=30.5,
        perdidas_adicionales_db=2.0,
        sensibilidad_rx_dbm=-85.0,
    )
    opt_res = evaluate_rf_budget(opt_req)
    assert -49.0 <= opt_res.nivel_rx_dbm <= -39.0
    assert opt_res.evaluacion_viabilidad.startswith("ÓPTIMO — Nivel RX dentro del rango ideal")


def test_pure_domain_summarize_project_design_ptp_multihop_pmp():
    """Verifica que `summarize_project_design` resuma PTP, Multi-Hop y PMP sin dependencias de BD."""
    from app.domain.project_design import summarize_project_design

    ptp = summarize_project_design(
        {
            "topologyMode": "PTP_MULTIHOP",
            "siteA": {"name": "A", "lat": 4.6, "lon": -74.0, "height_m": 20.0},
            "siteB": {"name": "B", "lat": 4.7, "lon": -74.1, "height_m": 25.0},
            "freqGhz": 5.8,
        }
    )
    assert ptp.topology_mode == "PTP"
    assert ptp.site_count == 2
    assert ptp.link_count == 1
    assert ptp.distancia_total_km is not None and ptp.distancia_total_km > 10.0

    mh = summarize_project_design(
        {
            "topologyMode": "PTP_MULTIHOP",
            "nodes": [
                {"id": "1", "name": "A", "lat": 4.6, "lon": -74.0, "height_m": 20.0},
                {"id": "2", "name": "B", "lat": 4.7, "lon": -74.1, "height_m": 25.0},
                {"id": "3", "name": "C", "lat": 4.8, "lon": -74.2, "height_m": 30.0},
            ],
            "hops": [
                {"id": "h1", "fromNodeId": "1", "toNodeId": "2"},
                {"id": "h2", "fromNodeId": "2", "toNodeId": "3"},
            ],
            "freqGhz": 6.4,
        }
    )
    assert mh.topology_mode == "MULTIHOP"
    assert mh.site_count == 3
    assert mh.link_count == 2
    assert mh.distancia_total_km > ptp.distancia_total_km

    pmp = summarize_project_design(
        {
            "topologyMode": "PMP",
            "pmpAp": {"name": "AP", "lat": 6.24, "lon": -75.57, "height_m": 40.0},
            "pmpCpes": [
                {"id": "c1", "name": "CPE1", "lat": 6.28, "lon": -75.55, "height_m": 12.0},
                {"id": "c2", "name": "CPE2", "lat": 6.20, "lon": -75.59, "height_m": 12.0},
            ],
            "freqGhz": 5.4,
        }
    )
    assert pmp.topology_mode == "PMP"
    assert pmp.site_count == 3
    assert pmp.link_count == 2
    assert pmp.distancia_total_km is not None and pmp.distancia_total_km > 5.0





