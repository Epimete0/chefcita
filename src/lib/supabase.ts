import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  collection,
  getDocs,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  runTransaction,
} from 'firebase/firestore';
import { firestoreDb, initFirebaseAnalytics } from './firebase';
import {
  Insumo,
  Receta,
  RecetaItem,
  RecetaPaso,
  Pedido,
  Venta,
  Compra,
  CompraItem,
  UnidadMedida,
} from './types';
import { convertirAUnidadBase, hoyISO } from './costing';
import { confirmarPendiente, reconciliarPendientes, Pendientes } from './pendientes';
import { aplicarCambiosLista, diferenciasLista, listaValida, CambioLista, EstadoLista } from './lista-compras';

// Firestore es la fuente de datos de la aplicación. No alternar de base por
// variables locales heredadas: ambas bases tienen modelos diferentes.
const supabaseUrl = '';
const supabaseAnonKey = '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

const LS_KEY_INSUMOS = 'chefcita_real_insumos_v3';
const LS_KEY_RECETAS = 'chefcita_real_recetas_v3';
const LS_KEY_PEDIDOS = 'chefcita_real_pedidos_v3';
const LS_KEY_VENTAS = 'chefcita_real_ventas_v3';
const LS_KEY_VENTAS_PEND = 'chefcita_ventas_pend_v1';
const LS_KEY_COMPRAS = 'chefcita_real_compras_v1';
const LS_KEY_COMPRAS_PEND = 'chefcita_compras_pend_v1';
const LS_PENDIENTES = 'chefcita_pendientes_datos_v1';
const LS_LISTA = 'chefcita_lista_compras_v1';
const LS_CAMBIOS_LISTA = 'chefcita_lista_cambios_v1';
const LS_SINC_INICIAL = 'chefcita_sincronizacion_inicial_v1';
type ColeccionPendiente = 'insumos' | 'recetas' | 'pedidos' | 'ventas' | 'compras';
const enCurso = new Set<string>();
let generacionLocal = 0;
let listaEnCurso = false;

function leerCambiosLista(): CambioLista[] {
  try {
    const datos = JSON.parse(localStorage.getItem(LS_CAMBIOS_LISTA) || '[]');
    return Array.isArray(datos) ? datos : [];
  } catch { return []; }
}
function leerListaLocal() {
  try { return listaValida(JSON.parse(localStorage.getItem(LS_LISTA) || '{}')); }
  catch { return listaValida(null); }
}
function publicarLista(datos: unknown) {
  const nueva = JSON.stringify(aplicarCambiosLista(listaValida(datos), leerCambiosLista()));
  if (localStorage.getItem(LS_LISTA) === nueva) return;
  localStorage.setItem(LS_LISTA, nueva);
  window.dispatchEvent(new Event('chefcita-lista-actualizada'));
}
function encolarCambiosLista(cambios: CambioLista[]) {
  if (!cambios.length) return;
  localStorage.setItem(LS_CAMBIOS_LISTA, JSON.stringify([...leerCambiosLista(), ...cambios]));
  generacionLocal++;
}
function sincronizarLista() {
  if (listaEnCurso) return;
  const cambios = leerCambiosLista();
  if (!cambios.length) return;
  listaEnCurso = true;
  const referencia = doc(firestoreDb, 'pedidos', 'lista-compras');
  runTransaction(firestoreDb, async (transaccion) => {
    const instantanea = await transaccion.get(referencia);
    const actual = listaValida(instantanea.exists() ? instantanea.data().estado_lista : null);
    transaccion.set(referencia, {
      registro_tipo: 'lista', cliente_nombre: 'Lista de compras',
      estado_lista: aplicarCambiosLista(actual, cambios),
    }, { merge: true });
  }).then(() => {
    const confirmados = new Set(cambios.map((cambio) => cambio.id));
    localStorage.setItem(LS_CAMBIOS_LISTA, JSON.stringify(leerCambiosLista().filter((cambio) => !confirmados.has(cambio.id))));
  }).catch(() => {}).finally(() => {
    listaEnCurso = false;
    // Solo lanzar otra operación si llegaron cambios nuevos durante esta.
    const anteriores = new Set(cambios.map((cambio) => cambio.id));
    if (leerCambiosLista().some((cambio) => !anteriores.has(cambio.id))) sincronizarLista();
  });
}
function migrarListaPendienteAnterior() {
  const pendientes = leerPendientesDatos();
  if (!pendientes['pedidos/lista-compras']) return;
  encolarCambiosLista(diferenciasLista(listaValida(null), leerListaLocal()));
  delete pendientes['pedidos/lista-compras'];
  escribirPendientesDatos(pendientes);
}

function leerPendientesDatos(): Pendientes {
  try { return JSON.parse(localStorage.getItem(LS_PENDIENTES) || '{}') as Pendientes; }
  catch { return {}; }
}
function escribirPendientesDatos(pendientes: Pendientes) {
  localStorage.setItem(LS_PENDIENTES, JSON.stringify(pendientes));
}
function marcarPendiente(coleccion: ColeccionPendiente, id: string, operacion: 'upsert' | 'delete') {
  generacionLocal++;
  const clave = `${coleccion}/${id}`;
  const pendientes = leerPendientesDatos();
  pendientes[clave] = { operacion, version: crypto.randomUUID() };
  escribirPendientesDatos(pendientes);
  sincronizarPendiente(clave);
}
function sincronizarPendiente(clave: string) {
  if (enCurso.has(clave)) return;
  const cambio = leerPendientesDatos()[clave];
  if (!cambio) return;
  if (clave === 'pedidos/lista-compras') return;
  const [coleccion, id] = clave.split('/') as [ColeccionPendiente, string];
  const cache = leerCacheLocal();
  const registro = id === 'lista-compras' && coleccion === 'pedidos'
    ? { registro_tipo: 'lista', cliente_nombre: 'Lista de compras', estado_lista: JSON.parse(localStorage.getItem(LS_LISTA) || '{}') }
    : coleccion === 'insumos' ? cache.insumos.find((x) => x.id === id)
    : coleccion === 'recetas' ? cache.recetas.find((x) => x.id === id)
    : coleccion === 'ventas' ? cache.ventas.find((x) => x.id === id)
    : coleccion === 'compras' ? cache.compras.find((x) => x.id === id)
    : cache.pedidos.find((x) => x.id === id);
  if (cambio.operacion === 'upsert' && !registro) return;
  const payload = coleccion === 'ventas' && registro ? ventaADoc(registro as Venta)
    : coleccion === 'compras' && registro ? compraADoc(registro as Compra)
    : coleccion === 'pedidos' && id !== 'lista-compras' && registro
      ? { ...registro, registro_tipo: 'pedido' } : registro;
  const coleccionNube = coleccion === 'ventas' || coleccion === 'compras' ? 'pedidos' : coleccion;
  enCurso.add(clave);
  const operacion = cambio.operacion === 'delete'
    ? deleteDoc(doc(firestoreDb, coleccionNube, id))
    : setDoc(doc(firestoreDb, coleccionNube, id), JSON.parse(JSON.stringify(payload)), { merge: true });
  operacion.then(() => {
    escribirPendientesDatos(confirmarPendiente(leerPendientesDatos(), clave, cambio.version));
  }).catch(() => {}).finally(() => {
    enCurso.delete(clave);
    const actual = leerPendientesDatos()[clave];
    if (actual && actual.version !== cambio.version) sincronizarPendiente(clave);
  });
}
export function reintentarCambiosPendientes() {
  if (typeof window === 'undefined') return;
  migrarListaPendienteAnterior();
  publicarLista(leerListaLocal());
  sincronizarLista();
  for (const [id, operacion] of Object.entries(leerPendientesVentas())) marcarPendiente('ventas', id, operacion);
  for (const [id, operacion] of Object.entries(leerPendientesCompras())) marcarPendiente('compras', id, operacion);
  guardarPendientesVentas({});
  guardarPendientesCompras({});
  for (const clave of Object.keys(leerPendientesDatos())) sincronizarPendiente(clave);
}
export function hayCambiosPendientes(): boolean {
  if (typeof window === 'undefined') return false;
  return leerCambiosLista().length > 0 || Object.keys(leerPendientesDatos()).length > 0 || Object.keys(leerPendientesVentas()).length > 0 || Object.keys(leerPendientesCompras()).length > 0;
}
export function guardarListaComprasLocal(estado: unknown) {
  const siguiente = listaValida(estado);
  encolarCambiosLista(diferenciasLista(leerListaLocal(), siguiente));
  localStorage.setItem(LS_LISTA, JSON.stringify(siguiente));
  sincronizarLista();
}
export function actualizarListaComprasLocal(fn: (estado: EstadoLista) => EstadoLista): EstadoLista {
  const siguiente = fn(leerListaLocal());
  guardarListaComprasLocal(siguiente);
  return siguiente;
}
export function observarListaCompras(): () => void {
  return onSnapshot(doc(firestoreDb, 'pedidos', 'lista-compras'), (snapshot) => {
    if (snapshot.metadata.fromCache || !snapshot.exists()) return;
    const datos = snapshot.data();
    if (datos.registro_tipo !== 'lista') return;
    publicarLista(datos.estado_lista);
  }, () => {});
}
export function quitarCompradosDeLista(nombres: string[]) {
  try {
    const estado = JSON.parse(localStorage.getItem(LS_LISTA) || '{}');
    const comprados = new Set(nombres.map((nombre) => nombre.trim().toLocaleLowerCase('es-CL')));
    estado.manuales = (Array.isArray(estado.manuales) ? estado.manuales : []).filter(
      (item: { nombre: string }) => !comprados.has(item.nombre.trim().toLocaleLowerCase('es-CL'))
    );
    guardarListaComprasLocal(estado);
    window.dispatchEvent(new Event('chefcita-lista-actualizada'));
  } catch { /* La compra ya está guardada; no borrar nada si la lista es inválida. */ }
}

// IDs de los datos de demostración antiguos para filtrarlos si quedaron en la nube
const DEMO_IDS = new Set([
  '10000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  '10000000-0000-0000-0000-000000000003',
  '10000000-0000-0000-0000-000000000004',
  '10000000-0000-0000-0000-000000000005',
  '10000000-0000-0000-0000-000000000006',
  '10000000-0000-0000-0000-000000000007',
  '10000000-0000-0000-0000-000000000008',
  '10000000-0000-0000-0000-000000000009',
  '10000000-0000-0000-0000-000000000010',
  '10000000-0000-0000-0000-000000000011',
  '10000000-0000-0000-0000-000000000012',
  '10000000-0000-0000-0000-000000000013',
  '10000000-0000-0000-0000-000000000014',
  '10000000-0000-0000-0000-000000000015',
  '10000000-0000-0000-0000-000000000016',
  '10000000-0000-0000-0000-000000000017',
  '10000000-0000-0000-0000-000000000018',
  '20000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000002',
  '20000000-0000-0000-0000-000000000003',
  '20000000-0000-0000-0000-000000000004',
  '20000000-0000-0000-0000-000000000005',
  '20000000-0000-0000-0000-000000000006',
  '20000000-0000-0000-0000-000000000007',
  '20000000-0000-0000-0000-000000000008',
  '20000000-0000-0000-0000-000000000009',
  '30000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000002',
  '30000000-0000-0000-0000-000000000003',
  '30000000-0000-0000-0000-000000000004',
  '40000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-000000000002',
  '40000000-0000-0000-0000-000000000003',
]);

function conTimeout<T>(promesa: Promise<T>, ms: number = 2200): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Timeout de red'));
    }, ms);
    promesa
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export function leerCacheLocal(): {
  insumos: Insumo[];
  recetas: Receta[];
  pedidos: Pedido[];
  ventas: Venta[];
  compras: Compra[];
} {
  if (typeof window === 'undefined') {
    return { insumos: [], recetas: [], pedidos: [], ventas: [], compras: [] };
  }
  try {
    // Limpiar cualquier cache viejo de datos de prueba (v1/v2)
    localStorage.removeItem('chefcita_insumos_v2');
    localStorage.removeItem('chefcita_recetas_v2');
    localStorage.removeItem('chefcita_pedidos_v2');

    const rawIns = localStorage.getItem(LS_KEY_INSUMOS);
    const rawRec = localStorage.getItem(LS_KEY_RECETAS);
    const rawPed = localStorage.getItem(LS_KEY_PEDIDOS);
    const rawVen = localStorage.getItem(LS_KEY_VENTAS);
    const rawCom = localStorage.getItem(LS_KEY_COMPRAS);

    const insumos: Insumo[] = rawIns
      ? (JSON.parse(rawIns) as Insumo[]).filter((i) => !DEMO_IDS.has(i.id))
      : [];
    const recetasSinVincular: Receta[] = rawRec
      ? (JSON.parse(rawRec) as Receta[]).filter((r) => !DEMO_IDS.has(r.id))
      : [];
    const pedidos: Pedido[] = rawPed
      ? (JSON.parse(rawPed) as Array<Pedido & { registro_tipo?: string }>)
          .filter((p) => !DEMO_IDS.has(p.id) && esPedidoReal(p.registro_tipo))
      : [];
    const ventas: Venta[] = rawVen
      ? ordenarVentas((JSON.parse(rawVen) as Venta[]).filter((v) => !DEMO_IDS.has(v.id)))
      : [];
    const compras: Compra[] = rawCom ? ordenarCompras(JSON.parse(rawCom) as Compra[]) : [];

    const insumosMap = new Map<string, Insumo>(insumos.map((i) => [i.id, i]));
    const recetas = recetasSinVincular.map((r) => ({
      ...r,
      items: (r.items || []).map((it) => ({
        ...it,
        insumo: insumosMap.get(it.insumo_id),
      })),
    }));

    return { insumos, recetas, pedidos, ventas, compras };
  } catch {
    return { insumos: [], recetas: [], pedidos: [], ventas: [], compras: [] };
  }
}

function guardarCacheLocal(data: {
  insumos?: Insumo[];
  recetas?: Receta[];
  pedidos?: Pedido[];
  ventas?: Venta[];
  compras?: Compra[];
}) {
  if (typeof window === 'undefined') return;
  try {
    if (data.insumos) localStorage.setItem(LS_KEY_INSUMOS, JSON.stringify(data.insumos));
    if (data.recetas) localStorage.setItem(LS_KEY_RECETAS, JSON.stringify(data.recetas));
    if (data.pedidos) localStorage.setItem(LS_KEY_PEDIDOS, JSON.stringify(data.pedidos));
    if (data.ventas) localStorage.setItem(LS_KEY_VENTAS, JSON.stringify(data.ventas));
    if (data.compras) localStorage.setItem(LS_KEY_COMPRAS, JSON.stringify(data.compras));
  } catch {
    throw new Error('No se pudo guardar en este dispositivo');
  }
}

function ordenarVentas(lista: Venta[]): Venta[] {
  return [...lista].sort(
    (a, b) =>
      b.fecha.localeCompare(a.fecha) ||
      (b.created_at || '').localeCompare(a.created_at || '') ||
      a.producto_nombre.localeCompare(b.producto_nombre)
  );
}

function leerPendientesVentas(): Record<string, 'upsert' | 'delete'> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LS_KEY_VENTAS_PEND);
    return raw ? (JSON.parse(raw) as Record<string, 'upsert' | 'delete'>) : {};
  } catch {
    return {};
  }
}

function guardarPendientesVentas(pend: Record<string, 'upsert' | 'delete'>) {
  if (typeof window === 'undefined') return;
  try {
    if (Object.keys(pend).length === 0) {
      localStorage.removeItem(LS_KEY_VENTAS_PEND);
    } else {
      localStorage.setItem(LS_KEY_VENTAS_PEND, JSON.stringify(pend));
    }
  } catch {
    // Ignorar
  }
}

interface RegistroVentaDoc {
  id: string;
  registro_tipo: 'venta';
  cliente_nombre: string;
  fecha_entrega: string;
  estado: 'entregado';
  receta_id: string | null;
  receta_nombre_snapshot: string;
  cantidad_lotes: number;
  unidades_totales: number;
  costo_total_estimado: number;
  precio_venta_total: number;
  ganancia_neta: number;
  seña_pagada: number;
  notas: string;
  presentacion_nombre: string;
  cantidad_presentacion: number;
  unidades_por_presentacion: number;
  precio_unitario_presentacion: number;
  costo_unitario_estimado: number;
  costo_incompleto: boolean;
  created_at: string;
  updated_at: string;
}

function ventaADoc(venta: Venta): RegistroVentaDoc {
  const ahora = new Date().toISOString();
  return {
    id: venta.id,
    registro_tipo: 'venta',
    cliente_nombre: venta.cliente_o_referencia.trim() || 'Venta del día',
    fecha_entrega: venta.fecha,
    estado: 'entregado',
    receta_id: venta.receta_id,
    receta_nombre_snapshot: venta.producto_nombre.trim() || 'Producto',
    cantidad_lotes: Math.max(0.01, Number(venta.cantidad) || 1),
    unidades_totales: Math.max(0.01, Number(venta.unidades_totales) || Number(venta.cantidad) || 1),
    costo_total_estimado: Number(venta.costo_total_estimado) || 0,
    precio_venta_total: Number(venta.total_venta) || 0,
    ganancia_neta: Number(venta.ganancia_neta) || 0,
    seña_pagada: Number(venta.total_venta) || 0,
    notas: venta.notas?.trim() || '',
    presentacion_nombre: venta.presentacion_nombre?.trim() || 'Unidad',
    cantidad_presentacion: Math.max(0.01, Number(venta.cantidad) || 1),
    unidades_por_presentacion: Math.max(1, Number(venta.unidades_por_presentacion) || 1),
    precio_unitario_presentacion: Number(venta.precio_unitario) || 0,
    costo_unitario_estimado: Number(venta.costo_unitario_estimado) || 0,
    costo_incompleto: Boolean(venta.costo_incompleto),
    created_at: venta.created_at || ahora,
    updated_at: venta.updated_at || ahora,
  };
}

function docAVenta(raw: Record<string, unknown>, id: string): Venta {
  const clienteRaw = String(raw.cliente_nombre || '').trim();
  const cantidad = Number(raw.cantidad_presentacion) || Number(raw.unidades_totales) || 1;
  const totalVenta = Number(raw.precio_venta_total) || 0;
  const precioUnit =
    Number(raw.precio_unitario_presentacion) || (cantidad > 0 ? Math.round(totalVenta / cantidad) : 0);
  return {
    id,
    fecha: String(raw.fecha_entrega || hoyISO()),
    receta_id: (raw.receta_id as string | null) ?? null,
    producto_nombre: String(raw.receta_nombre_snapshot || 'Producto'),
    presentacion_nombre: String(raw.presentacion_nombre || 'Unidad'),
    cantidad,
    unidades_por_presentacion: Number(raw.unidades_por_presentacion) || 1,
    unidades_totales: Number(raw.unidades_totales) || cantidad,
    precio_unitario: precioUnit,
    total_venta: totalVenta,
    costo_unitario_estimado: Number(raw.costo_unitario_estimado) || 0,
    costo_total_estimado: Number(raw.costo_total_estimado) || 0,
    ganancia_neta: Number(raw.ganancia_neta) || 0,
    costo_incompleto: Boolean(raw.costo_incompleto),
    cliente_o_referencia: clienteRaw === 'Venta del día' ? '' : clienteRaw,
    notas: String(raw.notas || ''),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : undefined,
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
  };
}

/* -------------------------------------------------------------------------- */
/* Compras: se guardan en la colección "pedidos" marcadas como registro_tipo   */
/* 'compra' (igual que las ventas), así funcionan con las reglas actuales.     */
/* -------------------------------------------------------------------------- */

/** Un documento de la colección "pedidos" es un pedido real si no es venta ni compra */
function esPedidoReal(tipo: unknown): boolean {
  return tipo !== 'venta' && tipo !== 'compra' && tipo !== 'lista';
}

function ordenarCompras(lista: Compra[]): Compra[] {
  return [...lista].sort(
    (a, b) =>
      b.fecha.localeCompare(a.fecha) || (b.created_at || '').localeCompare(a.created_at || '')
  );
}

function leerPendientesCompras(): Record<string, 'upsert' | 'delete'> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LS_KEY_COMPRAS_PEND);
    return raw ? (JSON.parse(raw) as Record<string, 'upsert' | 'delete'>) : {};
  } catch {
    return {};
  }
}

function guardarPendientesCompras(pend: Record<string, 'upsert' | 'delete'>) {
  if (typeof window === 'undefined') return;
  try {
    if (Object.keys(pend).length === 0) localStorage.removeItem(LS_KEY_COMPRAS_PEND);
    else localStorage.setItem(LS_KEY_COMPRAS_PEND, JSON.stringify(pend));
  } catch {
    // Ignorar
  }
}

function quitarPendienteCompra(id: string) {
  const actual = leerPendientesCompras();
  delete actual[id];
  guardarPendientesCompras(actual);
}

function compraADoc(compra: Compra) {
  const ahora = new Date().toISOString();
  return {
    id: compra.id,
    registro_tipo: 'compra' as const,
    // La regla de Firestore exige cliente_nombre no vacío
    cliente_nombre: compra.lugar.trim() || 'Compra',
    fecha_entrega: compra.fecha,
    estado: 'entregado' as const,
    receta_id: null,
    receta_nombre_snapshot: 'Compra de insumos',
    cantidad_lotes: 1,
    unidades_totales: compra.items.length,
    costo_total_estimado: Number(compra.total) || 0,
    precio_venta_total: 0,
    ganancia_neta: 0,
    seña_pagada: 0,
    notas: compra.notas?.trim() || '',
    compra_lugar: compra.lugar.trim(),
    compra_items: compra.items,
    compra_actualizo_precios: Boolean(compra.actualizo_precios),
    created_at: compra.created_at || ahora,
    updated_at: compra.updated_at || ahora,
  };
}

function docACompra(raw: Record<string, unknown>, id: string): Compra {
  const items = (Array.isArray(raw.compra_items) ? raw.compra_items : []) as Array<
    Record<string, unknown>
  >;
  const lineas: CompraItem[] = items.map((it) => ({
    insumo_id: String(it.insumo_id || ''),
    nombre: String(it.nombre || 'Insumo'),
    paquetes: Number(it.paquetes) || 1,
    cantidad_paquete: Number(it.cantidad_paquete) || 1,
    unidad: String(it.unidad || 'u') as UnidadMedida,
    total: Number(it.total) || 0,
  }));
  return {
    id,
    fecha: String(raw.fecha_entrega || hoyISO()),
    lugar: String(raw.compra_lugar ?? ''),
    notas: String(raw.notas || ''),
    items: lineas,
    total: Number(raw.costo_total_estimado) || lineas.reduce((s, l) => s + l.total, 0),
    actualizo_precios: Boolean(raw.compra_actualizo_precios),
    created_at: typeof raw.created_at === 'string' ? raw.created_at : undefined,
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
  };
}

/** Mezcla las compras de la nube con los cambios locales que aún no se subieron */
function reconciliarCompras(nube: Compra[], cache: Compra[]): Compra[] {
  const pendientes = leerPendientesCompras();
  const mapa = new Map<string, Compra>(nube.map((c) => [c.id, c]));
  for (const [cid, op] of Object.entries(pendientes)) {
    if (op === 'delete') {
      mapa.delete(cid);
      conTimeout(deleteDoc(doc(firestoreDb, 'pedidos', cid)), 2800)
        .then(() => quitarPendienteCompra(cid))
        .catch(() => {});
    } else {
      const local = cache.find((c) => c.id === cid);
      if (local) {
        mapa.set(cid, local);
        conTimeout(setDoc(doc(firestoreDb, 'pedidos', cid), compraADoc(local), { merge: true }), 2800)
          .then(() => quitarPendienteCompra(cid))
          .catch(() => {});
      }
    }
  }
  return ordenarCompras(Array.from(mapa.values()));
}

/**
 * Carga únicamente los datos creados por la usuaria (empieza 100% en blanco si aún no cargó nada).
 */
export async function cargarDatosChefcita(): Promise<{
  insumos: Insumo[];
  recetas: Receta[];
  pedidos: Pedido[];
  ventas: Venta[];
  compras: Compra[];
  conectadoASupabase: boolean;
  motorActivo: 'Supabase' | 'Firebase' | 'Local';
}> {
  if (typeof window !== 'undefined') migrarListaPendienteAnterior();
  const generacionAlInicio = generacionLocal;
  if (typeof window !== 'undefined') {
    initFirebaseAnalytics();
  }

  // 1. Si Supabase está configurado (ej. Docker local), consultar datos reales
  if (supabase) {
    try {
      const [insumosRes, recetasRes, itemsRes, pasosRes, pedidosRes] = await conTimeout(
        Promise.all([
          supabase
            .from('insumos')
            .select('*')
            .order('tipo', { ascending: true })
            .order('nombre', { ascending: true }),
          supabase
            .from('recetas')
            .select('*')
            .order('favorita', { ascending: false })
            .order('created_at', { ascending: true }),
          supabase.from('receta_items').select('*').order('orden', { ascending: true }),
          supabase.from('receta_pasos').select('*').order('paso_numero', { ascending: true }),
          supabase.from('pedidos').select('*').order('fecha_entrega', { ascending: true }),
        ]),
        1800
      );

      if (
        !insumosRes.error &&
        !recetasRes.error &&
        !itemsRes.error &&
        !pasosRes.error &&
        !pedidosRes.error
      ) {
        const insumos: Insumo[] = (insumosRes.data || [])
          .filter((row) => !DEMO_IDS.has(row.id))
          .map((row) => ({
            ...row,
            precio_compra: Number(row.precio_compra),
            cantidad_paquete: Number(row.cantidad_paquete),
            stock_actual: Number(row.stock_actual),
            stock_minimo: Number(row.stock_minimo),
          }));

        const insumosMap = new Map<string, Insumo>(insumos.map((i) => [i.id, i]));

        const itemsPorReceta = new Map<string, RecetaItem[]>();
        for (const rawItem of itemsRes.data || []) {
          const item: RecetaItem = {
            ...rawItem,
            cantidad: Number(rawItem.cantidad),
            orden: Number(rawItem.orden),
            insumo: insumosMap.get(rawItem.insumo_id),
          };
          const list = itemsPorReceta.get(item.receta_id) || [];
          list.push(item);
          itemsPorReceta.set(item.receta_id, list);
        }

        const pasosPorReceta = new Map<string, RecetaPaso[]>();
        for (const rawPaso of pasosRes.data || []) {
          const paso: RecetaPaso = {
            ...rawPaso,
            paso_numero: Number(rawPaso.paso_numero),
            tiempo_timer_min: rawPaso.tiempo_timer_min ? Number(rawPaso.tiempo_timer_min) : null,
          };
          const list = pasosPorReceta.get(paso.receta_id) || [];
          list.push(paso);
          pasosPorReceta.set(paso.receta_id, list);
        }

        const recetas: Receta[] = (recetasRes.data || [])
          .filter((row) => !DEMO_IDS.has(row.id))
          .map((row) => ({
            ...row,
            rendimiento_cantidad: Number(row.rendimiento_cantidad),
            unidades_por_pack: Number(row.unidades_por_pack),
            porcentaje_gastos_extras: Number(row.porcentaje_gastos_extras),
            costo_mano_obra_lote: Number(row.costo_mano_obra_lote),
            margen_objetivo_porcentaje: Number(row.margen_objetivo_porcentaje),
            precio_venta_unidad: Number(row.precio_venta_unidad),
            precio_venta_pack: Number(row.precio_venta_pack),
            precio_venta_lote: Number(row.precio_venta_lote),
            tiempo_preparacion_min: Number(row.tiempo_preparacion_min),
            tiempo_horneado_min: Number(row.tiempo_horneado_min),
            temperatura_horno_c: Number(row.temperatura_horno_c),
            costo_incompleto: Boolean(row.costo_incompleto),
            items: itemsPorReceta.get(row.id) || [],
            pasos: pasosPorReceta.get(row.id) || [],
          }));

        const filasPedidos = (pedidosRes.data || []).filter((row) => !DEMO_IDS.has(row.id));
        const pedidos: Pedido[] = filasPedidos
          .filter((row) => esPedidoReal(row.registro_tipo))
          .map((row) => ({
            ...row,
            cantidad_lotes: Number(row.cantidad_lotes),
            unidades_totales: Number(row.unidades_totales),
            costo_total_estimado: Number(row.costo_total_estimado),
            precio_venta_total: Number(row.precio_venta_total),
            ganancia_neta: Number(row.ganancia_neta),
            seña_pagada: Number(row.seña_pagada),
          }));
        const ventas: Venta[] = ordenarVentas(
          filasPedidos
            .filter((row) => row.registro_tipo === 'venta')
            .map((row) => docAVenta(row as Record<string, unknown>, String(row.id)))
        );

        const compras = reconciliarCompras(
          filasPedidos
            .filter((row) => row.registro_tipo === 'compra')
            .map((row) => docACompra(row as Record<string, unknown>, String(row.id))),
          leerCacheLocal().compras
        );

        guardarCacheLocal({ insumos, recetas, pedidos, ventas, compras });

        return {
          insumos,
          recetas,
          pedidos,
          ventas,
          compras,
          conectadoASupabase: true,
          motorActivo: 'Supabase',
        };
      }
    } catch {
      // Continuar hacia Firebase Firestore
    }
  }

  // 2. Consultar Firebase Firestore (sin precargar datos falsos)
  try {
    const [insSnap, recSnap, pedSnap] = await conTimeout(
      Promise.all([
        getDocs(collection(firestoreDb, 'insumos')),
        getDocs(collection(firestoreDb, 'recetas')),
        getDocs(collection(firestoreDb, 'pedidos')),
      ]),
      2000
    );
    if (generacionLocal !== generacionAlInicio) throw new Error('Los datos cambiaron durante la carga');
    if (insSnap.metadata?.fromCache || recSnap.metadata?.fromCache || pedSnap.metadata?.fromCache) {
      throw new Error('La lectura todavía no está confirmada por la nube');
    }

    const insumos: Insumo[] = insSnap.docs
      .filter((d) => !DEMO_IDS.has(d.id))
      .map((d) => {
        const data = d.data() as Insumo;
        return {
          ...data,
          id: d.id,
          precio_compra: Number(data.precio_compra),
          cantidad_paquete: Number(data.cantidad_paquete),
          stock_actual: Number(data.stock_actual),
          stock_minimo: Number(data.stock_minimo),
        };
      });

    const insumosMap = new Map<string, Insumo>(insumos.map((i) => [i.id, i]));

    const recetas: Receta[] = recSnap.docs
      .filter((d) => !DEMO_IDS.has(d.id))
      .map((d) => {
        const data = d.data() as Receta;
        return {
          ...data,
          id: d.id,
          rendimiento_cantidad: Number(data.rendimiento_cantidad) || 1,
          unidades_por_pack: Number(data.unidades_por_pack) || 1,
          porcentaje_gastos_extras: Number(data.porcentaje_gastos_extras) || 0,
          costo_mano_obra_lote: Number(data.costo_mano_obra_lote) || 0,
          margen_objetivo_porcentaje: Number(data.margen_objetivo_porcentaje) || 60,
          precio_venta_unidad: Number(data.precio_venta_unidad) || 0,
          precio_venta_pack: Number(data.precio_venta_pack) || 0,
          precio_venta_lote: Number(data.precio_venta_lote) || 0,
          tiempo_preparacion_min: Number(data.tiempo_preparacion_min) || 30,
          tiempo_horneado_min: Number(data.tiempo_horneado_min) || 0,
          temperatura_horno_c: Number(data.temperatura_horno_c) || 0,
          costo_incompleto: Boolean(data.costo_incompleto),
          items: (data.items || []).map((it) => ({
            ...it,
            cantidad: Number(it.cantidad),
            insumo: insumosMap.get(it.insumo_id),
          })),
          pasos: data.pasos || [],
        };
      });

    const docsPedidos = pedSnap.docs.filter((d) => !DEMO_IDS.has(d.id));
    const pedidos: Pedido[] = docsPedidos
      .filter((d) => esPedidoReal(d.data().registro_tipo))
      .map((d) => ({
        ...(d.data() as Pedido),
        id: d.id,
      }));
    const ventasNube: Venta[] = docsPedidos
      .filter((d) => d.data().registro_tipo === 'venta')
      .map((d) => docAVenta(d.data() as Record<string, unknown>, d.id));

    // Si en cache local ya había datos creados por la usuaria pero Firestore aún estaba vacío, conservar los de la usuaria
    const cache = leerCacheLocal();
    const pendientes = leerPendientesVentas();
    const mapaVentas = new Map<string, Venta>(ventasNube.map((v) => [v.id, v]));
    for (const [vid, op] of Object.entries(pendientes)) {
      if (op === 'delete') {
        mapaVentas.delete(vid);
        conTimeout(deleteDoc(doc(firestoreDb, 'pedidos', vid)), 2800)
          .then(() => {
            const actual = leerPendientesVentas();
            delete actual[vid];
            guardarPendientesVentas(actual);
          })
          .catch(() => {});
      } else if (op === 'upsert') {
        const local = cache.ventas.find((v) => v.id === vid);
        if (local) {
          mapaVentas.set(vid, local);
          conTimeout(setDoc(doc(firestoreDb, 'pedidos', vid), ventaADoc(local), { merge: true }), 2800)
            .then(() => {
              const actual = leerPendientesVentas();
              delete actual[vid];
              guardarPendientesVentas(actual);
            })
            .catch(() => {});
        }
      }
    }

    const pendientesDatos = leerPendientesDatos();
    // En la primera actualización conservamos cachés antiguos si la nube está vacía.
    // Después de una lectura correcta, una colección vacía sí significa vacía.
    const primerInicio = !localStorage.getItem(LS_SINC_INICIAL);
    const insumosFinal = reconciliarPendientes(primerInicio && !insumos.length ? cache.insumos : insumos, cache.insumos, pendientesDatos, 'insumos');
    const recetasFinal = reconciliarPendientes(primerInicio && !recetas.length ? cache.recetas : recetas, cache.recetas, pendientesDatos, 'recetas');
    const pedidosFinal = reconciliarPendientes(primerInicio && !pedidos.length ? cache.pedidos : pedidos, cache.pedidos, pendientesDatos, 'pedidos');
    const listaNube = docsPedidos.find((d) => d.id === 'lista-compras' && d.data().registro_tipo === 'lista');
    if (listaNube) {
      publicarLista(listaNube.data().estado_lista);
    } else if (localStorage.getItem(LS_LISTA) && !leerCambiosLista().length) {
      encolarCambiosLista(diferenciasLista(listaValida(null), leerListaLocal()));
      sincronizarLista();
    }
    const ventasFinal = ordenarVentas(reconciliarPendientes(Array.from(mapaVentas.values()), cache.ventas, pendientesDatos, 'ventas'));
    const comprasFinal = reconciliarPendientes(reconciliarCompras(
      docsPedidos
        .filter((d) => d.data().registro_tipo === 'compra')
        .map((d) => docACompra(d.data() as Record<string, unknown>, d.id)),
      cache.compras
    ), cache.compras, pendientesDatos, 'compras');

    guardarCacheLocal({
      insumos: insumosFinal,
      recetas: recetasFinal,
      pedidos: pedidosFinal,
      ventas: ventasFinal,
      compras: comprasFinal,
    });
    if (primerInicio) {
      for (const [coleccion, nube, locales] of [
        ['insumos', insumos, insumosFinal],
        ['recetas', recetas, recetasFinal],
        ['pedidos', pedidos, pedidosFinal],
      ] as const) {
        if (!nube.length) for (const item of locales) {
          if (!pendientesDatos[`${coleccion}/${item.id}`]) marcarPendiente(coleccion, item.id, 'upsert');
        }
      }
    }
    localStorage.setItem(LS_SINC_INICIAL, '1');

    reintentarCambiosPendientes();
    return {
      insumos: insumosFinal,
      recetas: recetasFinal,
      pedidos: pedidosFinal,
      ventas: ventasFinal,
      compras: comprasFinal,
      conectadoASupabase: true,
      motorActivo: 'Firebase',
    };
  } catch {
    reintentarCambiosPendientes();
    const cache = leerCacheLocal();
    return {
      ...cache,
      conectadoASupabase: true,
      motorActivo: 'Firebase',
    };
  }
}

// ============================================================================
// OPERACIONES CRUD INSTANTÁNEAS
// ============================================================================

export async function guardarInsumoDB(
  insumo: Omit<Insumo, 'id'> & { id?: string }
): Promise<Insumo> {
  const id = insumo.id || crypto.randomUUID();
  const payload: Insumo = {
    id,
    nombre: insumo.nombre.trim(),
    tipo: insumo.tipo,
    categoria: insumo.categoria.trim() || 'General',
    precio_compra: Number(insumo.precio_compra) || 0,
    cantidad_paquete: Number(insumo.cantidad_paquete) || 1,
    unidad: insumo.unidad,
    stock_actual: Number(insumo.stock_actual) || 0,
    stock_minimo: Number(insumo.stock_minimo) || 0,
    proveedor: insumo.proveedor?.trim() || '',
    notas: insumo.notas?.trim() || '',
    updated_at: new Date().toISOString(),
  };

  const cache = leerCacheLocal();
  const existe = cache.insumos.some((i) => i.id === id);
  const nuevosInsumos = existe
    ? cache.insumos.map((i) => (i.id === id ? payload : i))
    : [payload, ...cache.insumos];
  guardarCacheLocal({ insumos: nuevosInsumos });

  if (supabase) {
    const { id: _omit, ...dbRow } = payload;
    const op = insumo.id
      ? supabase.from('insumos').update(dbRow).eq('id', id)
      : supabase.from('insumos').insert({ id, ...dbRow });
    Promise.resolve(op).catch(() => {});
  }

  marcarPendiente('insumos', id, 'upsert');

  return payload;
}

export async function actualizarPrecioInsumoDB(
  id: string,
  nuevoPrecio: number,
  nuevaCantidadPaquete?: number
): Promise<void> {
  const updateData: Record<string, unknown> = {
    precio_compra: Number(nuevoPrecio),
    updated_at: new Date().toISOString(),
  };
  if (nuevaCantidadPaquete && nuevaCantidadPaquete > 0) {
    updateData.cantidad_paquete = Number(nuevaCantidadPaquete);
  }

  const cache = leerCacheLocal();
  const nuevosInsumos = cache.insumos.map((i) =>
    i.id === id
      ? {
          ...i,
          precio_compra: Number(nuevoPrecio),
          cantidad_paquete:
            nuevaCantidadPaquete && nuevaCantidadPaquete > 0
              ? Number(nuevaCantidadPaquete)
              : i.cantidad_paquete,
        }
      : i
  );
  guardarCacheLocal({ insumos: nuevosInsumos });

  if (supabase) {
    Promise.resolve(supabase.from('insumos').update(updateData).eq('id', id)).catch(() => {});
  }

  marcarPendiente('insumos', id, 'upsert');
}

export async function eliminarInsumoDB(id: string): Promise<void> {
  const cache = leerCacheLocal();
  guardarCacheLocal({
    insumos: cache.insumos.filter((i) => i.id !== id),
  });

  if (supabase) {
    Promise.resolve(supabase.from('insumos').delete().eq('id', id)).catch(() => {});
  }

  marcarPendiente('insumos', id, 'delete');
}

export async function actualizarPreciosVentaRecetaDB(
  recetaId: string,
  precios: {
    precio_venta_pack: number;
    precio_venta_unidad: number;
    precio_venta_lote: number;
    margen_objetivo_porcentaje?: number;
    porcentaje_gastos_extras?: number;
  }
): Promise<void> {
  const cache = leerCacheLocal();
  const nuevasRecetas = cache.recetas.map((r) =>
    r.id === recetaId ? { ...r, ...precios, updated_at: new Date().toISOString() } : r
  );
  guardarCacheLocal({ recetas: nuevasRecetas });

  if (supabase) {
    Promise.resolve(
      supabase
        .from('recetas')
        .update({
          ...precios,
          updated_at: new Date().toISOString(),
        })
        .eq('id', recetaId)
    ).catch(() => {});
  }

  marcarPendiente('recetas', recetaId, 'upsert');
}

export async function guardarRecetaCompletaDB(
  receta: Omit<Receta, 'id' | 'items' | 'pasos'> & { id?: string },
  items: Array<Omit<RecetaItem, 'id' | 'receta_id'>>,
  pasos: Array<Omit<RecetaPaso, 'id' | 'receta_id'>>
): Promise<string> {
  const recetaId = receta.id || crypto.randomUUID();

  const itemsConId: RecetaItem[] = items.map((it, idx) => ({
    id: crypto.randomUUID(),
    receta_id: recetaId,
    insumo_id: it.insumo_id,
    ...(it.receta_id_componente ? { receta_id_componente: it.receta_id_componente } : {}),
    seccion: it.seccion,
    cantidad: Math.max(0, Number(it.cantidad) || 0),
    unidad: it.unidad,
    nota: it.nota?.trim() || '',
    orden: idx + 1,
  }));

  const pasosConId: RecetaPaso[] = pasos.map((p, idx) => ({
    id: crypto.randomUUID(),
    receta_id: recetaId,
    paso_numero: idx + 1,
    etapa: p.etapa?.trim() || `Paso ${idx + 1}`,
    instruccion: p.instruccion.trim(),
    tiempo_timer_min: p.tiempo_timer_min ? Number(p.tiempo_timer_min) : null,
    tip_secreto: p.tip_secreto?.trim() || '',
  }));

  const recetaCompleta: Receta = {
    id: recetaId,
    nombre: receta.nombre.trim(),
    categoria: receta.categoria,
    descripcion: receta.descripcion.trim(),
    rendimiento_cantidad: Number(receta.rendimiento_cantidad) || 1,
    rendimiento_unidad: receta.rendimiento_unidad.trim() || 'unidades',
    unidades_por_pack: Number(receta.unidades_por_pack) || 1,
    nombre_pack: receta.nombre_pack.trim() || 'Unidad',
    porcentaje_gastos_extras: Number(receta.porcentaje_gastos_extras) || 0,
    costo_mano_obra_lote: Number(receta.costo_mano_obra_lote) || 0,
    margen_objetivo_porcentaje: Number(receta.margen_objetivo_porcentaje) || 55,
    precio_venta_unidad: Number(receta.precio_venta_unidad) || 0,
    precio_venta_pack: Number(receta.precio_venta_pack) || 0,
    precio_venta_lote: Number(receta.precio_venta_lote) || 0,
    tiempo_preparacion_min: Number(receta.tiempo_preparacion_min) || 30,
    tiempo_horneado_min: Number(receta.tiempo_horneado_min) || 20,
    temperatura_horno_c: Number(receta.temperatura_horno_c) || 180,
    metodo_coccion: receta.metodo_coccion || 'Horno',
    notas_chefcita: receta.notas_chefcita.trim(),
    color_tag: receta.color_tag || 'rose',
    favorita: Boolean(receta.favorita),
    costo_incompleto: Boolean(receta.costo_incompleto),
    es_base: Boolean(receta.es_base),
    items: itemsConId,
    pasos: pasosConId,
    updated_at: new Date().toISOString(),
  };

  const cache = leerCacheLocal();
  const existe = cache.recetas.some((r) => r.id === recetaId);
  const nuevasRecetas = existe
    ? cache.recetas.map((r) => (r.id === recetaId ? recetaCompleta : r))
    : [recetaCompleta, ...cache.recetas];
  guardarCacheLocal({ recetas: nuevasRecetas });

  if (supabase) {
    (async () => {
      const { id: _omit, items: _it, pasos: _pa, ...recetaPayload } = recetaCompleta;
      if (receta.id) {
        await supabase.from('recetas').update(recetaPayload).eq('id', recetaId);
        await supabase.from('receta_items').delete().eq('receta_id', recetaId);
        await supabase.from('receta_pasos').delete().eq('receta_id', recetaId);
      } else {
        await supabase.from('recetas').insert({ id: recetaId, ...recetaPayload });
      }
      if (itemsConId.length > 0) {
        await supabase
          .from('receta_items')
          .insert(itemsConId.map(({ insumo: _ins, ...rest }) => rest));
      }
      if (pasosConId.length > 0) {
        await supabase.from('receta_pasos').insert(pasosConId);
      }
    })().catch(() => {});
  }

  marcarPendiente('recetas', recetaId, 'upsert');

  return recetaId;
}

export async function eliminarRecetaDB(id: string): Promise<void> {
  const cache = leerCacheLocal();
  guardarCacheLocal({
    recetas: cache.recetas.filter((r) => r.id !== id),
  });

  if (supabase) {
    Promise.resolve(supabase.from('recetas').delete().eq('id', id)).catch(() => {});
  }

  marcarPendiente('recetas', id, 'delete');
}

/** Descuenta y marca el pedido en una sola transacción confirmada por la nube. */
export async function registrarPreparacionDB(pedidoId: string, consumos: Array<{ id: string; cantidadBase: number; stockEsperado: number; unidadBase: string }>): Promise<void> {
  if (!navigator.onLine || hayCambiosPendientes()) throw new Error('Conéctate y espera a que los cambios pendientes se sincronicen antes de descontar ingredientes.');
  const pedidoRef = doc(firestoreDb, 'pedidos', pedidoId);
  const insumoRefs = consumos.map((consumo) => doc(firestoreDb, 'insumos', consumo.id));
  const resultado = await runTransaction(firestoreDb, async (tx) => {
    const pedidoSnap = await tx.get(pedidoRef);
    const insumoSnaps = await Promise.all(insumoRefs.map((ref) => tx.get(ref)));
    if (!pedidoSnap.exists()) throw new Error('No se encontró el pedido en la nube.');
    const pedido = pedidoSnap.data() as Pedido;
    if (pedido.stock_descontado || pedido.estado !== 'en_preparacion') throw new Error('Este pedido ya cambió. Actualiza la página y revísalo.');
    const actualizados = insumoSnaps.map((snap, indice) => {
      if (!snap.exists()) throw new Error('Falta un ingrediente en la nube.');
      const insumo = { ...snap.data(), id: snap.id } as Insumo;
      const consumo = consumos[indice];
      const stock = convertirAUnidadBase(Number(insumo.stock_actual) || 0, insumo.unidad);
      const factor = convertirAUnidadBase(1, insumo.unidad);
      if (stock.base !== consumo.unidadBase || Math.abs(stock.valor - consumo.stockEsperado) > 0.000001 || consumo.cantidadBase < 0 || consumo.cantidadBase > stock.valor) throw new Error('Cambió lo que tienes en casa. Actualiza la página y revisa las cantidades.');
      return { ...insumo, stock_actual: Math.round(((stock.valor - consumo.cantidadBase) / factor.valor) * 1000) / 1000 };
    });
    actualizados.forEach((insumo, indice) => tx.update(insumoRefs[indice], { stock_actual: insumo.stock_actual }));
    tx.update(pedidoRef, { estado: 'listo', stock_descontado: true });
    return { actualizados, pedido: { ...pedido, id: pedidoId, estado: 'listo' as const, stock_descontado: true } };
  });
  generacionLocal++;
  const cache = leerCacheLocal();
  const mapa = new Map(resultado.actualizados.map((i) => [i.id, i]));
  guardarCacheLocal({ insumos: cache.insumos.map((i) => mapa.get(i.id) || i), pedidos: cache.pedidos.map((p) => p.id === pedidoId ? resultado.pedido : p) });
}

export async function guardarPedidoDB(
  pedido: Omit<Pedido, 'id'> & { id?: string }
): Promise<Pedido> {
  const id = pedido.id || crypto.randomUUID();
  const payload: Pedido = {
    id,
    cliente_nombre: pedido.cliente_nombre.trim(),
    fecha_entrega: pedido.fecha_entrega,
    estado: pedido.estado,
    receta_id: pedido.receta_id,
    receta_nombre_snapshot: pedido.receta_nombre_snapshot,
    cantidad_lotes: Number(pedido.cantidad_lotes) || 1,
    unidades_totales: Number(pedido.unidades_totales) || 1,
    costo_total_estimado: Number(pedido.costo_total_estimado) || 0,
    precio_venta_total: Number(pedido.precio_venta_total) || 0,
    ganancia_neta: Number(pedido.ganancia_neta) || 0,
    costo_incompleto: Boolean(pedido.costo_incompleto),
    seña_pagada: Number(pedido.seña_pagada) || 0,
    historial_abonos: Array.isArray(pedido.historial_abonos) ? pedido.historial_abonos : [],
    stock_descontado: Boolean(pedido.stock_descontado),
    ...(pedido.fecha_entrega_real ? { fecha_entrega_real: pedido.fecha_entrega_real } : {}),
    notas: pedido.notas?.trim() || '',
  };

  const cache = leerCacheLocal();
  const existe = cache.pedidos.some((p) => p.id === id);
  const nuevosPedidos = existe
    ? cache.pedidos.map((p) => (p.id === id ? payload : p))
    : [payload, ...cache.pedidos];
  guardarCacheLocal({ pedidos: nuevosPedidos });

  if (supabase) {
    const { id: _omit, ...dbRow } = payload;
    const op = pedido.id
      ? supabase.from('pedidos').update(dbRow).eq('id', id)
      : supabase.from('pedidos').insert({ id, ...dbRow });
    Promise.resolve(op).catch(() => {});
  }

  marcarPendiente('pedidos', id, 'upsert');

  return payload;
}

export async function guardarVentasLoteDB(
  items: Array<Omit<Venta, 'id'> & { id?: string }>
): Promise<Venta[]> {
  const ahora = new Date().toISOString();
  const guardadas: Venta[] = items.map((v) => ({
    id: v.id || crypto.randomUUID(),
    fecha: v.fecha || hoyISO(),
    receta_id: v.receta_id ?? null,
    producto_nombre: v.producto_nombre.trim() || 'Producto',
    presentacion_nombre: v.presentacion_nombre.trim() || 'Unidad',
    cantidad: Math.max(0.01, Number(v.cantidad) || 1),
    unidades_por_presentacion: Math.max(1, Number(v.unidades_por_presentacion) || 1),
    unidades_totales: Math.max(0.01, Number(v.unidades_totales) || Number(v.cantidad) || 1),
    precio_unitario: Number(v.precio_unitario) || 0,
    total_venta: Number(v.total_venta) || 0,
    costo_unitario_estimado: Number(v.costo_unitario_estimado) || 0,
    costo_total_estimado: Number(v.costo_total_estimado) || 0,
    ganancia_neta: Number(v.ganancia_neta) || 0,
    costo_incompleto: Boolean(v.costo_incompleto),
    cliente_o_referencia: v.cliente_o_referencia?.trim() || '',
    notas: v.notas?.trim() || '',
    created_at: v.created_at || ahora,
    updated_at: ahora,
  }));

  const cache = leerCacheLocal();
  const porId = new Map<string, Venta>(cache.ventas.map((v) => [v.id, v]));
  for (const v of guardadas) {
    porId.set(v.id, v);
  }
  guardarCacheLocal({ ventas: ordenarVentas(Array.from(porId.values())) });
  for (const v of guardadas) marcarPendiente('ventas', v.id, 'upsert');

  return guardadas;
}

export async function guardarVentaDB(
  venta: Omit<Venta, 'id'> & { id?: string }
): Promise<Venta> {
  const [guardada] = await guardarVentasLoteDB([venta]);
  return guardada;
}

export async function eliminarVentaDB(id: string): Promise<void> {
  const cache = leerCacheLocal();
  guardarCacheLocal({
    ventas: cache.ventas.filter((v) => v.id !== id),
  });
  marcarPendiente('ventas', id, 'delete');
}

export async function cambiarEstadoPedidoDB(
  id: string,
  estado: Pedido['estado']
): Promise<void> {
  const cache = leerCacheLocal();
  guardarCacheLocal({
    pedidos: cache.pedidos.map((p) => (p.id === id ? { ...p, estado } : p)),
  });

  if (supabase) {
    Promise.resolve(supabase.from('pedidos').update({ estado }).eq('id', id)).catch(() => {});
  }

  marcarPendiente('pedidos', id, 'upsert');
}

export async function eliminarPedidoDB(id: string): Promise<void> {
  const cache = leerCacheLocal();
  guardarCacheLocal({
    pedidos: cache.pedidos.filter((p) => p.id !== id),
  });

  if (supabase) {
    Promise.resolve(supabase.from('pedidos').delete().eq('id', id)).catch(() => {});
  }

  marcarPendiente('pedidos', id, 'delete');
}

// ============================================================================
// COMPRAS DE INSUMOS
// ============================================================================

export async function guardarCompraDB(
  compra: Omit<Compra, 'id' | 'total'> & { id?: string }
): Promise<Compra> {
  const ahora = new Date().toISOString();
  const items: CompraItem[] = compra.items.map((it) => ({
    insumo_id: it.insumo_id,
    nombre: it.nombre.trim() || 'Insumo',
    paquetes: Math.max(0.01, Number(it.paquetes) || 1),
    cantidad_paquete: Math.max(0.01, Number(it.cantidad_paquete) || 1),
    unidad: it.unidad,
    total: Math.max(0, Math.round(Number(it.total) || 0)),
  }));
  const guardada: Compra = {
    id: compra.id || crypto.randomUUID(),
    fecha: compra.fecha || hoyISO(),
    lugar: compra.lugar?.trim() || '',
    notas: compra.notas?.trim() || '',
    items,
    total: items.reduce((s, it) => s + it.total, 0),
    actualizo_precios: Boolean(compra.actualizo_precios),
    created_at: compra.created_at || ahora,
    updated_at: ahora,
  };

  const cache = leerCacheLocal();
  const porId = new Map<string, Compra>(cache.compras.map((c) => [c.id, c]));
  porId.set(guardada.id, guardada);
  guardarCacheLocal({ compras: ordenarCompras(Array.from(porId.values())) });
  marcarPendiente('compras', guardada.id, 'upsert');
  return guardada;
}

export async function eliminarCompraDB(id: string): Promise<void> {
  const cache = leerCacheLocal();
  guardarCacheLocal({ compras: cache.compras.filter((c) => c.id !== id) });
  marcarPendiente('compras', id, 'delete');
}
