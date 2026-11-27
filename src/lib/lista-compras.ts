export interface ItemListaManual {
  id: string;
  nombre: string;
  cantidad: string;
  hecho: boolean;
}

export interface EstadoLista {
  manuales: ItemListaManual[];
  marcados: Record<string, boolean>;
}

export type CambioLista =
  | { id: string; tipo: 'manual'; clave: string; valor: ItemListaManual | null }
  | { id: string; tipo: 'marcado'; clave: string; valor: boolean | null };

export function listaValida(datos: unknown): EstadoLista {
  const lista = datos && typeof datos === 'object' ? datos as Partial<EstadoLista> : {};
  return { manuales: Array.isArray(lista.manuales) ? lista.manuales : [], marcados: lista.marcados && typeof lista.marcados === 'object' ? lista.marcados : {} };
}

export function diferenciasLista(anterior: EstadoLista, siguiente: EstadoLista): CambioLista[] {
  const cambios: CambioLista[] = [];
  const antes = new Map(anterior.manuales.map((item) => [item.id, item]));
  const despues = new Map(siguiente.manuales.map((item) => [item.id, item]));
  for (const id of new Set([...antes.keys(), ...despues.keys()])) {
    if (JSON.stringify(antes.get(id)) !== JSON.stringify(despues.get(id))) {
      cambios.push({ id: crypto.randomUUID(), tipo: 'manual', clave: id, valor: despues.get(id) ?? null });
    }
  }
  for (const id of new Set([...Object.keys(anterior.marcados), ...Object.keys(siguiente.marcados)])) {
    if (anterior.marcados[id] !== siguiente.marcados[id]) {
      cambios.push({ id: crypto.randomUUID(), tipo: 'marcado', clave: id, valor: siguiente.marcados[id] ?? null });
    }
  }
  return cambios;
}

export function aplicarCambiosLista(estado: EstadoLista, cambios: CambioLista[]): EstadoLista {
  const manuales = new Map(estado.manuales.map((item) => [item.id, item]));
  const marcados = { ...estado.marcados };
  for (const cambio of cambios) {
    if (cambio.tipo === 'manual') {
      if (cambio.valor === null) manuales.delete(cambio.clave);
      else manuales.set(cambio.clave, cambio.valor);
    } else if (cambio.valor === null) delete marcados[cambio.clave];
    else marcados[cambio.clave] = cambio.valor;
  }
  return { manuales: Array.from(manuales.values()), marcados };
}
