"""Constantes físicas, electromagnéticas y perfiles de modulación puros del Dominio RF.

Este módulo no posee dependencias de infraestructura ni de base de datos.
"""

from typing import Any, Dict, List

# Radio medio volumétrico de la Tierra según IUGG / WGS84 (en kilómetros)
EARTH_RADIUS_KM: float = 6371.0088

# Parámetros del elipsoide WGS-84 (Fórmulas de Vincenty)
WGS84_A_M: float = 6378137.0
WGS84_F: float = 1.0 / 298.257223563
WGS84_B_M: float = WGS84_A_M * (1.0 - WGS84_F)

# Factor de curvatura terrestre efectiva estándar (atmósfera estándar ITU-R P.452 / P.530)
DEFAULT_K_FACTOR: float = 1.333

# Factor K en condiciones adversas / sub-refracción crítica
WORST_CASE_K_FACTOR: float = 0.667

# Velocidad de la luz en el vacío (m/s)
SPEED_OF_LIGHT_MS: float = 299_792_458.0
SPEED_OF_LIGHT_MPS: float = SPEED_OF_LIGHT_MS

# Constante aditiva en dB para Pérdida en el Espacio Libre (FSPL con d en km y f en GHz)
FSPL_CONSTANT_DB: float = 92.45

# Densidad espectral de ruido térmico estándar a T0 = 290 K (-174 dBm/Hz) y Figura de Ruido típica (NF)
THERMAL_NOISE_DENSITY_DBM_HZ: float = -174.0
DEFAULT_RECEIVER_NOISE_FIGURE_DB: float = 5.0

# Fracción mínima recomendada de despeje de la primera zona de Fresnel (60%)
FRESNEL_CLEARANCE_RATIO: float = 0.60
FRESNEL_CLEARANCE_FACTOR: float = FRESNEL_CLEARANCE_RATIO

# Identificadores de colecciones geoespaciales de referencia
ETH_CANOPY_ASSET: str = "users/nlang/ETH_GlobalCanopyHeight_2020_10m_v1"
ETH_SD_ASSET: str = "users/nlang/ETH_GlobalCanopyHeightSD_2020_10m_v1"
GEDI_MONTHLY_ASSET: str = "LARSE/GEDI/GEDI02_A_002_MONTHLY"

# Perfiles de Modulación y Codificación (MCS 0 a MCS 13) puros de dominio
DEFAULT_MCS_PROFILE: List[Dict[str, Any]] = [
    {"mcs_label": "MCS0", "modo": "BPSK 1/2", "modulacion": "BPSK", "code_rate": 0.50, "delta_snr_db": 0.0, "spec_eff": 0.75},
    {"mcs_label": "MCS1", "modo": "QPSK 1/2", "modulacion": "QPSK", "code_rate": 0.50, "delta_snr_db": 3.0, "spec_eff": 1.50},
    {"mcs_label": "MCS2", "modo": "QPSK 3/4", "modulacion": "QPSK", "code_rate": 0.75, "delta_snr_db": 6.0, "spec_eff": 2.25},
    {"mcs_label": "MCS3", "modo": "16-QAM 1/2", "modulacion": "16-QAM", "code_rate": 0.50, "delta_snr_db": 9.0, "spec_eff": 3.00},
    {"mcs_label": "MCS4", "modo": "16-QAM 3/4", "modulacion": "16-QAM", "code_rate": 0.75, "delta_snr_db": 12.0, "spec_eff": 4.50},
    {"mcs_label": "MCS5", "modo": "64-QAM 2/3", "modulacion": "64-QAM", "code_rate": 0.67, "delta_snr_db": 16.0, "spec_eff": 6.00},
    {"mcs_label": "MCS6", "modo": "64-QAM 3/4", "modulacion": "64-QAM", "code_rate": 0.75, "delta_snr_db": 18.0, "spec_eff": 6.75},
    {"mcs_label": "MCS7", "modo": "64-QAM 5/6", "modulacion": "64-QAM", "code_rate": 0.83, "delta_snr_db": 20.0, "spec_eff": 7.50},
    {"mcs_label": "MCS8", "modo": "256-QAM 3/4", "modulacion": "256-QAM", "code_rate": 0.75, "delta_snr_db": 24.0, "spec_eff": 9.00},
    {"mcs_label": "MCS9", "modo": "256-QAM 5/6", "modulacion": "256-QAM", "code_rate": 0.83, "delta_snr_db": 26.0, "spec_eff": 10.00},
    {"mcs_label": "MCS10", "modo": "1024-QAM 3/4", "modulacion": "1024-QAM", "code_rate": 0.75, "delta_snr_db": 30.0, "spec_eff": 11.25},
    {"mcs_label": "MCS11", "modo": "1024-QAM 5/6", "modulacion": "1024-QAM", "code_rate": 0.83, "delta_snr_db": 33.0, "spec_eff": 12.50},
]

EXTENDED_MCS_PROFILE_4096QAM: List[Dict[str, Any]] = DEFAULT_MCS_PROFILE + [
    {"mcs_label": "MCS12", "modo": "4096-QAM 3/4", "modulacion": "4096-QAM", "code_rate": 0.75, "delta_snr_db": 36.0, "spec_eff": 13.50},
    {"mcs_label": "MCS13", "modo": "4096-QAM 5/6", "modulacion": "4096-QAM", "code_rate": 0.83, "delta_snr_db": 39.0, "spec_eff": 15.00},
]
