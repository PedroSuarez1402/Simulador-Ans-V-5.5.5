import sys
from pathlib import Path

backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

import pytest

def test_buenavista_riometa_profile_curvature_and_straight_los():
    """Valida que la geometría de perfil use LOS recta y abombamiento de 95 m en el centro."""
    from app.services.geo_service import calculate_profile_geometry

    dists = [0.0, 40.1, 80.2]
    elevs = [632.0, 200.0, 265.0]

    geom = calculate_profile_geometry(
        elevations=elevs,
        distances_km=dists,
        height_a_m=25.0,
        height_b_m=70.0,
        freq_ghz=6.185,
        k_factor=1.33333333,
    )

    # 1. LOS es estrictamente recta
    assert geom["los_m"][0] == 657.0
    assert geom["los_m"][2] == 335.0
    assert geom["los_m"][1] == pytest.approx(496.0, abs=0.01)

    # 2. Abombamiento terrestre en el centro (40.1 km) es ~94.65 m (redondeado ~95 m)
    bulge_center = geom["bulge_m"][1]
    assert bulge_center == pytest.approx(94.65, abs=0.2)

    # 3. Terreno abombado en el centro = elevación DEM (200m) + ~94.65 m = ~294.65 m
    assert geom["terrain_curved_m"][1] == pytest.approx(294.65, abs=0.2)

    # 4. Los extremos tienen abombamiento cero
    assert geom["bulge_m"][0] == 0.0
    assert geom["bulge_m"][2] == 0.0
