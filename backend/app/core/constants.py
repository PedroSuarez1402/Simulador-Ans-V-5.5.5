"""Constantes físicas, geodésicas y astronómicas para cálculos de radioenlaces."""

# Radio medio volumétrico de la Tierra según IUGG / WGS84 (en kilómetros)
EARTH_RADIUS_KM: float = 6371.0088

# Factor K estándar de refracción atmosférica (4/3 ≈ 1.333)
DEFAULT_K_FACTOR: float = 1.333

# Factor K en condiciones adversas / sub-refracción crítica
WORST_CASE_K_FACTOR: float = 0.667

# Velocidad de la luz en el vacío (m/s)
SPEED_OF_LIGHT_MS: float = 299792458.0

# Datasets de satélite en Google Earth Engine
ETH_CANOPY_ASSET: str = "users/nlang/ETH_GlobalCanopyHeight_2020_10m_v1"
ETH_SD_ASSET: str = "users/nlang/ETH_GlobalCanopyHeightSD_2020_10m_v1"
GEDI_MONTHLY_ASSET: str = "LARSE/GEDI/GEDI02_A_002_MONTHLY"
