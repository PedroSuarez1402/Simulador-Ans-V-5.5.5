"""Modelo de Datos para Antenas de Telecomunicaciones con SQLModel."""

from datetime import datetime, timezone
from typing import Optional
from sqlmodel import Field, SQLModel


def get_utc_now() -> datetime:
    """Retorna la fecha y hora actual en UTC con información de zona horaria."""
    return datetime.now(timezone.utc)


class AntennaBase(SQLModel):
    """Campos base y comunes para el modelo Antenna."""

    fabricante: str = Field(
        index=True,
        max_length=100,
        description="Fabricante o marca de la antena (ej. ALGcom, Mimosa, CommScope)",
    )
    modelo: str = Field(
        index=True,
        unique=True,
        max_length=100,
        description="Modelo específico de la antena (ej. UHP-5800-30-06-DP, N5-X25)",
    )
    ganancia_dbi: float = Field(
        index=True,
        description="Ganancia nominal directiva máxima en dBi",
    )
    ganancia_low_dbi: Optional[float] = Field(
        default=None,
        description="Ganancia en sub-banda baja (dBi)",
    )
    ganancia_mid_dbi: Optional[float] = Field(
        default=None,
        description="Ganancia en sub-banda media (dBi)",
    )
    ganancia_high_dbi: Optional[float] = Field(
        default=None,
        description="Ganancia en sub-banda alta (dBi)",
    )
    beamwidth_deg: Optional[float] = Field(
        default=None,
        description="Ancho de haz a -3 dB en grados (apertura angular)",
    )
    diametro_m: Optional[float] = Field(
        default=None,
        description="Diámetro del plato reflector en metros",
    )
    frec_min_ghz: Optional[float] = Field(
        default=None,
        description="Frecuencia mínima de diseño en GHz",
    )
    frec_max_ghz: Optional[float] = Field(
        default=None,
        description="Frecuencia máxima de diseño en GHz",
    )
    polarizacion: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Tipo de polarización (ej. Doble V/H, Dual Slant +/-45°)",
    )
    relacion_frente_espalda_db: Optional[float] = Field(
        default=None,
        description="Relación Frente/Espalda (Front-to-Back ratio) en dB",
    )
    aislamiento_puertos_db: Optional[float] = Field(
        default=None,
        description="Aislamiento entre puertos de polarización en dB",
    )
    vswr: Optional[str] = Field(
        default=None,
        max_length=50,
        description="Relación de onda estacionaria de tensión VSWR (ej. 1.5:1)",
    )
    tipo_conector: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Tipo de conector RF (ej. N-Hembra, SMA Reverso, Guía de onda)",
    )
    blindaje_radomo: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Blindaje lateral o radomo protector instalado",
    )
    peso_kg: Optional[float] = Field(
        default=None,
        description="Peso neto del equipo en kilogramos",
    )
    viento_operacional_kmh: Optional[float] = Field(
        default=None,
        description="Velocidad máxima de viento operacional en km/h",
    )
    viento_supervivencia_kmh: Optional[float] = Field(
        default=None,
        description="Velocidad máxima de supervivencia estructural al viento en km/h",
    )
    archivo_origen: Optional[str] = Field(
        default=None,
        max_length=255,
        description="Nombre del archivo datasheet PDF de procedencia",
    )
    notas: Optional[str] = Field(
        default=None,
        description="Notas técnicas, accesorios o características adicionales",
    )


class Antenna(AntennaBase, table=True):
    """Entidad de base de datos para la tabla 'antennas'."""

    __tablename__ = "antennas"

    id: Optional[int] = Field(default=None, primary_key=True)
    created_at: datetime = Field(default_factory=get_utc_now)
    updated_at: datetime = Field(default_factory=get_utc_now)
