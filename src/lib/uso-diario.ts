import type { MovimientoAbono, Pedido, Venta } from './types';

export interface Temporizador {
  pasoId: string;
  terminaEn: number | null;
  segundosPausados: number;
}

export function segundosRestantes(timer: Temporizador, ahora: number): number {
  return timer.terminaEn === null ? timer.segundosPausados : Math.max(0, Math.ceil((timer.terminaEn - ahora) / 1000));
}

export function sumarAbono(total: number, abonado: number, monto: number): number {
  if (![total, abonado, monto].every(Number.isFinite) || monto <= 0 || monto > total - abonado) {
    throw new Error('Ingresa un abono mayor que cero y que no supere el saldo pendiente.');
  }
  return abonado + monto;
}

/** Conserva los movimientos previos y registra solo el cambio del total. */
export function actualizarHistorialAbonos(
  historial: MovimientoAbono[] | undefined, anterior: number, nuevo: number,
  fecha: string, id: string, tipo: MovimientoAbono['tipo']
): MovimientoAbono[] {
  const movimientos = Array.isArray(historial) ? historial : [];
  const diferencia = nuevo - anterior;
  return diferencia === 0 ? movimientos : [...movimientos, { id, fecha, monto: diferencia, tipo }];
}

export function saldoSinDetalle(total: number, historial: MovimientoAbono[] | undefined): number {
  return total - (Array.isArray(historial) ? historial : []).reduce((suma, movimiento) => suma + (Number(movimiento.monto) || 0), 0);
}

export function posiblesDuplicados(venta: Pick<Venta, 'fecha' | 'receta_id'>, pedidos: Pedido[]): Pedido[] {
  if (!venta.receta_id) return [];
  return pedidos.filter((p) => (p.fecha_entrega_real || p.fecha_entrega) === venta.fecha && p.receta_id === venta.receta_id);
}

export function corregirAbono(pedido: Pick<Pedido, 'precio_venta_total' | 'seña_pagada' | 'historial_abonos'>, id: string, monto: number, fecha: string, corregidoEn: string): { seña_pagada: number; historial_abonos: MovimientoAbono[] } {
  const historial = pedido.historial_abonos || [];
  const anterior = historial.find((m) => m.id === id && m.tipo === 'abono');
  if (!anterior || !fecha || !Number.isFinite(monto) || monto <= 0) throw new Error('Revisa el monto y la fecha del abono.');
  const total = (Number(pedido.seña_pagada) || 0) - anterior.monto + monto;
  if (total < 0 || total > Number(pedido.precio_venta_total)) throw new Error('El abono corregido no puede superar el total del pedido.');
  return { seña_pagada: total, historial_abonos: historial.map((m) => m.id === id ? { ...m, fecha, monto, correcciones: [...(m.correcciones || []), { fecha: m.fecha, monto: m.monto, corregidoEn }] } : m) };
}
