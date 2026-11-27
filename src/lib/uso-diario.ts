import type { MovimientoAbono } from './types';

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
