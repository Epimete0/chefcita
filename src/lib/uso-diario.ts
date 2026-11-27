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
