/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  module._compile(ts.transpile(source, { module: ts.ModuleKind.CommonJS }), filename);
};
const { calcularCostosReceta, calcularListaCompras, totalPorCobrar } = require('../src/lib/costing.ts');

const harina = { id: 'harina', nombre: 'Harina', unidad: 'g', cantidad_paquete: 1000, precio_compra: 2000, stock_actual: 100 };
const item = { id: 'i', receta_id: 'base', insumo_id: 'harina', seccion: 'masa', cantidad: 500, unidad: 'g', nota: '', orden: 1 };
const base = { id: 'base', rendimiento_cantidad: 2, unidades_por_pack: 1, porcentaje_gastos_extras: 0, costo_mano_obra_lote: 0, items: [item] };
const torta = { ...base, id: 'torta', rendimiento_cantidad: 1, items: [{ ...item, receta_id: 'torta', insumo_id: '', receta_id_componente: 'base', cantidad: 1, unidad: 'u' }] };
const recetas = new Map([[base.id, base], [torta.id, torta]]);
const insumos = new Map([[harina.id, harina]]);
const resultado = calcularCostosReceta(torta, insumos, 1, recetas);
assert.equal(resultado.costoTotalLote, 500, 'Una unidad de base cuesta la mitad de su tanda');
assert.equal(resultado.costoIncompleto, false);
const lista = calcularListaCompras([{ estado: 'pendiente', receta_id: 'torta', cantidad_lotes: 2 }], [base, torta], insumos);
assert.equal(lista[0].necesario, 500, 'La lista expande la receta base y escala la cantidad');
assert.equal(lista[0].faltante, 400);
const ciclo = { ...base, items: [{ ...item, insumo_id: '', receta_id_componente: 'torta', cantidad: 1, unidad: 'u' }] };
assert.equal(calcularCostosReceta(torta, insumos, 1, new Map([['base', ciclo], ['torta', torta]])).costoIncompleto, true, 'Un ciclo no debe producir una ganancia ficticia');
const incompleta = { ...base, items: [item, { ...item, id: 'sin-cantidad', cantidad: 0 }] };
assert.equal(calcularCostosReceta(incompleta, insumos).costoIncompleto, true, 'Una cantidad pendiente impide dar el costo por completo');
assert.equal(calcularCostosReceta(incompleta, insumos).precioSugeridoUnidad, 0);
assert.equal(totalPorCobrar([{ estado: 'entregado', precio_venta_total: 10000, seña_pagada: 3000 }, { estado: 'pendiente', precio_venta_total: 2000, seña_pagada: 0 }]), 9000, 'Los pedidos entregados aún pueden tener saldo');
assert.equal(totalPorCobrar([{ estado: 'entregado', precio_venta_total: 5000 }]), 5000, 'Un pedido antiguo sin abono registrado sigue pendiente de cobro');
console.log('Costos de preparaciones base: OK');
const pedidoReservado = { estado: 'en_preparacion', receta_id: 'torta', cantidad_lotes: 2, stock_descontado: true };
assert.equal(calcularListaCompras([pedidoReservado], [base, torta], insumos).length, 0, 'Un pedido con ingredientes ya descontados no vuelve a reservarlos');
const { posiblesDuplicados } = require('../src/lib/uso-diario.ts');
assert.equal(posiblesDuplicados({ fecha: '2026-11-27', receta_id: 'torta' }, [{ estado: 'entregado', fecha_entrega: '2026-11-27', receta_id: 'torta', cliente_nombre: 'Cliente ficticia' }]).length, 1);
assert.equal(posiblesDuplicados({ fecha: '2026-11-27', receta_id: 'otro' }, [{ estado: 'entregado', fecha_entrega: '2026-11-27', receta_id: 'torta' }]).length, 0);
assert.equal(posiblesDuplicados({ fecha: '2026-11-27', receta_id: 'torta' }, [{ estado: 'pendiente', fecha_entrega: '2026-11-27', receta_id: 'torta' }]).length, 1, 'También avisa si la venta se registra antes de entregar');
