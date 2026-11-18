"""Reglas puras de dominio para clasificación de topologías de red (PTP, Multi-Salto Lineal/Ramificado y PMP)."""

from __future__ import annotations

from typing import Sequence, Tuple


def classify_chain_topology(
    project_name: str,
    hop_endpoints: Sequence[Tuple[str, str]],
) -> Tuple[bool, bool, str]:
    """Clasifica una topología multi-enlace en `(is_pmp, is_branched, topo_label)`.

    Distingue redes radiales PMP (1 Estación Base hacia todos los CPEs) de topologías
    Multi-Salto lineales o ramificadas en árbol donde un nodo concentrador comparte vanos.
    """
    proj_lower = (project_name or "").lower()
    explicit_pmp = any(k in proj_lower for k in ("pmp", "sector", "multipunto"))
    explicit_multihop = any(
        k in proj_lower for k in ("multi-salto", "multisalto", "cadena", "ramificad")
    )

    all_same_origin = (
        all(src == hop_endpoints[0][0] for src, _ in hop_endpoints[1:])
        if len(hop_endpoints) > 1
        else False
    )
    is_pmp = explicit_pmp or (all_same_origin and not explicit_multihop)

    is_branched = not is_pmp and any(
        hop_endpoints[i][0].strip() != hop_endpoints[i - 1][1].strip()
        for i in range(1, len(hop_endpoints))
    )

    if is_pmp:
        label = "PUNTO A MULTIPUNTO (PMP RADIAL)"
    elif is_branched:
        label = "MULTI-SALTO (RED RAMIFICADA / ÁRBOL PTP)"
    else:
        label = "MULTI-SALTO (PTP CONSECUTIVO)"

    return is_pmp, is_branched, label
