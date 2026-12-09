"""Patrón Facade para orquestar cálculo de perfiles topográficos simples y en grafo Multi-Salto."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from typing import Any, List, Tuple

from app.api.v1.schemas.profile import (
    ChainHopProfileResponse,
    ChainProfileRequest,
    ChainProfileResponse,
    ProfileRequest,
    ProfileResponse,
)
from app.infrastructure.elevation.flyweight_cache import FlyweightElevationAdapter
from app.use_cases.rf_calculation.link_budget_facade import LinkBudgetFacade


class ElevationProfileFacade:
    """Fachada de aplicación que coordina proveedor DEM Flyweight, geometría LOS/Fresnel y redes ramificadas."""

    def execute_profile(self, request: ProfileRequest) -> ProfileResponse:
        """Calcula el perfil geodésico y topográfico para un enlace punto a punto."""
        provider = FlyweightElevationAdapter(provider=request.provider or "Auto")
        return LinkBudgetFacade(elevation_provider=provider).execute_profile(request)

    def execute_chain_profile(self, request: ChainProfileRequest) -> ChainProfileResponse:
        """Calcula perfiles consolidados para una cadena consecutiva o grafo ramificado Multi-Salto."""
        sites = request.sites
        if len(sites) < 2:
            raise ValueError("Una cadena multi-salto requiere al menos 2 sitios (origen y destino).")

        total_dist_km = 0.0
        min_global_clearance = float("inf")
        any_obstructed = False
        any_fresnel_warn = False
        hop_responses: List[ChainHopProfileResponse] = []

        hop_pairs = (
            [
                (h.hop_index, h.site_from, h.site_to, h.frecuencia_ghz, h.factor_k)
                for h in request.hops
            ]
            if (request.hops and len(request.hops) > 0)
            else [(i, sites[i], sites[i + 1], None, None) for i in range(len(sites) - 1)]
        )

        provider = FlyweightElevationAdapter(provider=request.provider or "Auto")
        link_facade = LinkBudgetFacade(elevation_provider=provider)

        def _calc_hop(hop_tuple: Tuple[int, Any, Any, Any, Any]) -> ChainHopProfileResponse:
            hop_idx, site_from, site_to, hop_freq, hop_k = hop_tuple
            hop_req = ProfileRequest(
                lat_a=site_from.lat,
                lon_a=site_from.lon,
                altura_a_m=site_from.height_m,
                lat_b=site_to.lat,
                lon_b=site_to.lon,
                altura_b_m=site_to.height_m,
                frecuencia_ghz=hop_freq if hop_freq is not None else request.frecuencia_ghz,
                factor_k=hop_k if hop_k is not None else request.factor_k,
                samples=request.samples_per_hop,
                provider=request.provider,
                suavizado=request.suavizado,
            )
            hop_profile = link_facade.execute_profile(hop_req)
            return ChainHopProfileResponse(
                hop_index=hop_idx,
                site_from=site_from,
                site_to=site_to,
                profile=hop_profile,
            )

        cold_count = sum(
            1
            for _, site_from, site_to, _, _ in hop_pairs
            if not provider.is_profile_cached(
                lat_a=site_from.lat,
                lon_a=site_from.lon,
                lat_b=site_to.lat,
                lon_b=site_to.lon,
                samples=request.samples_per_hop,
                smooth=request.suavizado,
            )
        )
        if cold_count > 1:
            with ThreadPoolExecutor(max_workers=min(6, cold_count)) as pool:
                hop_responses = list(pool.map(_calc_hop, hop_pairs))
        else:
            hop_responses = [_calc_hop(hop) for hop in hop_pairs]

        for h_resp in hop_responses:
            hop_profile = h_resp.profile
            total_dist_km += hop_profile.distancia_total_km

            clearance = hop_profile.resumen_despeje.get("despeje_minimo_terreno_m", 0.0)
            if clearance < min_global_clearance:
                min_global_clearance = clearance

            obs_count = hop_profile.resumen_despeje.get("puntos_con_obstruccion", 0)
            if obs_count > 0:
                any_obstructed = True
            elif any(p.status.startswith("🟠") for p in hop_profile.puntos):
                any_fresnel_warn = True

        if any_obstructed:
            estado_global = "OBSTRUIDO POR TERRENO"
        elif any_fresnel_warn:
            estado_global = "INTRUSIÓN EN PRIMERA ZONA DE FRESNEL"
        else:
            estado_global = "DESPEJADO EN TODA LA CADENA"

        return ChainProfileResponse(
            total_sites=len(sites),
            total_hops=len(hop_responses),
            distancia_total_cadena_km=round(total_dist_km, 3),
            hops=hop_responses,
            despeje_minimo_global_m=round(min_global_clearance, 2) if min_global_clearance != float("inf") else 0.0,
            estado_global=estado_global,
        )
