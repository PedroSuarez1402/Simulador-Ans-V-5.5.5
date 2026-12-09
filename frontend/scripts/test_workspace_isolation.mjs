import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const ts = require('../node_modules/typescript/lib/typescript.js');

const adapterPath = resolve(__dirname, '../src/store/persistence/workspaceStorageAdapter.ts');
const tsSource = readFileSync(adapterPath, 'utf8');
const compiledJs = ts.transpileModule(tsSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;

const backingMap = new Map();
globalThis.localStorage = {
  getItem: (k) => (backingMap.has(k) ? backingMap.get(k) : null),
  setItem: (k, v) => backingMap.set(k, String(v)),
  removeItem: (k) => backingMap.delete(k),
};

// Semilla legada global que NO debe filtrarse a ninguna cuenta SSO
backingMap.set('anslinks_workspace_v2', JSON.stringify({ legacyLeak: true }));

const mod = { exports: {} };
new Function('exports', 'require', 'module', compiledJs)(mod.exports, require, mod);
const {
  resolveWorkspaceUserScope,
  buildScopedWorkspaceKey,
  setActiveWorkspaceUserScope,
  pauseWorkspaceWrites,
  workspaceStorageAdapter,
} = mod.exports;

// 1. Sin usuario autenticado: nunca lee legado ni escribe
assert.equal(workspaceStorageAdapter.getItem('anslinks_workspace_v2'), null);
workspaceStorageAdapter.setItem('anslinks_workspace_v2', JSON.stringify({ anon: true }));
assert.equal(backingMap.size, 1);

const scopeAprendiz = resolveWorkspaceUserScope({
  id: '41',
  email: 'Aprendiz.Innova@anscomunicaciones.com.co',
});
const scopeInnova1 = resolveWorkspaceUserScope({
  id: '496',
  email: 'innova1@anscomunicaciones.com.co',
});
assert.equal(scopeAprendiz, 'aprendiz.innova@anscomunicaciones.com.co');
assert.equal(scopeInnova1, 'innova1@anscomunicaciones.com.co');

// 2. Cuenta A (aprendiz.innova) inicia sesión con lienzo limpio y guarda su borrador
setActiveWorkspaceUserScope(scopeAprendiz);
assert.equal(workspaceStorageAdapter.getItem('anslinks_workspace_v2'), null);
const draftAprendiz = JSON.stringify({ siteA: { name: 'Sitio Aprendiz' }, freqGhz: 6.14 });
workspaceStorageAdapter.setItem('anslinks_workspace_v2', draftAprendiz);

// 3. Cambio de cuenta SSO hacia Cuenta B (innova1): pausar escrituras evita sobrescribir borradores
pauseWorkspaceWrites(true);
setActiveWorkspaceUserScope(null);
workspaceStorageAdapter.setItem('anslinks_workspace_v2', JSON.stringify({ blankReset: true }));
setActiveWorkspaceUserScope(scopeInnova1);
assert.equal(workspaceStorageAdapter.getItem('anslinks_workspace_v2'), null);
pauseWorkspaceWrites(false);

// Cuenta B guarda su propio borrador sin afectar a Cuenta A
const draftInnova1 = JSON.stringify({ siteA: { name: 'Sitio Innova1' }, freqGhz: 11.2 });
workspaceStorageAdapter.setItem('anslinks_workspace_v2', draftInnova1);

// 4. Logout limpia en memoria (setActiveWorkspaceUserScope(null)) sin borrar ningún borrador
setActiveWorkspaceUserScope(null);
workspaceStorageAdapter.removeItem('anslinks_workspace_v2');

// 5. Vuelve Cuenta A (aprendiz.innova): su borrador original permanece intacto y separado de Cuenta B
setActiveWorkspaceUserScope(scopeAprendiz);
assert.equal(workspaceStorageAdapter.getItem('anslinks_workspace_v2'), draftAprendiz);

setActiveWorkspaceUserScope(scopeInnova1);
assert.equal(workspaceStorageAdapter.getItem('anslinks_workspace_v2'), draftInnova1);

assert.equal(
  backingMap.get(buildScopedWorkspaceKey('anslinks_workspace_v2', scopeAprendiz)),
  draftAprendiz
);
assert.equal(
  backingMap.get(buildScopedWorkspaceKey('anslinks_workspace_v2', scopeInnova1)),
  draftInnova1
);

console.log('FRONTEND_WORKSPACE_ISOLATION_TESTS_PASSED');
