"""Esquemas DTO para respuestas estructuradas del perfil topográfico, vegetación y RF."""

from typing import List, Optional
from pydantic import BaseModel, Field


class ProfilePointResponse(BaseModel):
    sample: int
    lat: float
    lon: float
    distance_km: float
    elevation_m: float
    los_m: Optional[float] = None
    los_worst_m: Optional[float] = None
    f1_radius_m: Optional[float] = None
    fresnel_60_m: Optional[float] = None
    fresnel_upper_m: Optional[float] = None
    fresnel_lower_m: Optional[float] = None
    canopy_height_m: Optional[float] = None
    canopy_top_m: Optional[float] = None
    final_obstruction_top_m: Optional[float] = None
    los_clearance_m: Optional[float] = None
    fresnel_clearance_m: Optional[float] = None
    vegetation_detected: bool = False
    status: str = "🟢 Despejado"


class ProfileSummaryData(BaseModel):
    distance_km: float
    azimuth_ab_deg: float
    azimuth_ba_deg: float
    elevation_a_m: float
    elevation_b_m: float
    fspl_db: float
    eirp_dbm: float
    rsl_dbm: float
    fade_margin_db: float
    min_clearance_los_m: Optional[float] = None
    min_clearance_fresnel_m: Optional[float] = None
    is_los_clear: bool = True
    is_fresnel_clear: bool = True
    worst_status: str = "🟢 Despejado"
    total_samples: int
    elevation_provider: str
    canopy_loaded: bool = False


class ProfileResponse(BaseModel):
    success: bool = True
    summary: ProfileSummaryData
    points: List[ProfilePointResponse] = Field(default_factory=list)
