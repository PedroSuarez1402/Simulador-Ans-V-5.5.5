"""Reglas puras de dominio para resumir y normalizar diseños de proyectos Cloud-First.

Libre de dependencias externas (SQLModel, SQLAlchemy, FastAPI o Pydantic).
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Any, Dict, List, Optional, Tuple

from app.domain.entities import TopologyKind
from app.domain.geodesy import geodesic_wgs84_inverse


@dataclass(frozen=True)
class ProjectHeaderSummary:
    """Metadatos indexables de cabecera calculados desde `design_payload`."""

    topology_mode: str
    site_count: int
    link_count: int
    frecuencia_ghz: Optional[float]
    distancia_total_km: Optional[float]
    sitio_a_nombre: str
    lat_a: Optional[float]
    lon_a: Optional[float]
    altura_a: float
    sitio_b_nombre: str
    lat_b: Optional[float]
    lon_b: Optional[float]
    altura_b: float
    capacidad_mbps: float
    potencia_tx_dbm: Optional[float]
    ancho_canal_mhz: Optional[int]
    factor_k: Optional[float]
    perdidas_adicionales_db: Optional[float]
    radio_id: Optional[int]
    antenna_id: Optional[int]
    distancia_km: Optional[float]
    azimut_ab_deg: Optional[float]
    azimut_ba_deg: Optional[float]


def _to_finite_float(val: Any) -> Optional[float]:
    if isinstance(val, bool) or val is None:
        return None
    try:
        num = float(val)
    except (TypeError, ValueError):
        return None
    return num if math.isfinite(num) else None


def _to_int_or_none(val: Any) -> Optional[int]:
    if isinstance(val, bool) or val is None:
        return None
    try:
        return int(val)
    except (TypeError, ValueError):
        return None


def _extract_site_coords(site: Any) -> Optional[Tuple[float, float]]:
    if not isinstance(site, dict):
        return None
    lat = _to_finite_float(site.get("lat"))
    lon = _to_finite_float(site.get("lon"))
    if lat is None or lon is None:
        return None
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
        return None
    return lat, lon


def _site_name(site: Any, default: str) -> str:
    if isinstance(site, dict):
        raw = str(site.get("name") or "").strip()
        if raw:
            return raw[:100]
    return default


def _site_height(site: Any, default: float = 20.0) -> float:
    if isinstance(site, dict):
        h = _to_finite_float(site.get("height_m"))
        if h is not None and h >= 0.0:
            return h
    return default


def _resolve_ptp_pairs(
    payload: Dict[str, Any],
) -> Tuple[List[Tuple[Dict[str, Any], Dict[str, Any]]], int, int]:
    nodes = payload.get("nodes") if isinstance(payload.get("nodes"), list) else []
    hops = payload.get("hops") if isinstance(payload.get("hops"), list) else []
    sites = payload.get("sites") if isinstance(payload.get("sites"), list) else []

    if nodes and hops:
        node_map: Dict[str, Dict[str, Any]] = {}
        for item in nodes:
            if isinstance(item, dict) and item.get("id") is not None:
                node_map[str(item["id"])] = item
        pairs: List[Tuple[Dict[str, Any], Dict[str, Any]]] = []
        for hop in hops:
            if not isinstance(hop, dict):
                continue
            src = node_map.get(str(hop.get("fromNodeId", "")), {})
            dst = node_map.get(str(hop.get("toNodeId", "")), {})
            pairs.append((src, dst))
        if pairs:
            return pairs, len(nodes), len(hops)

    if len(sites) >= 2:
        dict_sites = [s if isinstance(s, dict) else {} for s in sites]
        pairs = [(dict_sites[i], dict_sites[i + 1]) for i in range(len(dict_sites) - 1)]
        return pairs, len(dict_sites), len(pairs)

    site_a = payload.get("siteA") if isinstance(payload.get("siteA"), dict) else {}
    site_b = payload.get("siteB") if isinstance(payload.get("siteB"), dict) else {}
    return [(site_a, site_b)], 2, 1


def summarize_project_design(design_payload: Dict[str, Any]) -> ProjectHeaderSummary:
    """Calcula metadatos de cabecera y métricas geodésicas WGS-84 desde `design_payload`."""
    payload = design_payload if isinstance(design_payload, dict) else {}
    raw_mode = str(payload.get("topologyMode") or "PTP_MULTIHOP").strip().upper()

    if raw_mode == TopologyKind.PMP.value:
        pmp_ap = payload.get("pmpAp") if isinstance(payload.get("pmpAp"), dict) else {}
        if not pmp_ap and isinstance(payload.get("siteA"), dict):
            pmp_ap = payload["siteA"]
        cpes = [
            c for c in (payload.get("pmpCpes") or []) if isinstance(c, dict)
        ] if isinstance(payload.get("pmpCpes"), list) else []
        pairs = [(pmp_ap, cpe) for cpe in cpes]
        site_count = 1 + len(cpes)
        link_count = len(cpes)
        topology_mode = TopologyKind.PMP.value
        rep_a = pmp_ap
        rep_b = cpes[0] if cpes else (payload.get("siteB") if isinstance(payload.get("siteB"), dict) else {})
    else:
        pairs, site_count, link_count = _resolve_ptp_pairs(payload)
        is_multihop = (
            link_count > 1
            or site_count > 2
            or raw_mode == TopologyKind.MULTIHOP.value
        )
        topology_mode = TopologyKind.MULTIHOP.value if is_multihop else TopologyKind.PTP.value
        rep_a = pairs[0][0] if pairs else {}
        rep_b = pairs[0][1] if pairs else {}

    total_dist_km = 0.0
    valid_links = 0
    first_dist_km: Optional[float] = None
    first_az_ab: Optional[float] = None
    first_az_ba: Optional[float] = None

    for src, dst in pairs:
        coords_a = _extract_site_coords(src)
        coords_b = _extract_site_coords(dst)
        if coords_a is None or coords_b is None:
            continue
        dist_km, az_ab, az_ba = geodesic_wgs84_inverse(
            coords_a[0], coords_a[1], coords_b[0], coords_b[1]
        )
        total_dist_km += dist_km
        valid_links += 1
        if first_dist_km is None:
            first_dist_km = round(dist_km, 3)
            first_az_ab = round(az_ab, 2)
            first_az_ba = round(az_ba, 2)

    distancia_total_km = round(total_dist_km, 3) if valid_links > 0 else None
    coords_rep_a = _extract_site_coords(rep_a)
    coords_rep_b = _extract_site_coords(rep_b)

    frecuencia_ghz = _to_finite_float(payload.get("freqGhz"))
    if frecuencia_ghz is None:
        frecuencia_ghz = 5.8
    capacidad_mbps = _to_finite_float(payload.get("requiredCapacityMbps"))
    if capacidad_mbps is None or capacidad_mbps <= 0.0:
        capacidad_mbps = 500.0
    potencia_tx_dbm = _to_finite_float(payload.get("txPowerDbm"))
    ancho_canal_mhz = _to_int_or_none(payload.get("channelMhz"))
    factor_k = _to_finite_float(payload.get("factorK"))
    perdidas_db = _to_finite_float(payload.get("additionalLossesDb"))

    return ProjectHeaderSummary(
        topology_mode=topology_mode,
        site_count=max(1, site_count),
        link_count=max(0, link_count),
        frecuencia_ghz=frecuencia_ghz,
        distancia_total_km=distancia_total_km,
        sitio_a_nombre=_site_name(rep_a, "Sitio A"),
        lat_a=coords_rep_a[0] if coords_rep_a else None,
        lon_a=coords_rep_a[1] if coords_rep_a else None,
        altura_a=_site_height(rep_a, 20.0),
        sitio_b_nombre=_site_name(rep_b, "Sitio B"),
        lat_b=coords_rep_b[0] if coords_rep_b else None,
        lon_b=coords_rep_b[1] if coords_rep_b else None,
        altura_b=_site_height(rep_b, 20.0),
        capacidad_mbps=capacidad_mbps,
        potencia_tx_dbm=potencia_tx_dbm,
        ancho_canal_mhz=ancho_canal_mhz,
        factor_k=factor_k,
        perdidas_adicionales_db=perdidas_db,
        radio_id=_to_int_or_none(payload.get("selectedRadioAId")),
        antenna_id=_to_int_or_none(payload.get("selectedAntennaAId")),
        distancia_km=first_dist_km,
        azimut_ab_deg=first_az_ab,
        azimut_ba_deg=first_az_ba,
    )


def build_design_payload_from_legacy_fields(data: Dict[str, Any]) -> Dict[str, Any]:
    """Construye un `design_payload` v2.1 limpio a partir de campos planos Sitio A – Sitio B."""
    altura_a = _to_finite_float(data.get("altura_a"))
    altura_b = _to_finite_float(data.get("altura_b"))
    h_a = altura_a if altura_a is not None and altura_a >= 0.0 else 20.0
    h_b = altura_b if altura_b is not None and altura_b >= 0.0 else 20.0

    site_a = {
        "name": str(data.get("sitio_a_nombre") or "Sitio A").strip()[:100] or "Sitio A",
        "lat": _to_finite_float(data.get("lat_a")),
        "lon": _to_finite_float(data.get("lon_a")),
        "height_m": h_a,
    }
    site_b = {
        "name": str(data.get("sitio_b_nombre") or "Sitio B").strip()[:100] or "Sitio B",
        "lat": _to_finite_float(data.get("lat_b")),
        "lon": _to_finite_float(data.get("lon_b")),
        "height_m": h_b,
    }
    radio_id = _to_int_or_none(data.get("radio_id"))
    antenna_id = _to_int_or_none(data.get("antenna_id"))

    return {
        "topologyMode": "PTP_MULTIHOP",
        "siteA": dict(site_a),
        "siteB": dict(site_b),
        "sites": [dict(site_a), dict(site_b)],
        "nodes": [
            {"id": "node-0", **site_a},
            {"id": "node-1", **site_b},
        ],
        "hops": [
            {
                "id": "hop-0",
                "fromNodeId": "node-0",
                "toNodeId": "node-1",
                "fromHeightM": h_a,
                "toHeightM": h_b,
            }
        ],
        "activeHopIndex": 0,
        "freqGhz": _to_finite_float(data.get("frecuencia_ghz")) or 5.8,
        "factorK": _to_finite_float(data.get("factor_k")) or 1.333,
        "txPowerDbm": _to_finite_float(data.get("potencia_tx_dbm")) if data.get("potencia_tx_dbm") is not None else 24.0,
        "channelMhz": _to_int_or_none(data.get("ancho_canal_mhz")) or 80,
        "requiredCapacityMbps": _to_finite_float(data.get("capacidad_mbps")) or 500.0,
        "additionalLossesDb": _to_finite_float(data.get("perdidas_adicionales_db")) if data.get("perdidas_adicionales_db") is not None else 2.0,
        "selectedRadioAId": radio_id,
        "selectedRadioBId": radio_id,
        "selectedAntennaAId": antenna_id,
        "selectedAntennaBId": antenna_id,
        "symmetricEquipment": True,
        "obstacles": [],
        "exclusionZones": [],
    }


def apply_legacy_fields_to_design_payload(
    base_payload: Optional[Dict[str, Any]],
    updates: Dict[str, Any],
) -> Dict[str, Any]:
    """Sincroniza campos planos legacy dentro de un `design_payload` existente."""
    if not isinstance(base_payload, dict) or not base_payload:
        return build_design_payload_from_legacy_fields(updates)

    merged: Dict[str, Any] = dict(base_payload)
    site_a = dict(merged["siteA"]) if isinstance(merged.get("siteA"), dict) else {"name": "Sitio A", "lat": None, "lon": None, "height_m": 20.0}
    site_b = dict(merged["siteB"]) if isinstance(merged.get("siteB"), dict) else {"name": "Sitio B", "lat": None, "lon": None, "height_m": 20.0}

    if "sitio_a_nombre" in updates and updates["sitio_a_nombre"] is not None:
        site_a["name"] = str(updates["sitio_a_nombre"]).strip()[:100]
    if "lat_a" in updates:
        site_a["lat"] = updates["lat_a"]
    if "lon_a" in updates:
        site_a["lon"] = updates["lon_a"]
    if "altura_a" in updates and updates["altura_a"] is not None:
        site_a["height_m"] = float(updates["altura_a"])

    if "sitio_b_nombre" in updates and updates["sitio_b_nombre"] is not None:
        site_b["name"] = str(updates["sitio_b_nombre"]).strip()[:100]
    if "lat_b" in updates:
        site_b["lat"] = updates["lat_b"]
    if "lon_b" in updates:
        site_b["lon"] = updates["lon_b"]
    if "altura_b" in updates and updates["altura_b"] is not None:
        site_b["height_m"] = float(updates["altura_b"])

    merged["siteA"] = site_a
    merged["siteB"] = site_b

    sites = list(merged["sites"]) if isinstance(merged.get("sites"), list) else []
    if len(sites) >= 2:
        sites[0] = dict(site_a)
        sites[1] = dict(site_b)
        merged["sites"] = sites

    nodes = list(merged["nodes"]) if isinstance(merged.get("nodes"), list) else []
    if len(nodes) >= 2 and isinstance(nodes[0], dict) and isinstance(nodes[1], dict):
        nodes[0] = {**nodes[0], **site_a}
        nodes[1] = {**nodes[1], **site_b}
        merged["nodes"] = nodes

    field_map = {
        "frecuencia_ghz": "freqGhz",
        "factor_k": "factorK",
        "potencia_tx_dbm": "txPowerDbm",
        "ancho_canal_mhz": "channelMhz",
        "capacidad_mbps": "requiredCapacityMbps",
        "perdidas_adicionales_db": "additionalLossesDb",
        "radio_id": "selectedRadioAId",
        "antenna_id": "selectedAntennaAId",
    }
    for legacy_key, design_key in field_map.items():
        if legacy_key in updates:
            merged[design_key] = updates[legacy_key]
    if "radio_id" in updates and merged.get("symmetricEquipment", True):
        merged["selectedRadioBId"] = updates["radio_id"]
    if "antenna_id" in updates and merged.get("symmetricEquipment", True):
        merged["selectedAntennaBId"] = updates["antenna_id"]

    return merged
