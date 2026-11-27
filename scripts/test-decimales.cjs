/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpile(fs.readFileSync(filename, 'utf8'), { module: ts.ModuleKind.CommonJS }), filename);
const { normalizarDecimal } = require('../src/lib/decimal.ts');
assert.equal(normalizarDecimal('1,5'), '1.5');
assert.equal(normalizarDecimal('1.5'), '1.5');
assert.equal(normalizarDecimal('0,'), '0.');
assert.equal(normalizarDecimal(',5'), '0.5');
assert.equal(normalizarDecimal('1,2,3'), '1.23');
assert.equal(normalizarDecimal(''), '');
assert.equal(normalizarDecimal('abc'), '');
console.log('Entrada de cantidades decimales: OK');
