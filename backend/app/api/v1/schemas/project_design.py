"""Esquemas Pydantic para validar la estructura y ligereza de `design_payload`."""

import json
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, model_validator

DEFAULT_SCHEMA_VERSION = "2.1"
MAX_DESIGN_PAYLOAD_BYTES = 512 * 1024  # 512 KB máximo para configuración pura

FORBIDDEN_DERIVED_KEYS = frozenset(
    {
        "profile",
        "budget",
        "chainProfile",
        "chainBudget",
        "pmpResults",
        "hopProfilesByIndex",
        "hopBudgetsByIndex",
        "puntos",
        "elevation_profile",
        "rendered_images",
        "images",
        "map_image",
        "chart_image",
    }
)


def _scan_forbidden_payload_content(value: Any) -> Optional[str]:
    if isinstance(value, dict):
        for key, item in value.items():
            if str(key) in FORBIDDEN_DERIVED_KEYS:
                return f"El campo derivado '{key}' no debe persistirse en MySQL; el motor lo recalcula al abrir el proyecto."
            nested_err = _scan_forbidden_payload_content(item)
            if nested_err:
                return nested_err
    elif isinstance(value, list):
        for item in value:
            nested_err = _scan_forbidden_payload_content(item)
            if nested_err:
                return nested_err
    elif isinstance(value, str) and value.lstrip().startswith("data:image/"):
        return "No se permite almacenar imágenes codificadas (data:image/) dentro de design_payload."
    return None


def _stringify_dict_keys(raw_dict: Any) -> Any:
    if not isinstance(raw_dict, dict):
        return raw_dict
    return {str(k): v for k, v in raw_dict.items()}


class DesignSiteSchema(BaseModel):
    """Configuración de un emplazamiento en el diseño."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(default="Sitio", max_length=120)
    lat: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    lon: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    height_m: float = Field(default=20.0, ge=0.0, le=2000.0)


class DesignPtpNodeSchema(DesignSiteSchema):
    """Nodo identificado dentro de un grafo PTP o Multi-Hop."""

    id: str = Field(min_length=1, max_length=80)


class DesignPtpHopSchema(BaseModel):
    """Tramo dirigido entre dos nodos del grafo PTP / Multi-Hop."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=80)
    fromNodeId: str = Field(min_length=1, max_length=80)
    toNodeId: str = Field(min_length=1, max_length=80)
    fromHeightM: Optional[float] = Field(default=None, ge=0.0, le=2000.0)
    toHeightM: Optional[float] = Field(default=None, ge=0.0, le=2000.0)


class EquipmentIdentitySnapshotSchema(BaseModel):
    """Referencia resiliente por marca y modelo ante cambios de ID en catálogo."""

    model_config = ConfigDict(extra="forbid")

    fabricante: str = Field(min_length=1, max_length=120)
    modelo: str = Field(min_length=1, max_length=150)


class DesignEquipmentSnapshotsSchema(BaseModel):
    """Snapshots de identidad de equipos seleccionados en un enlace o salto."""

    model_config = ConfigDict(extra="forbid")

    radioA: Optional[EquipmentIdentitySnapshotSchema] = None
    radioB: Optional[EquipmentIdentitySnapshotSchema] = None
    antennaA: Optional[EquipmentIdentitySnapshotSchema] = None
    antennaB: Optional[EquipmentIdentitySnapshotSchema] = None


class DesignPmpCpeSchema(BaseModel):
    """Suscriptor CPE en una topología Punto-Multipunto (PMP)."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=80)
    name: str = Field(default="CPE", max_length=120)
    lat: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    lon: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    height_m: float = Field(default=15.0, ge=0.0, le=2000.0)
    radio_id: Optional[int] = None
    antenna_id: Optional[int] = None
    radioSnapshot: Optional[EquipmentIdentitySnapshotSchema] = None
    antennaSnapshot: Optional[EquipmentIdentitySnapshotSchema] = None


class DesignHopEquipmentSchema(BaseModel):
    """Configuración RF y de equipos aislada por salto."""

    model_config = ConfigDict(extra="forbid")

    radioAId: Optional[int] = None
    radioBId: Optional[int] = None
    antennaAId: Optional[int] = None
    antennaBId: Optional[int] = None
    symmetric: bool = True
    freqGhz: Optional[float] = Field(default=None, gt=0.0)
    factorK: Optional[float] = Field(default=None, gt=0.0)
    samples: Optional[int] = Field(default=None, ge=10, le=5000)
    smoothing: Optional[bool] = None
    txPowerDbm: Optional[float] = None
    channelMhz: Optional[int] = Field(default=None, gt=0)
    requiredCapacityMbps: Optional[float] = Field(default=None, gt=0.0)
    additionalLossesDb: Optional[float] = Field(default=None, ge=0.0)
    rxSensitivityDbm: Optional[float] = None
    minFadeMarginDb: Optional[float] = None
    selectedMcsMode: Optional[str] = Field(default=None, max_length=60)
    equipmentSnapshots: Optional[DesignEquipmentSnapshotsSchema] = None


class DesignManualObstacleSchema(BaseModel):
    """Obstáculo manual agregado al perfil del tramo."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=80)
    distancia_km: float = Field(ge=0.0)
    altura_m: float = Field(ge=0.0, le=5000.0)
    ancho_m: float = Field(ge=0.0, le=5000.0)
    nombre: str = Field(default="Obstáculo", max_length=120)
    activo: bool = True


class DesignExclusionZoneSchema(BaseModel):
    """Zona de exclusión de dosel o edificaciones a lo largo del tramo."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=80)
    inicio_km: float = Field(ge=0.0)
    fin_km: float = Field(ge=0.0)


class DesignHopObstaclesSchema(BaseModel):
    """Obstáculos manuales, zonas de exclusión y ajustes puntuales por salto."""

    model_config = ConfigDict(extra="forbid")

    obstacles: List[DesignManualObstacleSchema] = Field(default_factory=list, max_length=200)
    exclusionZones: List[DesignExclusionZoneSchema] = Field(default_factory=list, max_length=100)
    pointTreeOverrides: Dict[str, float] = Field(default_factory=dict)
    pointBuildingOverrides: Dict[str, float] = Field(default_factory=dict)

    @model_validator(mode="before")
    @classmethod
    def _normalize_override_keys(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        copied = dict(data)
        for key in ("pointTreeOverrides", "pointBuildingOverrides"):
            if key in copied and copied[key] is not None:
                copied[key] = _stringify_dict_keys(copied[key])
        return copied


class DesignPayloadSchema(BaseModel):
    """Contrato puro y ligero del diseño completo de un proyecto (compatible con `.ansp` v2.1)."""

    model_config = ConfigDict(extra="forbid")

    topologyMode: Literal["PTP", "PTP_MULTIHOP", "MULTIHOP", "PMP"] = "PTP_MULTIHOP"
    siteA: Optional[DesignSiteSchema] = None
    siteB: Optional[DesignSiteSchema] = None
    sites: List[DesignSiteSchema] = Field(default_factory=list, max_length=100)
    nodes: List[DesignPtpNodeSchema] = Field(default_factory=list, max_length=100)
    hops: List[DesignPtpHopSchema] = Field(default_factory=list, max_length=150)
    activeHopIndex: int = Field(default=0, ge=0)
    pmpAp: Optional[DesignSiteSchema] = None
    pmpCpes: List[DesignPmpCpeSchema] = Field(default_factory=list, max_length=250)
    activeCpeId: Optional[str] = Field(default=None, max_length=80)
    freqGhz: float = Field(default=5.8, gt=0.0)
    factorK: float = Field(default=1.333, gt=0.0)
    samples: int = Field(default=256, ge=10, le=5000)
    smoothing: bool = True
    selectedRadioAId: Optional[int] = None
    selectedRadioBId: Optional[int] = None
    selectedAntennaAId: Optional[int] = None
    selectedAntennaBId: Optional[int] = None
    equipmentSnapshots: Optional[DesignEquipmentSnapshotsSchema] = None
    symmetricEquipment: bool = True
    hopEquipmentByIndex: Dict[str, DesignHopEquipmentSchema] = Field(default_factory=dict)
    hopObstaclesByIndex: Dict[str, DesignHopObstaclesSchema] = Field(default_factory=dict)
    txPowerDbm: Optional[float] = 24.0
    channelMhz: Optional[int] = Field(default=80, gt=0)
    requiredCapacityMbps: float = Field(default=500.0, gt=0.0)
    additionalLossesDb: float = Field(default=2.0, ge=0.0)
    rxSensitivityDbm: Optional[float] = -86.0
    minFadeMarginDb: Optional[float] = 28.0
    selectedMcsMode: Optional[str] = Field(default=None, max_length=60)
    obstacles: List[DesignManualObstacleSchema] = Field(default_factory=list, max_length=200)
    exclusionZones: List[DesignExclusionZoneSchema] = Field(default_factory=list, max_length=100)
    pointTreeOverrides: Dict[str, float] = Field(default_factory=dict)
    pointBuildingOverrides: Dict[str, float] = Field(default_factory=dict)
    eeProject: Optional[str] = Field(default=None, max_length=120)

    @model_validator(mode="before")
    @classmethod
    def _validate_lightweight_contract(cls, raw: Any) -> Any:
        if not isinstance(raw, dict):
            raise ValueError("design_payload debe ser un objeto JSON válido.")

        forbidden_err = _scan_forbidden_payload_content(raw)
        if forbidden_err:
            raise ValueError(forbidden_err)

        serialized = json.dumps(raw, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        if len(serialized) > MAX_DESIGN_PAYLOAD_BYTES:
            raise ValueError(
                f"design_payload excede el tamaño máximo permitido ({MAX_DESIGN_PAYLOAD_BYTES // 1024} KB)."
            )

        normalized = dict(raw)
        for dict_key in (
            "hopEquipmentByIndex",
            "hopObstaclesByIndex",
            "pointTreeOverrides",
            "pointBuildingOverrides",
        ):
            if dict_key in normalized and normalized[dict_key] is not None:
                normalized[dict_key] = _stringify_dict_keys(normalized[dict_key])
        return normalized
