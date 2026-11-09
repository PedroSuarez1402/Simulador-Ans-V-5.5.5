export interface UhpVariantPreset {
  code: string;
  modelo: string;
  diametro_m: number;
  ganancia_low_dbi: number;
  ganancia_mid_dbi: number;
  ganancia_high_dbi: number;
  beamwidth_deg: number;
  relacion_frente_espalda_db: number;
  peso_kg: number;
  vswr: string;
}

export const ALGCOM_UHP6500_VARIANTS: UhpVariantPreset[] = [
  {
    code: '27-03',
    modelo: 'UHP-6500-27-03-DP',
    diametro_m: 0.3,
    ganancia_low_dbi: 25.0,
    ganancia_mid_dbi: 26.1,
    ganancia_high_dbi: 27.1,
    beamwidth_deg: 8.3,
    relacion_frente_espalda_db: 45.0,
    peso_kg: 3.2,
    vswr: '1.8:1 max / 1.6:1 typ',
  },
  {
    code: '31-06',
    modelo: 'UHP-6500-31-06-DP',
    diametro_m: 0.6,
    ganancia_low_dbi: 29.8,
    ganancia_mid_dbi: 31.0,
    ganancia_high_dbi: 31.5,
    beamwidth_deg: 4.2,
    relacion_frente_espalda_db: 52.0,
    peso_kg: 6.0,
    vswr: '1.6:1 max / 1.5:1 typ',
  },
  {
    code: '34-09',
    modelo: 'UHP-6500-34-09-DP',
    diametro_m: 0.9,
    ganancia_low_dbi: 32.6,
    ganancia_mid_dbi: 33.4,
    ganancia_high_dbi: 34.1,
    beamwidth_deg: 3.3,
    relacion_frente_espalda_db: 56.0,
    peso_kg: 15.5,
    vswr: '1.6:1 max / 1.5:1 typ',
  },
  {
    code: '36-12',
    modelo: 'UHP-6500-36-12-DP',
    diametro_m: 1.2,
    ganancia_low_dbi: 35.1,
    ganancia_mid_dbi: 36.0,
    ganancia_high_dbi: 36.5,
    beamwidth_deg: 2.3,
    relacion_frente_espalda_db: 60.0,
    peso_kg: 25.0,
    vswr: '1.6:1 max / 1.5:1 typ',
  },
  {
    code: '38-18',
    modelo: 'UHP-6500-38-18-DP',
    diametro_m: 1.8,
    ganancia_low_dbi: 38.1,
    ganancia_mid_dbi: 38.8,
    ganancia_high_dbi: 39.1,
    beamwidth_deg: 1.8,
    relacion_frente_espalda_db: 65.0,
    peso_kg: 70.2,
    vswr: '1.6:1 max / 1.5:1 typ',
  },
];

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

