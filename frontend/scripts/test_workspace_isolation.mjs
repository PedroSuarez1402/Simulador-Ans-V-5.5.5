import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const ts = require('../node_modules/typescript/lib/typescript.js');

const tsModuleCache = new Map();

function loadTsModule(relPath, mocks = {}) {
  const fullPath = resolve(__dirname, relPath);
  if (tsModuleCache.has(fullPath) && Object.keys(mocks).length === 0) {
    return tsModuleCache.get(fullPath);
  }
  const tsSource = readFileSync(fullPath, 'utf8');
  const compiledJs = ts.transpileModule(tsSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;

  const mod = { exports: {} };
  const customRequire = (id) => {
    for (const [suffix, exported] of Object.entries(mocks)) {
      if (id.endsWith(suffix)) return exported;
    }
    if (id.startsWith('.')) {
      const candidateTs = resolve(dirname(fullPath), `${id}.ts`);
      if (existsSync(candidateTs)) {
        return loadTsModule(relative(__dirname, candidateTs), mocks);
      }
    }
    return require(id);
  };
  new Function('exports', 'require', 'module', compiledJs)(mod.exports, customRequire, mod);
  if (Object.keys(mocks).length === 0) {
    tsModuleCache.set(fullPath, mod.exports);
  }
  return mod.exports;
}

const backingMap = new Map();
globalThis.localStorage = {
  getItem: (k) => (backingMap.has(k) ? backingMap.get(k) : null),
  setItem: (k, v) => backingMap.set(k, String(v)),
  removeItem: (k) => backingMap.delete(k),
};

// Semilla legada global que NO debe filtrarse a ninguna cuenta SSO
backingMap.set('anslinks_workspace_v2', JSON.stringify({ legacyLeak: true }));

const {
  resolveWorkspaceUserScope,
  resolveLegacyEmailScope,
  buildScopedWorkspaceKey,
  setActiveWorkspaceUserScope,
  pauseWorkspaceWrites,
  workspaceStorageAdapter,
} = loadTsModule('../src/store/persistence/workspaceStorageAdapter.ts');

// 1. Sin usuario autenticado: nunca lee legado ni escribe
assert.equal(workspaceStorageAdapter.getItem('anslinks_workspace_v2'), null);
workspaceStorageAdapter.setItem('anslinks_workspace_v2', JSON.stringify({ anon: true }));
assert.equal(backingMap.size, 1);

const userAprendiz = {
  id: 'core-aprendiz-41',
  email: 'Aprendiz.Innova@anscomunicaciones.com.co',
};
const userInnova1 = {
  id: 'core-innova1-496',
  email: 'innova1@anscomunicaciones.com.co',
};

const scopeAprendiz = resolveWorkspaceUserScope(userAprendiz);
const scopeInnova1 = resolveWorkspaceUserScope(userInnova1);
assert.equal(scopeAprendiz, 'id:core-aprendiz-41');
assert.equal(scopeInnova1, 'id:core-innova1-496');
assert.equal(
  resolveLegacyEmailScope(userAprendiz),
  'aprendiz.innova@anscomunicaciones.com.co'
);

// 2. Retrocompatibilidad: lee borrador previo guardado por correo y migra hacia id:<core_user_id>
const legacyEmailDraft = JSON.stringify({ siteA: { name: 'Borrador Previo Correo' }, freqGhz: 5.8 });
backingMap.set(
  buildScopedWorkspaceKey('anslinks_workspace_v2', 'aprendiz.innova@anscomunicaciones.com.co'),
  legacyEmailDraft
);
setActiveWorkspaceUserScope(scopeAprendiz, resolveLegacyEmailScope(userAprendiz));
assert.equal(workspaceStorageAdapter.getItem('anslinks_workspace_v2'), legacyEmailDraft);

const draftAprendiz = JSON.stringify({ siteA: { name: 'Sitio Aprendiz' }, freqGhz: 6.14 });
workspaceStorageAdapter.setItem('anslinks_workspace_v2', draftAprendiz);
assert.equal(
  backingMap.get(buildScopedWorkspaceKey('anslinks_workspace_v2', scopeAprendiz)),
  draftAprendiz
);

// 3. Cambio de cuenta SSO hacia Cuenta B (innova1): pausar escrituras evita sobrescribir borradores
pauseWorkspaceWrites(true);
setActiveWorkspaceUserScope(null);
workspaceStorageAdapter.setItem('anslinks_workspace_v2', JSON.stringify({ blankReset: true }));
setActiveWorkspaceUserScope(scopeInnova1, resolveLegacyEmailScope(userInnova1));
assert.equal(workspaceStorageAdapter.getItem('anslinks_workspace_v2'), null);
pauseWorkspaceWrites(false);

const draftInnova1 = JSON.stringify({ siteA: { name: 'Sitio Innova1' }, freqGhz: 11.2 });
workspaceStorageAdapter.setItem('anslinks_workspace_v2', draftInnova1);

// 4. Logout limpia en memoria sin borrar ningún borrador
setActiveWorkspaceUserScope(null);
workspaceStorageAdapter.removeItem('anslinks_workspace_v2');

// 5. Resiliencia ante cambio de correo conservando el mismo `id` inmutable
const renamedAprendiz = {
  id: 'core-aprendiz-41',
  email: 'nuevo.correo@otro-dominio.com.co',
};
setActiveWorkspaceUserScope(
  resolveWorkspaceUserScope(renamedAprendiz),
  resolveLegacyEmailScope(renamedAprendiz)
);
assert.equal(workspaceStorageAdapter.getItem('anslinks_workspace_v2'), draftAprendiz);

setActiveWorkspaceUserScope(scopeInnova1);
assert.equal(workspaceStorageAdapter.getItem('anslinks_workspace_v2'), draftInnova1);

// 6. Traductor único de diseño: ligereza, snapshots, huella e hidratación
const ptpGraphHelpers = loadTsModule('../src/store/helpers/ptpGraphHelpers.ts');
const {
  FORBIDDEN_DERIVED_DESIGN_KEYS,
  extractPureDesignPayload,
  computeDesignFingerprint,
  hydrateDesignPayloadToStatePatch,
} = loadTsModule('../src/features/project/utils/designSerializer.ts', {
  ptpGraphHelpers,
});

const sampleCatalog = {
  radios: [
    { id: 10, fabricante: 'Mimosa', modelo: 'B6x', tx_power_dbm: 27 },
    { id: 20, fabricante: 'Cambium', modelo: 'ePMP 4500C', tx_power_dbm: 26 },
  ],
  antennas: [
    { id: 30, fabricante: 'Ubiquiti', modelo: 'RD-5G30', ganancia_dbi: 30 },
  ],
};

const multihopState = {
  topologyMode: 'PTP_MULTIHOP',
  siteA: { name: 'Bogotá', lat: 4.65, lon: -74.08, height_m: 30, extraField: 'drop' },
  siteB: { name: 'Cerro', lat: 4.72, lon: -74.01, height_m: 25 },
  sites: [
    { name: 'Bogotá', lat: 4.65, lon: -74.08, height_m: 30 },
    { name: 'Cerro', lat: 4.72, lon: -74.01, height_m: 25 },
    { name: 'Tunja', lat: 4.82, lon: -73.92, height_m: 35 },
  ],
  nodes: [
    { id: 'n1', name: 'Bogotá', lat: 4.65, lon: -74.08, height_m: 30 },
    { id: 'n2', name: 'Cerro', lat: 4.72, lon: -74.01, height_m: 25 },
    { id: 'n3', name: 'Tunja', lat: 4.82, lon: -73.92, height_m: 35 },
  ],
  hops: [
    { id: 'h1', fromNodeId: 'n1', toNodeId: 'n2', fromHeightM: 30, toHeightM: 25 },
    { id: 'h2', fromNodeId: 'n2', toNodeId: 'n3', fromHeightM: 25, toHeightM: 35 },
  ],
  activeHopIndex: 0,
  pmpAp: { name: 'AP', lat: 6.24, lon: -75.57, height_m: 40 },
  pmpCpes: [
    { id: 'cpe-1', name: 'Cliente 1', lat: 6.28, lon: -75.55, height_m: 12, radio_id: 20, antenna_id: 30 },
  ],
  activeCpeId: 'cpe-1',
  freqGhz: 6.2,
  factorK: 1.333,
  samples: 256,
  smoothing: true,
  selectedRadioAId: 10,
  selectedRadioBId: 10,
  selectedAntennaAId: 30,
  selectedAntennaBId: 30,
  symmetricEquipment: true,
  hopEquipmentByIndex: {},
  hopObstaclesByIndex: {},
  txPowerDbm: 27,
  channelMhz: 80,
  requiredCapacityMbps: 800,
  additionalLossesDb: 2.5,
  rxSensitivityDbm: -86,
  minFadeMarginDb: 28,
  selectedMcsMode: null,
  obstacles: [
    { id: 'obs-1', distancia_km: 3.1, altura_m: 18, ancho_m: 20, nombre: 'Torre', activo: true },
  ],
  exclusionZones: [{ id: 'ez-1', inicio_km: 1.0, fin_km: 1.5 }],
  pointTreeOverrides: { 12: 6.0 },
  pointBuildingOverrides: { 22: 10.0 },
  eeProject: 'data:image/png;base64,SHOULD_NOT_PASS',
  profile: { distancia_total_km: 12.3, puntos: [{ lat: 4.65, lon: -74.08 }] },
  budget: { fspl_db: 132.4 },
  chainProfile: { total_hops: 2 },
  chainBudget: { total_hops: 2 },
  pmpResults: { total_cpes: 1 },
  hopProfilesByIndex: { 0: { puntos: [] } },
  hopBudgetsByIndex: { 0: { fspl_db: 132.4 } },
  ...sampleCatalog,
};

const purePayload = extractPureDesignPayload(multihopState);
const serializedPure = JSON.stringify(purePayload);
for (const forbidden of FORBIDDEN_DERIVED_DESIGN_KEYS) {
  assert.equal(
    Object.prototype.hasOwnProperty.call(purePayload, forbidden),
    false,
    `No debe incluir clave prohibida ${forbidden}`
  );
}
assert.equal(serializedPure.includes('data:image/'), false);
assert.equal(serializedPure.includes('extraField'), false);
assert.equal(purePayload.equipmentSnapshots.radioA.modelo, 'B6x');
assert.equal(purePayload.pmpCpes[0].radioSnapshot.fabricante, 'Cambium');
assert.equal(purePayload.hopObstaclesByIndex['0'].obstacles[0].nombre, 'Torre');

const fp1 = computeDesignFingerprint(purePayload);
const fpSameWithDerived = computeDesignFingerprint(
  extractPureDesignPayload({
    ...multihopState,
    profile: { distancia_total_km: 999, puntos: [1, 2, 3] },
    budget: { fspl_db: 999 },
  })
);
assert.equal(fp1, fpSameWithDerived);

const fpEdited = computeDesignFingerprint(
  extractPureDesignPayload({
    ...multihopState,
    freqGhz: 5.8,
  })
);
assert.notEqual(fp1, fpEdited);

// Hidratación por snapshot cuando los IDs de catálogo cambian
const hydrated = hydrateDesignPayloadToStatePatch(
  {
    ...purePayload,
    selectedRadioAId: 9999,
    equipmentSnapshots: {
      radioA: { fabricante: 'Mimosa', modelo: 'B6x' },
      antennaA: { fabricante: 'Ubiquiti', modelo: 'RD-5G30' },
    },
    hopEquipmentByIndex: {
      0: {
        radioAId: 9999,
        symmetric: true,
        equipmentSnapshots: { radioA: { fabricante: 'Mimosa', modelo: 'B6x' } },
      },
    },
  },
  {
    ...sampleCatalog,
    fallbackRadioId: null,
    fallbackAntennaId: null,
  },
  { clearDerived: true }
);
assert.equal(hydrated.selectedRadioAId, 10);
assert.equal(hydrated.profile, null);
assert.equal(hydrated.budget, null);
assert.equal(hydrated.nodes.length, 3);
assert.equal(hydrated.hops.length, 2);

console.log('FRONTEND_WORKSPACE_ISOLATION_AND_SERIALIZER_TESTS_PASSED');
