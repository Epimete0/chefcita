/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpile(fs.readFileSync(filename, 'utf8'), { module: ts.ModuleKind.CommonJS }), filename);
const { reconciliarPendientes, confirmarPendiente } = require('../src/lib/pendientes.ts');
const pendientes = { 'insumos/a': { operacion: 'upsert', version: 'nueva' }, 'insumos/b': { operacion: 'delete', version: 'b' } };
assert.deepEqual(reconciliarPendientes([{ id: 'a', nombre: 'nube' }, { id: 'b' }, { id: 'c' }], [{ id: 'a', nombre: 'local' }], pendientes, 'insumos'), [{ id: 'a', nombre: 'local' }, { id: 'c' }]);
assert.equal(confirmarPendiente(pendientes, 'insumos/a', 'antigua')['insumos/a'].version, 'nueva');
assert.equal(confirmarPendiente(pendientes, 'insumos/a', 'nueva')['insumos/a'], undefined);
console.log('Reconciliación y confirmación de cambios: OK');
