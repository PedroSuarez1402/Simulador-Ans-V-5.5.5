"""Patrón Facade (Fachada) para la Orquestación de Cálculos RF y Perfiles Topográficos.

`LinkBudgetFacade` encapsula la complejidad de coordinar múltiples subsistemas
(geodesia, elevación con caché Flyweight, obstrucciones GEE/OSM y presupuesto de enlace ITU-R P.530-17)
detrás de una interfaz limpia y unificada (`execute()`, `execute_full_simulation()`).
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional

import numpy as np
from sqlmodel import Session

from app.api.v1.schemas.profile import ProfilePoint, ProfileRequest, ProfileResponse
from app.api.v1.schemas.rf import (
    ChainRFBudgetRequest,
    ChainRFBudgetResponse,
    HopRFBudgetResult,
    PmpBudgetRequest,
    PmpBudgetResponse,
    PmpCpeBudgetResult,
    RFBudgetRequest,
    RFBudgetResponse,
)
from app.domain.entities import RFSimulationInput
from app.domain.interfaces import CanopyProviderPort, ElevationProviderPort
from app.domain.rf_math import (
    calculate_profile_geometry,
    default_rx_sensitivity_for_bw,
    evaluate_rf_budget,
    geodesic_wgs84_inverse,
)
from app.infrastructure.canopy.gee_adapter import GEECanopyAdapter
from app.infrastructure.elevation.flyweight_cache import FlyweightElevationAdapter
from app.infrastructure.repositories.equipment_repository import SQLModelEquipmentRepository


class LinkBudgetFacade:
    """Fachada de aplicación para cálculos radioeléctricos y perfiles topográficos.

    Permite que los controladores FastAPI (`app/api/v1/endpoints/`) deleguen toda la
    orquestación secuencial (Geo -> DEM Flyweight -> Canopy GEE -> RF Math -> DB Repo)
    invocando únicamente `facade.execute(...)` o `facade.execute_full_simulation(...)`.
    """

    def __init__(
        self,
        session: Optional[Session] = None,
        elevation_provider: Optional[ElevationProviderPort] = None,
        canopy_provider: Optional[CanopyProviderPort] = None,
    ) -> None:
        self.session = session
        self.equipment_repo = SQLModelEquipmentRepository(session)
        self.elevation_provider = elevation_provider or FlyweightElevationAdapter()
        self.canopy_provider = canopy_provider or GEECanopyAdapter()

    def execute(self, request: RFBudgetRequest) -> RFBudgetResponse:
        """Ejecuta el presupuesto de potencia RF completo e ITU-R P.530-17."""
        db_radio = self.equipment_repo.get_radio(request.radio_id)
        result = evaluate_rf_budget(request=request, db_radio=db_radio)
        if isinstance(result, RFBudgetResponse):
            return result
        return RFBudgetResponse(**result)

    def execute_chain(self, request: ChainRFBudgetRequest) -> ChainRFBudgetResponse:
        """Evalúa cada salto de una cadena multi-salto y calcula disponibilidad acumulada extremo a extremo."""
        hop_results: List[HopRFBudgetResult] = []
        total_dist_km = 0.0
        avail_product = 1.0
        total_downtime_min = 0.0
        bottleneck_mbps: Optional[float] = None
        all_pass_99_99 = True

        radio_cache: Dict[int, Any] = {}
        for hop in request.hops:
            db_radio = None
            if hop.radio_id is not None:
                if hop.radio_id not in radio_cache:
                    radio_cache[hop.radio_id] = self.equipment_repo.get_radio(hop.radio_id)
                db_radio = radio_cache[hop.radio_id]

            rf_req = RFBudgetRequest(
                distancia_km=hop.distancia_km,
                frecuencia_ghz=hop.frecuencia_ghz,
                potencia_tx_dbm=hop.potencia_tx_dbm,
                ganancia_antena_a_dbi=hop.ganancia_antena_a_dbi,
                ganancia_antena_b_dbi=hop.ganancia_antena_b_dbi,
                perdidas_adicionales_db=hop.perdidas_adicionales_db,
                perdida_cable_a_db=hop.perdida_cable_a_db,
                perdida_cable_b_db=hop.perdida_cable_b_db,
                perdida_exceso_db=hop.perdida_exceso_db,
                altitud_a_m=hop.altitud_a_m,
                altitud_b_m=hop.altitud_b_m,
                sensibilidad_rx_dbm=hop.sensibilidad_rx_dbm,
                margen_disponibilidad_min_db=hop.margen_disponibilidad_min_db,
                ancho_canal_mhz=hop.ancho_canal_mhz,
                factor_k=hop.factor_k,
                k_geo=hop.k_geo,
                radio_id=hop.radio_id,
                sensibilidad_rx_map=hop.sensibilidad_rx_map,
                throughput_radio_gbps=hop.throughput_radio_gbps,
                noise_figure_db=hop.noise_figure_db,
                modo_mcs_manual=hop.modo_mcs_manual,
            )
            hop_budget = evaluate_rf_budget(request=rf_req, db_radio=db_radio)
            hop_results.append(
                HopRFBudgetResult(
                    hop_index=hop.hop_index,
                    site_from_name=hop.site_from_name,
                    site_to_name=hop.site_to_name,
                    budget=hop_budget,
                )
            )
            total_dist_km += hop_budget.distancia_km
            avail_product *= (hop_budget.disponibilidad_estimada_pct / 100.0)
            total_downtime_min += hop_budget.tiempo_fuera_servicio_min_anual
            if bottleneck_mbps is None or hop_budget.capacidad_util_mbps < bottleneck_mbps:
                bottleneck_mbps = hop_budget.capacidad_util_mbps
            if not hop_budget.cumple_99_99:
                all_pass_99_99 = False

        cumulative_avail_pct = round(avail_product * 100.0, 4)
        cumple_global = all_pass_99_99 and (cumulative_avail_pct >= 99.99)
        cap_bottleneck = round(bottleneck_mbps or 0.0, 1)

        if cumple_global:
            eval_global = (
                f"CADENA MULTI-SALTO VIABLE ({len(hop_results)} vanos): "
                f"Disponibilidad acumulada {cumulative_avail_pct:.4f}% (>= 99.99%), "
                f"capacidad útil extremo a extremo ~{cap_bottleneck} Mbps."
            )
        else:
            eval_global = (
                f"CADENA MULTI-SALTO CON RIESGO DE DESVANECIMIENTO ({len(hop_results)} vanos): "
                f"Disponibilidad compuesta {cumulative_avail_pct:.4f}%, "
                f"cuello de botella ~{cap_bottleneck} Mbps."
            )

        return ChainRFBudgetResponse(
            total_hops=len(hop_results),
            distancia_total_km=round(total_dist_km, 3),
            disponibilidad_acumulada_pct=cumulative_avail_pct,
            tiempo_fuera_servicio_total_min_anual=round(total_downtime_min, 2),
            capacidad_cuello_botella_mbps=cap_bottleneck,
            cumple_99_99_global=cumple_global,
            evaluacion_global=eval_global,
            hops=hop_results,
        )

    def execute_pmp(self, request: PmpBudgetRequest) -> PmpBudgetResponse:
        """Evalúa en paralelo todos los enlaces radiales entre una Estación Base (AP) y múltiples CPEs."""
        ap = request.ap
        radio_ids = {ap.radio_id} if ap.radio_id is not None else set()
        for cpe in request.cpes:
            if cpe.radio_id is not None:
                radio_ids.add(cpe.radio_id)
        preloaded_radios = {rid: self.equipment_repo.get_radio(rid) for rid in radio_ids}

        def _eval_cpe(cpe: Any) -> PmpCpeBudgetResult:
            prof_req = ProfileRequest(
                lat_a=ap.lat,
                lon_a=ap.lon,
                altura_a_m=ap.height_m,
                lat_b=cpe.lat,
                lon_b=cpe.lon,
                altura_b_m=cpe.height_m,
                frecuencia_ghz=ap.frecuencia_ghz,
                factor_k=ap.factor_k,
                samples=request.samples_per_cpe,
                provider=request.provider,
                suavizado=request.suavizado,
            )
            prof_res = self.execute_profile(prof_req)

            elev_ap = float(prof_res.puntos[0].elevacion_terreno_m) if prof_res.puntos else 0.0
            elev_cpe = float(prof_res.puntos[-1].elevacion_terreno_m) if prof_res.puntos else 0.0
            dist_km = max(0.05, prof_res.distancia_total_km)

            sens_rx = (
                cpe.sensibilidad_rx_dbm
                if cpe.sensibilidad_rx_dbm is not None
                else ap.sensibilidad_rx_dbm
            )

            eff_radio_id = cpe.radio_id or ap.radio_id
            rf_req = RFBudgetRequest(
                distancia_km=dist_km,
                frecuencia_ghz=ap.frecuencia_ghz,
                ancho_canal_mhz=ap.ancho_canal_mhz,
                potencia_tx_dbm=ap.potencia_tx_dbm,
                ganancia_antena_a_dbi=ap.antenna_gain_dbi,
                ganancia_antena_b_dbi=cpe.antenna_gain_dbi,
                perdidas_adicionales_db=ap.perdidas_adicionales_db,
                altitud_a_m=elev_ap + ap.height_m,
                altitud_b_m=elev_cpe + cpe.height_m,
                sensibilidad_rx_dbm=sens_rx,
                margen_disponibilidad_min_db=ap.margen_disponibilidad_min_db,
                factor_k=ap.factor_k,
                radio_id=eff_radio_id,
            )
            db_radio = preloaded_radios.get(eff_radio_id) if eff_radio_id is not None else None
            rf_res = evaluate_rf_budget(request=rf_req, db_radio=db_radio)

            min_clr = float(prof_res.resumen_despeje.get("despeje_minimo_terreno_m", 0.0))
            obs_pts = int(prof_res.resumen_despeje.get("puntos_con_obstruccion", 0))
            estado_los = str(prof_res.resumen_despeje.get("estado_linea_vista", "DESPEJADO"))

            return PmpCpeBudgetResult(
                cpe_id=cpe.cpe_id,
                cpe_name=cpe.name,
                ap_name=ap.name,
                lat=cpe.lat,
                lon=cpe.lon,
                height_m=cpe.height_m,
                distancia_km=prof_res.distancia_total_km,
                azimut_ap_cpe_deg=prof_res.azimut_ab_deg,
                azimut_cpe_ap_deg=prof_res.azimut_ba_deg,
                despeje_minimo_m=min_clr,
                puntos_obstruidos=obs_pts,
                estado_los=estado_los,
                fspl_db=rf_res.fspl_db,
                eirp_ap_dbm=rf_res.eirp_a_dbm,
                nivel_rx_dbm=rf_res.nivel_rx_dbm,
                sensibilidad_rx_dbm=rf_res.sensibilidad_rx_dbm,
                ruido_piso_dbm=rf_res.ruido_piso_dbm,
                fade_margin_db=rf_res.fade_margin_db,
                fade_margin_favorable_db=rf_res.fade_margin_favorable_db,
                fade_margin_desfavorable_db=rf_res.fade_margin_desfavorable_db,
                margen_requerido_99_99_db=rf_res.margen_requerido_99_99_db,
                disponibilidad_itu_pct=rf_res.disponibilidad_estimada_pct,
                tiempo_fuera_servicio_min_anual=rf_res.tiempo_fuera_servicio_min_anual,
                cumple_99_99=rf_res.cumple_99_99,
                modulacion_alcanzable=rf_res.modulacion_alcanzable,
                modo_mcs_alcanzable=rf_res.modo_mcs_alcanzable,
                capacidad_util_mbps=rf_res.capacidad_util_mbps,
                profile=prof_res,
                budget=rf_res,
            )

        cold_count = sum(
            1
            for cpe in request.cpes
            if not self.elevation_provider.is_profile_cached(
                lat_a=ap.lat,
                lon_a=ap.lon,
                lat_b=cpe.lat,
                lon_b=cpe.lon,
                samples=request.samples_per_cpe,
                smooth=request.suavizado,
            )
        )
        if cold_count > 1:
            with ThreadPoolExecutor(max_workers=min(6, cold_count)) as pool:
                results = list(pool.map(_eval_cpe, request.cpes))
        else:
            results = [_eval_cpe(c) for c in request.cpes]

        cpes_despejados = 0
        cpes_99_99 = 0
        min_avail = 100.0
        total_cap = 0.0
        for item in results:
            if item.puntos_obstruidos == 0:
                cpes_despejados += 1
            if item.cumple_99_99 and item.puntos_obstruidos == 0:
                cpes_99_99 += 1
            if item.disponibilidad_itu_pct < min_avail:
                min_avail = item.disponibilidad_itu_pct
            total_cap += item.capacidad_util_mbps

        total_cpes = len(results)
        avg_cap = round(total_cap / total_cpes, 1) if total_cpes > 0 else 0.0
        min_avail_out = round(min_avail if total_cpes > 0 else 0.0, 4)

        eval_sector = (
            f"SECTOR PMP ({ap.name}): {cpes_despejados}/{total_cpes} CPEs con LOS despejada, "
            f"{cpes_99_99}/{total_cpes} cumplen objetivo ITU-R 99.99%. "
            f"Capacidad media ~{avg_cap} Mbps."
        )

        return PmpBudgetResponse(
            ap_name=ap.name,
            total_cpes=total_cpes,
            cpes_despejados_los=cpes_despejados,
            cpes_cumplen_99_99=cpes_99_99,
            disponibilidad_minima_pct=min_avail_out,
            capacidad_promedio_mbps=avg_cap,
            evaluacion_sector=eval_sector,
            results=results,
        )

    def execute_profile(self, request: ProfileRequest) -> ProfileResponse:
        """Orquesta el cálculo geodésico y de perfil topográfico usando la caché Flyweight."""
        elev_points = self.elevation_provider.fetch_profile(
            lat_a=request.lat_a,
            lon_a=request.lon_a,
            lat_b=request.lat_b,
            lon_b=request.lon_b,
            samples=request.samples,
            smooth=request.suavizado,
        )
        total_dist_km, az_ab, az_ba = geodesic_wgs84_inverse(
            request.lat_a, request.lon_a, request.lat_b, request.lon_b
        )

        elevations = [p["elevacion_m"] for p in elev_points]
        distances = [p["distancia_km"] for p in elev_points]

        geom = calculate_profile_geometry(
            elevations=elevations,
            distances_km=distances,
            height_a_m=request.altura_a_m,
            height_b_m=request.altura_b_m,
            freq_ghz=request.frecuencia_ghz,
            k_factor=request.factor_k,
        )

        clr_arr = geom["clearance_terrain_m"]
        terr_arr = geom["terrain_curved_m"]
        flow_arr = geom["fresnel_lower_m"]
        fup_arr = geom["fresnel_upper_m"]
        los_arr = geom["los_m"]
        los_w_arr = geom["los_worst_m"]

        clearances = np.round(clr_arr, 2).tolist()
        terr_curved_l = np.round(terr_arr, 2).tolist()
        fresnel_low_l = np.round(flow_arr, 2).tolist()
        fresnel_up_l = np.round(fup_arr, 2).tolist()
        cota_los_l = np.round(los_arr, 2).tolist()
        cota_los_w_l = np.round(los_w_arr, 2).tolist()
        margen_los_l = np.round(los_arr - terr_arr, 2).tolist()
        margen_fresnel_l = np.round(flow_arr - terr_arr, 2).tolist()

        min_clearance = float(np.min(clr_arr)) if len(clr_arr) > 0 else 0.0
        obstructed_count = int(np.sum(np.asarray(clearances) < 0))

        puntos: List[ProfilePoint] = [
            ProfilePoint.model_construct(
                sample_index=idx,
                distancia_km=pt["distancia_km"],
                lat=pt["lat"],
                lon=pt["lon"],
                elevacion_terreno_m=pt["elevacion_m"],
                cota_los_m=c_los,
                cota_los_worst_m=c_los_w,
                fresnel_superior_m=f_up,
                fresnel_inferior_m=f_low,
                altura_arbol_auto_m=0.0,
                altura_arbol_m=0.0,
                altura_edificio_auto_m=0.0,
                altura_edificio_m=0.0,
                presencia_edificio=0.0,
                tipo_estructura=None,
                cota_obstruccion_m=t_curv,
                margen_los_m=m_los,
                margen_fresnel_m=m_fres,
                margen_despeje_m=clr,
                status=(
                    "🔴 Obstruye LOS"
                    if clr < 0
                    else ("🟠 Invade Fresnel 60%" if f_low < t_curv else "🟢 Despejado")
                ),
            )
            for idx, (pt, clr, t_curv, f_low, f_up, c_los, c_los_w, m_los, m_fres) in enumerate(
                zip(
                    elev_points,
                    clearances,
                    terr_curved_l,
                    fresnel_low_l,
                    fresnel_up_l,
                    cota_los_l,
                    cota_los_w_l,
                    margen_los_l,
                    margen_fresnel_l,
                )
            )
        ]

        resumen = {
            "distancia_km": round(total_dist_km, 3),
            "despeje_minimo_terreno_m": round(min_clearance, 2),
            "puntos_con_obstruccion": obstructed_count,
            "estado_linea_vista": "DESPEJADO" if obstructed_count == 0 else "OBSTRUIDO POR TERRENO",
        }

        return ProfileResponse(
            distancia_total_km=round(total_dist_km, 3),
            azimut_ab_deg=az_ab,
            azimut_ba_deg=az_ba,
            puntos=puntos,
            resumen_despeje=resumen,
        )

    def execute_full_simulation(self, sim_input: RFSimulationInput) -> Dict[str, Any]:
        """Orquesta secuencialmente Geodesia + Elevación Flyweight + Dosel GEE + Presupuesto RF."""
        prof_req = ProfileRequest(
            lat_a=sim_input.lat_a,
            lon_a=sim_input.lon_a,
            altura_a_m=sim_input.height_a_m,
            lat_b=sim_input.lat_b,
            lon_b=sim_input.lon_b,
            altura_b_m=sim_input.height_b_m,
            frecuencia_ghz=sim_input.frecuencia_ghz,
            factor_k=sim_input.factor_k,
            samples=sim_input.samples,
        )
        profile_res = self.execute_profile(prof_req)

        if sim_input.include_canopy and profile_res.puntos:
            raw_dicts = [p.model_dump() for p in profile_res.puntos]
            enriched = self.canopy_provider.enrich_profile(raw_dicts)
            profile_res.puntos = [ProfilePoint(**pt) for pt in enriched]

        elev_a = float(profile_res.puntos[0].elevacion_terreno_m) if profile_res.puntos else 0.0
        elev_b = float(profile_res.puntos[-1].elevacion_terreno_m) if profile_res.puntos else 0.0

        rf_req = RFBudgetRequest(
            distancia_km=max(0.05, profile_res.distancia_total_km),
            frecuencia_ghz=sim_input.frecuencia_ghz,
            ancho_canal_mhz=sim_input.ancho_canal_mhz,
            potencia_tx_dbm=sim_input.potencia_tx_dbm,
            ganancia_antena_a_dbi=sim_input.ganancia_antena_a_dbi,
            ganancia_antena_b_dbi=sim_input.ganancia_antena_b_dbi,
            perdidas_adicionales_db=sim_input.perdidas_adicionales_db,
            altitud_a_m=elev_a + sim_input.height_a_m,
            altitud_b_m=elev_b + sim_input.height_b_m,
            sensibilidad_rx_dbm=default_rx_sensitivity_for_bw(sim_input.ancho_canal_mhz),
            factor_k=sim_input.factor_k,
            radio_id=sim_input.radio_a_id,
        )
        rf_res = self.execute(rf_req)

        return {
            "profile": profile_res.model_dump(),
            "rf_budget": rf_res.model_dump(),
        }
