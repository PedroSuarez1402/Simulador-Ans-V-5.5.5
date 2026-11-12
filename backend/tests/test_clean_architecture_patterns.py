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
    assert round(res_0.fade_margin_db - res_4.fade_margin_db, 2) == 4.0

