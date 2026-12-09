export interface RadioFormData {
  fabricante: string;
  modelo: string;
  frec_min_ghz: number;
  frec_max_ghz: number;
  tx_power_dbm: number;
  ganancia_integrada_dbi: number;
  throughput_gbps: number;
  anchos_banda_str: string;
  mimo: string;
  modulacion: string;
  sens_20: number;
  sens_20_max: number;
  sens_40: number;
  sens_40_max: number;
  sens_80: number;
  sens_80_max: number;
  sens_160: number;
  sens_160_max: number;
  notas: string;
}

export const INITIAL_RADIO_FORM: RadioFormData = {
  fabricante: 'Cambium Networks',
  modelo: '',
  frec_min_ghz: 5.725,
  frec_max_ghz: 7.125,
  tx_power_dbm: 28.0,
  ganancia_integrada_dbi: 0.0,
  throughput_gbps: 2.0,
  anchos_banda_str: '20, 40, 80, 160',
  mimo: '2x2',
  modulacion: '4096-QAM',
  sens_20: -92.0,
  sens_20_max: -53.0,
  sens_40: -89.0,
  sens_40_max: -50.0,
  sens_80: -86.0,
  sens_80_max: -47.0,
  sens_160: -83.0,
  sens_160_max: -44.0,
  notas: '',
};

export interface AntennaFormData {
  fabricante: string;
  modelo: string;
  ganancia_dbi: number;
  ganancia_low_dbi: number;
  ganancia_mid_dbi: number;
  ganancia_high_dbi: number;
  beamwidth_deg: number;
  diametro_m: number;
  frec_min_ghz: number;
  frec_max_ghz: number;
  polarizacion: string;
  relacion_frente_espalda_db: number;
  aislamiento_puertos_db: number;
  vswr: string;
  tipo_conector: string;
  blindaje_radomo: string;
  peso_kg: number;
  viento_operacional_kmh: number;
  viento_supervivencia_kmh: number;
  notas: string;
}

export const INITIAL_ANTENNA_FORM: AntennaFormData = {
  fabricante: 'ALGcom',
  modelo: '',
  ganancia_dbi: 36.5,
  ganancia_low_dbi: 35.1,
  ganancia_mid_dbi: 36.0,
  ganancia_high_dbi: 36.5,
  beamwidth_deg: 2.3,
  diametro_m: 1.2,
  frec_min_ghz: 5.9,
  frec_max_ghz: 7.125,
  polarizacion: 'Doble Polarización (V/H o +/-45°)',
  relacion_frente_espalda_db: 60.0,
  aislamiento_puertos_db: 30.0,
  vswr: '1.6:1 max / 1.5:1 typ',
  tipo_conector: 'SMA Hembra Reverso',
  blindaje_radomo: 'Sí — Reflector Deep Dish',
  peso_kg: 25.0,
  viento_operacional_kmh: 110.0,
  viento_supervivencia_kmh: 200.0,
  notas: '',
};

