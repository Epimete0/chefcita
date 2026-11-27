/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpile(fs.readFileSync(filename, 'utf8'), { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }), filename);
const { listaValida, diferenciasLista, aplicarCambiosLista } = require('../src/lib/lista-compras.ts');
const vacia = listaValida(null);
const caja = { id: 'caja', nombre: 'Caja', cantidad: '', hecho: false };
const harina = { id: 'harina', nombre: 'Harina', cantidad: '', hecho: false };
const a = diferenciasLista(vacia, { manuales: [caja], marcados: {} });
const b = diferenciasLista(vacia, { manuales: [harina], marcados: {} });
const unidos = aplicarCambiosLista(aplicarCambiosLista(vacia, a), b);
assert.deepEqual(unidos.manuales.map((item) => item.id), ['caja', 'harina'], 'Dos altas independientes se conservan');
const borrarCaja = diferenciasLista({ manuales: [caja], marcados: {} }, vacia);
assert.deepEqual(aplicarCambiosLista(unidos, borrarCaja).manuales, [harina], 'Borrar no elimina artículos agregados desde otro dispositivo');
const marcaA = diferenciasLista(vacia, { manuales: [], marcados: { caja: true } });
const marcaB = diferenciasLista(vacia, { manuales: [], marcados: { harina: true } });
assert.deepEqual(aplicarCambiosLista(aplicarCambiosLista(vacia, marcaA), marcaB).marcados, { caja: true, harina: true });
console.log('Cambios independientes de la lista: OK');
