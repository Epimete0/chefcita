/** Acepta coma o punto decimal y conserva el separador mientras se escribe. */
export function normalizarDecimal(texto: string): string {
  const limpio = texto.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const punto = limpio.indexOf('.');
  if (punto < 0) return limpio;
  const entero = limpio.slice(0, punto) || '0';
  return `${entero}.${limpio.slice(punto + 1).replace(/\./g, '')}`;
}
