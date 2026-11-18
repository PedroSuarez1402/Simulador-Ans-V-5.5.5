"""Curvas MCS y normalización/resolución de mapas de sensibilidad RX por ancho de canal."""

from typing import Any, Dict, List, Optional, Tuple


def build_mcs_curve(mcs_min: float, mcs_max: float) -> Dict[str, float]:
    """Genera los 14 umbrales de sensibilidad RX (MCS 0 a MCS 13) interpolados."""
    relative_steps = [
        ("MCS0", 0.0000),
        ("MCS1", 0.0769),
        ("MCS2", 0.1538),
        ("MCS3", 0.2308),
        ("MCS4", 0.3077),
        ("MCS5", 0.4103),
        ("MCS6", 0.4615),
        ("MCS7", 0.5128),
        ("MCS8", 0.6154),
        ("MCS9", 0.6667),
        ("MCS10", 0.7692),
        ("MCS11", 0.8462),
        ("MCS12", 0.9231),
        ("MCS13", 1.0000),
    ]
    span = float(mcs_max) - float(mcs_min)
    return {
        label: round(float(mcs_min) + factor * span, 1)
        for label, factor in relative_steps
    }


def _clean_mcs_dict(mcs_dict: Dict[str, Any]) -> Dict[str, float]:
    """Normaliza claves y convierte valores de un diccionario MCS a flotantes."""
    cleaned: Dict[str, float] = {}
    for k, v in mcs_dict.items():
        try:
            cleaned[str(k).upper().replace(" ", "")] = float(v)
        except (TypeError, ValueError):
            pass
    return cleaned


def normalize_rx_sensitivity_map(raw_map: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Normaliza el mapa de sensibilidad RX por ancho de canal (20, 40, 80, 160 MHz)."""
    if raw_map is None or not isinstance(raw_map, dict):
        return raw_map

    normalized: Dict[str, Any] = {}
    for bw_key, val in raw_map.items():
        key_str = str(bw_key).strip()
        if isinstance(val, (int, float)):
            normalized[key_str] = float(val)
        elif isinstance(val, dict):
            mcs_dict_raw = val.get("mcs") if isinstance(val.get("mcs"), dict) else {}
            mcs_min = val.get("mcs_min")
            mcs_max = val.get("mcs_max")

            if mcs_min is None and mcs_dict_raw:
                mcs_min = mcs_dict_raw.get("MCS0", mcs_dict_raw.get("MCS1"))
            if mcs_max is None and mcs_dict_raw:
                mcs_max = mcs_dict_raw.get("MCS13", mcs_dict_raw.get("MCS12", mcs_dict_raw.get("MCS11")))

            try:
                mcs_min_f = float(mcs_min) if mcs_min is not None else -83.0
            except (TypeError, ValueError):
                mcs_min_f = -83.0

            try:
                mcs_max_f = float(mcs_max) if mcs_max is not None else round(mcs_min_f + 39.0, 1)
            except (TypeError, ValueError):
                mcs_max_f = round(mcs_min_f + 39.0, 1)

            if mcs_min_f > mcs_max_f:
                mcs_min_f, mcs_max_f = mcs_max_f, mcs_min_f

            mcs_curve = build_mcs_curve(mcs_min_f, mcs_max_f)
            mcs_curve.update(_clean_mcs_dict(mcs_dict_raw))

            normalized[key_str] = {
                "mcs_min": round(mcs_min_f, 2),
                "mcs_max": round(mcs_max_f, 2),
                "mcs": mcs_curve,
            }
        else:
            normalized[key_str] = val

    return normalized


def default_rx_sensitivity_for_bw(channel_mhz: int) -> float:
    """Retorna la sensibilidad umbral base (BPSK 1/2) estándar según el ancho de canal."""
    if channel_mhz <= 20:
        return -92.0
    if channel_mhz <= 40:
        return -89.0
    if channel_mhz <= 80:
        return -86.0
    return -83.0


def extract_entry_thresholds(
    entry: Any,
    fallback_min: float,
) -> Tuple[float, Optional[float], Optional[Dict[str, float]]]:
    """Desempaqueta una entrada del mapa de sensibilidad RX (plana o estructurada por MCS)."""
    if isinstance(entry, (int, float)):
        return float(entry), None, None
    if isinstance(entry, dict):
        mcs_dict = entry.get("mcs") if isinstance(entry.get("mcs"), dict) else None
        raw_min = entry.get("mcs_min")
        raw_max = entry.get("mcs_max")
        if raw_min is None and mcs_dict:
            raw_min = mcs_dict.get("MCS0", mcs_dict.get("MCS1"))
        if raw_max is None and mcs_dict:
            raw_max = mcs_dict.get("MCS13", mcs_dict.get("MCS12", mcs_dict.get("MCS11")))
        try:
            min_f = float(raw_min) if raw_min is not None else fallback_min
        except (TypeError, ValueError):
            min_f = fallback_min
        try:
            max_f = float(raw_max) if raw_max is not None else None
        except (TypeError, ValueError):
            max_f = None
        clean_mcs = _clean_mcs_dict(mcs_dict) if mcs_dict else None
        return min_f, max_f, clean_mcs
    return fallback_min, None, None


def resolve_rx_sensitivity_details(
    rx_map: Optional[Dict[str, Any]],
    channel_mhz: int,
    fallback_dbm: float,
) -> Tuple[float, Optional[float], Optional[Dict[str, float]]]:
    """Obtiene `(mcs_min, mcs_max, mcs_curve)` del radio para el ancho de canal dado."""
    if not rx_map or not isinstance(rx_map, dict):
        return fallback_dbm, None, None

    key = str(channel_mhz)
    if key in rx_map and rx_map[key] is not None:
        return extract_entry_thresholds(rx_map[key], fallback_dbm)

    numeric_keys: List[Tuple[int, Any]] = []
    for k, v in rx_map.items():
        try:
            numeric_keys.append((int(str(k).replace("MHz", "").strip()), v))
        except (TypeError, ValueError):
            continue

    if numeric_keys:
        closest = min(numeric_keys, key=lambda item: abs(item[0] - channel_mhz))
        return extract_entry_thresholds(closest[1], fallback_dbm)

    return fallback_dbm, None, None
