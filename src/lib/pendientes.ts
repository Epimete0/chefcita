export type OperacionPendiente = { operacion: 'upsert' | 'delete'; version: string };
export type Pendientes = Record<string, OperacionPendiente>;

/** La copia local gana solo para documentos con cambios aún pendientes. */
export function reconciliarPendientes<T extends { id: string }>(
  nube: T[], local: T[], pendientes: Pendientes, coleccion: string
): T[] {
  const resultado = new Map(nube.map((item) => [item.id, item]));
  const copia = new Map(local.map((item) => [item.id, item]));
  for (const [clave, cambio] of Object.entries(pendientes)) {
    const prefijo = `${coleccion}/`;
    if (!clave.startsWith(prefijo)) continue;
    const id = clave.slice(prefijo.length);
    if (cambio.operacion === 'delete') resultado.delete(id);
    else if (copia.has(id)) resultado.set(id, copia.get(id)!);
  }
  return Array.from(resultado.values());
}

export function confirmarPendiente(pendientes: Pendientes, clave: string, version: string): Pendientes {
  if (pendientes[clave]?.version !== version) return pendientes;
  const copia = { ...pendientes };
  delete copia[clave];
  return copia;
}
