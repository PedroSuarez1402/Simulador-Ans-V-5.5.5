import { PmpCpeNode } from '../../../types';

export const DEFAULT_PROJECT_SCHEMA_VERSION = '2.1';

/** Claves derivadas o pesadas prohibidas en MySQL (`DesignPayloadSchema`). */
export const FORBIDDEN_DERIVED_DESIGN_KEYS = [
  'profile',
  'budget',
  'chainProfile',
  'chainBudget',
  'pmpResults',
  'hopProfilesByIndex',
  'hopBudgetsByIndex',
  'puntos',
  'elevation_profile',
  'rendered_images',
  'images',
  'map_image',
  'chart_image',
] as const;

export const DEFAULT_RF_PARAMS = {
  freqGhz: 5.8,
  factorK: 1.333,
  samples: 256,
  smoothing: true,
  txPowerDbm: 24.0,
  channelMhz: 80,
  requiredCapacityMbps: 500.0,
  additionalLossesDb: 2.0,
  rxSensitivityDbm: -86.0,
  minFadeMarginDb: 28.0,
} as const;

export const DEFAULT_SITE_HEIGHTS = {
  siteA: 24.0,
  siteB: 30.0,
  site: 25.0,
  pmpAp: 30.0,
  pmpCpe: 15.0,
} as const;

export const createDefaultPmpCpes = (): PmpCpeNode[] => [
  { id: 'cpe_init_b', name: 'Nodo B', lat: null, lon: null, height_m: 15.0, radio_id: null, antenna_id: null },
  { id: 'cpe_init_c', name: 'Nodo C', lat: null, lon: null, height_m: 15.0, radio_id: null, antenna_id: null },
];
