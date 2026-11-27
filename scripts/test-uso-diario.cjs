/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpile(fs.readFileSync(filename, 'utf8'), { module: ts.ModuleKind.CommonJS }), filename);
const { segundosRestantes, sumarAbono } = require('../src/lib/uso-diario.ts');
assert.equal(segundosRestantes({ pasoId: 'paso', terminaEn: 61000, segundosPausados: 0 }, 11000), 50);
assert.equal(segundosRestantes({ pasoId: 'paso', terminaEn: 61000, segundosPausados: 0 }, 80000), 0);
assert.equal(segundosRestantes({ pasoId: 'paso', terminaEn: null, segundosPausados: 40 }, 80000), 40);
assert.equal(sumarAbono(10000, 3000, 2000), 5000);
assert.throws(() => sumarAbono(10000, 3000, 8000));
assert.throws(() => sumarAbono(10000, 3000, 0));
console.log('Temporizador y abonos: OK');
