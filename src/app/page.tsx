'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { actualizarHistorialAbonos, corregirAbono, sumarAbono } from '@/lib/uso-diario';
import {
  EstadoPedido,
  Insumo,
  Receta,
  RecetaItem,
  RecetaPaso,
  Pedido,
  Venta,
  Compra,
  CompraItem,
  ResumenCostosReceta,
  TipoInsumo,
} from '@/lib/types';
import {
  cargarDatosChefcita,
  leerCacheLocal,
  guardarInsumoDB,
  eliminarInsumoDB,
  actualizarPreciosVentaRecetaDB,
  guardarRecetaCompletaDB,
  eliminarRecetaDB,
  guardarPedidoDB,
  registrarPreparacionDB,
  cambiarEstadoPedidoDB,
  eliminarPedidoDB,
  guardarVentasLoteDB,
  guardarVentaDB,
  eliminarVentaDB,
  guardarCompraDB,
  eliminarCompraDB,
  reintentarCambiosPendientes,
  quitarCompradosDeLista,
  observarListaCompras,
  hayCambiosPendientes,
} from '@/lib/supabase';
import {
  aplicarCompraAInsumo,
  calcularCostosReceta,
  calcularListaCompras,
  convertirAUnidadBase,
  formatearMoneda,
  hoyISO,
  paquetesParaFaltante,
  ItemCompra,
} from '@/lib/costing';
import { Campo, Etiqueta, Sheet } from '@/components/ui';
import { normalizarDecimal } from '@/lib/decimal';
import InicioView from '@/components/InicioView';
import VentasView, { RegistrarVentasSheet, EditarVentaSheet } from '@/components/VentasView';
import ProductosView from '@/components/ProductosView';
import RecipeDetailView from '@/components/RecipeDetailView';
import RecipeFormModal from '@/components/RecipeFormModal';
import InsumosView, { InsumoFormSheet } from '@/components/InsumosView';
import PedidosView, { PedidoFormSheet } from '@/components/PedidosView';
import ComprasView, {
  CompraFormSheet,
  CompraParaGuardar,
  LineaCompraDraft,
  lineaDesdeInsumo,
  lineaNueva,
} from '@/components/ComprasView';
import {
  House,
  Storefront,
  ClipboardText,
  Cookie,
  Basket,
  CheckCircle,
  Plus,
  DotsThree,
  CaretRight,
  ShoppingCart,
} from '@phosphor-icons/react';

type Vista = 'inicio' | 'ventas' | 'pedidos' | 'productos' | 'ingredientes' | 'compras';

const NAVEGACION: Array<{
  id: Vista;
  etiqueta: string;
  etiquetaMovil?: string;
  icono: typeof House;
}> = [
  { id: 'inicio', etiqueta: 'Inicio', icono: House },
  { id: 'ventas', etiqueta: 'Ventas', icono: Storefront },
  { id: 'pedidos', etiqueta: 'Pedidos', icono: ClipboardText },
  { id: 'productos', etiqueta: 'Productos', icono: Cookie },
  { id: 'ingredientes', etiqueta: 'Ingredientes', etiquetaMovil: 'Insumos', icono: Basket },
  { id: 'compras', etiqueta: 'Compras', icono: ShoppingCart },
];

export default function ChefcitaApp() {
  const [vista, setVista] = useState<Vista>('inicio');
  const [cargado, setCargado] = useState(false);
  const [pendienteNube, setPendienteNube] = useState(false);
  const [preparacion, setPreparacion] = useState<Pedido | null>(null);
  const [cantidadesUsadas, setCantidadesUsadas] = useState<Record<string, string>>({});
  const [errorPreparacion, setErrorPreparacion] = useState('');
  const [guardandoPreparacion, setGuardandoPreparacion] = useState(false);
  const [entrega, setEntrega] = useState<Pedido | null>(null);
  const [fechaEntregaReal, setFechaEntregaReal] = useState('');
  const [guardandoEntrega, setGuardandoEntrega] = useState(false);
  const [errorEntrega, setErrorEntrega] = useState('');
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [recetas, setRecetas] = useState<Receta[]>([]);
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [compras, setCompras] = useState<Compra[]>([]);

  const [productoAbiertoId, setProductoAbiertoId] = useState<string | null>(null);
  const [pestanaPedidos, setPestanaPedidos] = useState<'pendientes' | 'compras' | 'entregados' | 'cobros'>(
    'pendientes'
  );
  const [filtroProductos, setFiltroProductos] = useState<'todos' | 'revisar'>('todos');
  const [menuMas, setMenuMas] = useState(false);
  const [hoy, setHoy] = useState('');

  // Formularios (solo uno abierto a la vez)
  const [formInsumo, setFormInsumo] = useState<{ insumo?: Insumo; tipo?: TipoInsumo } | null>(null);
  const [formReceta, setFormReceta] = useState<{ receta?: Receta; duplicando?: boolean } | null>(null);
  const [formPedido, setFormPedido] = useState<{ pedido?: Pedido; recetaId?: string } | null>(null);
  const [formVentasLote, setFormVentasLote] = useState<{
    fecha?: string;
    recetaId?: string;
  } | null>(null);
  const [formVentaEditar, setFormVentaEditar] = useState<Venta | null>(null);
  const [formCompra, setFormCompra] = useState<{
    compra?: Compra;
    lineas?: LineaCompraDraft[];
    desdeLista?: boolean;
  } | null>(null);

  const [aviso, setAviso] = useState<string | null>(null);
  const avisar = useCallback((texto: string) => {
    setAviso(texto);
    setTimeout(() => setAviso((actual) => (actual === texto ? null : actual)), 3000);
  }, []);

  const refrescarDesdeCache = useCallback(() => {
    const local = leerCacheLocal();
    setInsumos(local.insumos);
    setRecetas(local.recetas);
    setPedidos(local.pedidos);
    setVentas(local.ventas);
    setCompras(local.compras);
  }, []);

  useEffect(() => {
    reintentarCambiosPendientes();
    const revisarPendientes = () => setPendienteNube(hayCambiosPendientes());
    revisarPendientes();
    window.addEventListener('online', reintentarCambiosPendientes);
    const intervalo = window.setInterval(reintentarCambiosPendientes, 30000);
    const indicador = window.setInterval(revisarPendientes, 2000);
    return () => { window.removeEventListener('online', reintentarCambiosPendientes); window.clearInterval(intervalo); window.clearInterval(indicador); };
  }, []);

  useEffect(() => {
    let vigente = true;
    let dejarDeObservar: (() => void) | undefined;
    (async () => {
      // 1. Lo guardado en este dispositivo aparece al instante
      await Promise.resolve();
      if (!vigente) return;
      refrescarDesdeCache();
      setHoy(hoyISO());
      setCargado(true);
      // 2. Luego se sincroniza con la nube sin bloquear la pantalla
      const data = await cargarDatosChefcita();
      if (!vigente) return;
      dejarDeObservar = observarListaCompras();
      setInsumos(data.insumos);
      setRecetas(data.recetas);
      setPedidos(data.pedidos);
      setVentas(data.ventas);
      setCompras(data.compras);
    })();
    return () => {
      vigente = false;
      dejarDeObservar?.();
    };
  }, [refrescarDesdeCache]);

  const insumosMap = useMemo(
    () => new Map<string, Insumo>(insumos.map((i) => [i.id, i])),
    [insumos]
  );

  const resumenes = useMemo(() => {
    const map = new Map<string, ResumenCostosReceta>();
    for (const r of recetas) {
      map.set(r.id, calcularCostosReceta(r, insumosMap, 1, new Map(recetas.map((receta) => [receta.id, receta]))));
    }
    return map;
  }, [recetas, insumosMap]);

  const productoAbierto = useMemo(
    () => recetas.find((r) => r.id === productoAbiertoId) || null,
    [recetas, productoAbiertoId]
  );

  const porEntregar = pedidos.filter((p) => p.estado !== 'entregado').length;
  const vendidoHoy = useMemo(
    () =>
      hoy
        ? ventas
            .filter((v) => v.fecha === hoy)
            .reduce((s, v) => s + (Number(v.total_venta) || 0), 0)
        : 0,
    [ventas, hoy]
  );
  const gastadoMes = useMemo(
    () =>
      hoy
        ? compras.filter((c) => c.fecha.startsWith(hoy.slice(0, 7))).reduce((s, c) => s + c.total, 0)
        : 0,
    [compras, hoy]
  );
  const insumosSinPrecio = useMemo(
    () => insumos.filter((i) => (Number(i.precio_compra) || 0) <= 0).length,
    [insumos]
  );
  const lugaresConocidos = useMemo(
    () =>
      Array.from(
        new Set(
          [...compras.map((c) => c.lugar), ...insumos.map((i) => i.proveedor)]
            .map((l) => (l || '').trim())
            .filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b)),
    [compras, insumos]
  );

  const etiquetaVistaActual =
    vista === 'productos' && productoAbierto
      ? productoAbierto.nombre
      : NAVEGACION.find((n) => n.id === vista)?.etiqueta || 'Inicio';

  const irA = (destino: Vista) => {
    setVista(destino);
    setProductoAbiertoId(null);
    setMenuMas(false);
    if (destino === 'pedidos') setPestanaPedidos('pendientes');
    if (destino === 'productos') setFiltroProductos('todos');
    window.scrollTo({ top: 0 });
  };

  const abrirProducto = (id: string) => {
    setVista('productos');
    setProductoAbiertoId(id);
    window.scrollTo({ top: 0 });
  };

  /* ------------------------------ Ingredientes ----------------------------- */

  const guardarInsumo = async (insumo: Omit<Insumo, 'id'> & { id?: string }) => {
    const guardado = await guardarInsumoDB(insumo);
    refrescarDesdeCache();
    avisar(insumo.id ? 'Cambios guardados. Tus costos se actualizaron.' : `${guardado.nombre} agregado.`);
    return guardado;
  };

  const eliminarInsumo = async (id: string) => {
    await eliminarInsumoDB(id);
    refrescarDesdeCache();
    avisar('Eliminado.');
  };

  /* -------------------------------- Productos ------------------------------ */

  const guardarReceta = async (
    recetaData: Omit<Receta, 'id' | 'items' | 'pasos'> & { id?: string },
    items: Array<Omit<RecetaItem, 'id' | 'receta_id'>>,
    pasos: Array<Omit<RecetaPaso, 'id' | 'receta_id'>>
  ) => {
    const id = await guardarRecetaCompletaDB(recetaData, items, pasos);
    refrescarDesdeCache();
    abrirProducto(id);
    avisar(recetaData.id ? 'Producto actualizado.' : 'Producto creado. Aquí está tu ganancia.');
  };

  const actualizarPrecio = async (
    recetaId: string,
    precios: { precio_venta_pack: number; precio_venta_unidad: number; precio_venta_lote: number }
  ) => {
    await actualizarPreciosVentaRecetaDB(recetaId, precios);
    refrescarDesdeCache();
    avisar('Precio guardado.');
  };

  const eliminarReceta = async (id: string) => {
    if (recetas.some((receta) => receta.id !== id && receta.items.some((item) => item.receta_id_componente === id))) {
      avisar('Esta preparación se usa en otro producto. Quítala de ese producto antes de eliminarla.');
      return;
    }
    await eliminarRecetaDB(id);
    refrescarDesdeCache();
    setProductoAbiertoId(null);
    avisar('Producto eliminado.');
  };

  /* --------------------------------- Pedidos ------------------------------- */

  const guardarPedido = async (pedido: Omit<Pedido, 'id'> & { id?: string }) => {
    await guardarPedidoDB(pedido);
    refrescarDesdeCache();
    avisar(pedido.id ? 'Pedido actualizado.' : 'Pedido anotado.');
  };

  const cambiarEstadoPedido = async (pedido: Pedido, estado: EstadoPedido) => {
    if (estado === 'listo' && pedido.estado === 'en_preparacion' && !pedido.stock_descontado) {
      const lineas = calcularListaCompras([{ ...pedido, stock_descontado: false }], recetas, new Map(insumos.map((i) => [i.id, i])));
      setCantidadesUsadas(Object.fromEntries(lineas.map((linea) => [linea.insumo.id, String(linea.necesario)])));
      setErrorPreparacion('');
      setPreparacion(pedido);
      return;
    }
    if (estado === 'entregado') {
      setFechaEntregaReal(hoyISO());
      setErrorEntrega('');
      setEntrega(pedido);
      return;
    }
    if (pedido.estado === 'entregado') {
      const { fecha_entrega_real: _fecha, ...sinEntrega } = pedido;
      void _fecha;
      await guardarPedidoDB({ ...sinEntrega, estado });
    } else await cambiarEstadoPedidoDB(pedido.id, estado);
    refrescarDesdeCache();
  };

  const lineasPreparacion = preparacion
    ? calcularListaCompras([{ ...preparacion, stock_descontado: false }], recetas, new Map(insumos.map((i) => [i.id, i])))
    : [];

  const confirmarPreparacion = async (descontar: boolean) => {
    if (!preparacion || guardandoPreparacion) return;
    const actual = leerCacheLocal().pedidos.find((p) => p.id === preparacion.id);
    if (!actual || actual.stock_descontado || actual.estado !== 'en_preparacion') {
      setErrorPreparacion('El pedido ya cambió. Cierra esta ventana y vuelve a revisarlo.');
      return;
    }
    const ajustes = lineasPreparacion.map((linea) => {
      const base = convertirAUnidadBase(1, linea.insumo.unidad);
      const cantidad = Number(cantidadesUsadas[linea.insumo.id]);
      return { linea, cantidad, base };
    });
    if (descontar && ajustes.some(({ linea, cantidad, base }) => !(cantidadesUsadas[linea.insumo.id] ?? '').trim() || !Number.isFinite(cantidad) || cantidad < 0 || cantidad > convertirAUnidadBase(Number(linea.insumo.stock_actual) || 0, linea.insumo.unidad).valor || base.base !== linea.unidadBase)) {
      setErrorPreparacion('Revisa las cantidades: no pueden ser negativas ni superar lo que figura en casa. Puedes poner 0 o actualizar el ingrediente antes.');
      return;
    }
    setGuardandoPreparacion(true);
    try {
      if (descontar) {
        await registrarPreparacionDB(actual.id, ajustes.map(({ linea, cantidad }) => ({ id: linea.insumo.id, cantidadBase: cantidad, stockEsperado: linea.enCasa, unidadBase: linea.unidadBase })));
      } else await guardarPedidoDB({ ...actual, estado: 'listo' });
      refrescarDesdeCache();
      setPreparacion(null);
      avisar(descontar ? 'Pedido listo e ingredientes actualizados.' : 'Pedido listo. No se descontaron ingredientes.');
    } catch (error) { setErrorPreparacion(error instanceof Error ? error.message : 'No se pudo terminar. Revisa la conexión e inténtalo de nuevo.'); }
    finally { setGuardandoPreparacion(false); }
  };

  const marcarPedidoPagado = async (pedido: Pedido, monto: number, fecha: string, corregirId?: string) => {
    if (corregirId) {
      await guardarPedidoDB({ ...pedido, ...corregirAbono(pedido, corregirId, monto, fecha, hoyISO()) });
      refrescarDesdeCache();
      avisar(`Abono de ${pedido.cliente_nombre} corregido.`);
      return;
    }
    const seña_pagada = sumarAbono(Number(pedido.precio_venta_total) || 0, Number(pedido.seña_pagada) || 0, monto);
    const historial_abonos = actualizarHistorialAbonos(pedido.historial_abonos, Number(pedido.seña_pagada) || 0, seña_pagada, fecha, crypto.randomUUID(), 'abono');
    await guardarPedidoDB({ ...pedido, seña_pagada, historial_abonos });
    refrescarDesdeCache();
    avisar(`Abono de ${pedido.cliente_nombre} registrado.`);
  };

  const eliminarPedido = async (id: string) => {
    await eliminarPedidoDB(id);
    refrescarDesdeCache();
    avisar('Pedido eliminado.');
  };

  const nuevoPedido = (recetaId?: string) => {
    if (recetas.length === 0) {
      setFormReceta({});
      return;
    }
    setFormPedido({ recetaId });
  };

  /* --------------------------------- Ventas -------------------------------- */

  const guardarVentasLote = async (nuevas: Array<Omit<Venta, 'id'>>) => {
    await guardarVentasLoteDB(nuevas);
    refrescarDesdeCache();
    avisar(
      nuevas.length === 1
        ? `Venta anotada (${nuevas[0].producto_nombre}).`
        : `${nuevas.length} ventas anotadas.`
    );
  };

  const guardarVenta = async (venta: Venta) => {
    await guardarVentaDB(venta);
    refrescarDesdeCache();
    avisar('Venta actualizada.');
  };

  const eliminarVenta = async (id: string) => {
    await eliminarVentaDB(id);
    refrescarDesdeCache();
    avisar('Venta eliminada.');
  };

  /* --------------------------------- Compras ------------------------------- */

  const anotarCompraDesdeLista = (items: ItemCompra[], nombresNuevos: string[]) => {
    setFormCompra({
      desdeLista: true,
      lineas: [...items.map((it) =>
        lineaDesdeInsumo(it.insumo, paquetesParaFaltante(it.insumo, it.faltante))
      ), ...nombresNuevos.map((nombre) => ({ ...lineaNueva(), nombreNuevo: nombre }))],
    });
  };

  const guardarCompra = async (datos: CompraParaGuardar) => {
    const estado = new Map<string, Insumo>(leerCacheLocal().insumos.map((i) => [i.id, i]));
    const tocados = new Set<string>();

    // 1. Si se está editando, deshacer lo que la versión anterior sumó en casa
    const anterior = datos.id ? compras.find((c) => c.id === datos.id) : undefined;
    for (const it of anterior?.items || []) {
      const ins = estado.get(it.insumo_id);
      if (!ins) continue;
      estado.set(ins.id, aplicarCompraAInsumo(ins, it, -1, false));
      tocados.add(ins.id);
    }

    // 2. Crear lo nuevo y sumar cada línea a lo que hay en casa
    const items: CompraItem[] = [];
    for (const linea of datos.lineas) {
      let ins = linea.insumoId ? estado.get(linea.insumoId) : undefined;
      const esNuevo = !ins && Boolean(linea.nuevo);
      if (!ins && linea.nuevo) {
        ins = await guardarInsumoDB({
          nombre: linea.nuevo.nombre,
          tipo: linea.nuevo.tipo,
          categoria: linea.nuevo.tipo === 'empaque' ? 'Envases' : 'Ingredientes',
          precio_compra: 0,
          cantidad_paquete: linea.cantidadPaquete,
          unidad: linea.unidad,
          stock_actual: 0,
          stock_minimo: 0,
          proveedor: datos.lugar.trim(),
          notas: '',
        });
      }
      if (!ins) continue;
      const item: CompraItem = {
        insumo_id: ins.id,
        nombre: ins.nombre,
        paquetes: linea.paquetes,
        cantidad_paquete: linea.cantidadPaquete,
        unidad: linea.unidad,
        total: linea.total,
      };
      // Un insumo recién creado siempre toma el precio de esta compra
      estado.set(ins.id, aplicarCompraAInsumo(ins, item, 1, datos.actualizarPrecios || esNuevo));
      tocados.add(ins.id);
      items.push(item);
    }

    for (const id of tocados) {
      const ins = estado.get(id);
      if (ins) await guardarInsumoDB(ins);
    }

    await guardarCompraDB({
      id: datos.id,
      created_at: datos.created_at,
      fecha: datos.fecha,
      lugar: datos.lugar,
      notas: datos.notas,
      items,
      actualizo_precios: datos.actualizarPrecios,
    });
    if (formCompra?.desdeLista) quitarCompradosDeLista(items.map((item) => item.nombre));
    refrescarDesdeCache();
    avisar(
      datos.id
        ? 'Compra actualizada.'
        : datos.actualizarPrecios
          ? 'Compra anotada. Tus precios y lo que tienes en casa se actualizaron.'
          : 'Compra anotada. Se sumó a lo que tienes en casa.'
    );
  };

  const eliminarCompra = async (compra: Compra) => {
    const estado = new Map<string, Insumo>(leerCacheLocal().insumos.map((i) => [i.id, i]));
    for (const it of compra.items) {
      const ins = estado.get(it.insumo_id);
      if (!ins) continue;
      const actualizado = aplicarCompraAInsumo(ins, it, -1, false);
      estado.set(ins.id, actualizado);
      await guardarInsumoDB(actualizado);
    }
    await eliminarCompraDB(compra.id);
    refrescarDesdeCache();
    avisar('Compra eliminada.');
  };

  return (
    <div className="min-h-[100dvh] pb-24 lg:pb-14">
      {preparacion && <Sheet titulo="Ingredientes usados" subtitulo="Revisa cuánto usaste antes de descontarlo de lo que hay en casa." ancho="sm" onClose={() => { if (!guardandoPreparacion) setPreparacion(null); }} pie={<div className="space-y-2"><button type="button" disabled={guardandoPreparacion || lineasPreparacion.length === 0} className="btn btn-primary w-full" onClick={() => confirmarPreparacion(true)}>Descontar y marcar listo</button><button type="button" disabled={guardandoPreparacion} className="btn btn-secondary w-full" onClick={() => confirmarPreparacion(false)}>Marcar listo sin descontar</button></div>}>
        <p className="mb-3 text-sm text-ink-soft">Puedes cambiar cada cantidad o poner 0. Para descontar se necesita conexión y sincronización al día. Al marcar listo, el pedido dejará de aparecer en la lista de compras.</p>
        {preparacion.costo_incompleto && <p className="mb-3 text-sm text-bad">La receta tiene datos incompletos: revisa también sus ingredientes antes de descontar.</p>}
        {lineasPreparacion.length === 0 && <p className="text-sm text-ink-soft">No hay cantidades disponibles para descontar.</p>}
        <div className="space-y-3">{lineasPreparacion.map((linea) => <Campo key={linea.insumo.id} etiqueta={`${linea.insumo.nombre} (${linea.unidadBase})`} ayuda={`En casa: ${linea.enCasa} ${linea.unidadBase}`}><input className="input" inputMode="decimal" aria-label={`Cantidad usada de ${linea.insumo.nombre}`} value={cantidadesUsadas[linea.insumo.id] ?? ''} onChange={(e) => setCantidadesUsadas((prev) => ({ ...prev, [linea.insumo.id]: normalizarDecimal(e.target.value) }))} /></Campo>)}</div>
        {errorPreparacion && <p role="alert" className="mt-3 text-sm text-bad">{errorPreparacion}</p>}
      </Sheet>}
      {entrega && <Sheet titulo="Fecha de entrega" subtitulo={`¿Cuándo entregaste el pedido de ${entrega.cliente_nombre}?`} ancho="sm" onClose={() => { if (!guardandoEntrega) setEntrega(null); }} pie={<button type="button" className="btn btn-primary w-full" disabled={!fechaEntregaReal || guardandoEntrega} onClick={async () => {
        if (guardandoEntrega) return;
        setGuardandoEntrega(true);
        try { await guardarPedidoDB({ ...entrega, estado: 'entregado', fecha_entrega_real: fechaEntregaReal }); refrescarDesdeCache(); setEntrega(null); avisar(`Entregado a ${entrega.cliente_nombre}.`); }
        catch { setErrorEntrega('No se pudo guardar la entrega. Inténtalo de nuevo.'); }
        finally { setGuardandoEntrega(false); }
      }}>{guardandoEntrega ? 'Guardando…' : 'Confirmar entrega'}</button>}><Campo etiqueta="Fecha en que se entregó"><input type="date" className="input" value={fechaEntregaReal} onChange={(e) => setFechaEntregaReal(e.target.value)} /></Campo>{ventas.some((v) => v.receta_id && v.receta_id === entrega.receta_id && v.fecha === fechaEntregaReal) && <p className="mt-3 text-sm text-bad">Ya hay una venta de este producto en esta fecha. Revisa si corresponde a este pedido para evitar contarlo dos veces.</p>}{errorEntrega && <p role="alert" className="mt-3 text-sm text-bad">{errorEntrega}</p>}</Sheet>}

      {/* Barra superior */}
      <header className="sticky top-0 z-30 border-b border-line/80 bg-paper/90 backdrop-blur-md">
        <div aria-hidden="true" className="bg-pastel h-[3px]" />
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:h-16 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => irA('inicio')}
              className="group flex shrink-0 cursor-pointer items-center gap-2.5 rounded-xl py-1 pr-1 transition-transform duration-150 active:scale-[0.98]"
              aria-label="Chefcita, ir al inicio"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand text-white shadow-[0_3px_10px_rgba(141,83,107,0.28)] transition-transform duration-200 group-hover:scale-105 sm:h-9 sm:w-9">
                <Cookie size={18} weight="fill" />
              </span>
              <span className="font-display text-brand text-xl font-bold tracking-tight sm:text-2xl">
                Chefcita
              </span>
            </button>
            <span className="text-line-strong lg:hidden" aria-hidden="true">
              /
            </span>
            <span className="truncate text-sm font-semibold text-ink-soft lg:hidden">
              {etiquetaVistaActual}
            </span>
          </div>

          <nav
            className="hidden items-center gap-1 rounded-2xl bg-sunken/85 p-1 ring-1 ring-inset ring-line lg:flex"
            aria-label="Principal"
          >
            {NAVEGACION.map((item) => {
              const Icono = item.icono;
              const activo = vista === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={activo ? 'page' : undefined}
                  onClick={() => irA(item.id)}
                  className={`flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-[0.9375rem] xl:gap-2 xl:px-3.5 font-semibold transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                    activo
                      ? 'bg-surface text-berry-dark shadow-[0_1px_4px_rgba(54,32,41,0.1)]'
                      : 'text-ink-soft hover:bg-surface/55 hover:text-ink'
                  }`}
                >
                  <Icono size={19} weight={activo ? 'fill' : 'regular'} />
                  <span>{item.etiqueta}</span>
                  {item.id === 'pedidos' && porEntregar > 0 && (
                    <span className="num rounded-full bg-brand px-1.5 py-0.25 text-xs text-white">
                      {porEntregar}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setFormVentasLote({})}
            className="btn btn-primary btn-sm hidden shrink-0 lg:inline-flex"
          >
            <Plus size={16} weight="bold" />
            <span className="xl:hidden">Venta</span>
            <span className="hidden xl:inline">Anotar venta</span>
          </button>
        </div>
      </header>
      {pendienteNube && <div role="status" className="bg-amber-50 px-4 py-2 text-center text-sm text-amber-900">Hay cambios guardados en este dispositivo pendientes de sincronizar.</div>}

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-9">
        {!cargado ? (
          <div className="space-y-6" aria-busy="true" aria-label="Cargando">
            <div className="h-9 w-56 animate-pulse rounded-xl bg-sunken" />
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="h-48 animate-pulse rounded-[22px] bg-sunken/70 lg:col-span-7" />
              <div className="h-48 animate-pulse rounded-[22px] bg-sunken/60 lg:col-span-5" />
            </div>
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="h-44 animate-pulse rounded-2xl bg-sunken/65 lg:col-span-7" />
              <div className="h-44 animate-pulse rounded-2xl bg-sunken/55 lg:col-span-5" />
            </div>
          </div>
        ) : (
          <>
            {vista === 'inicio' && (
              <InicioView
                insumos={insumos}
                recetas={recetas}
                pedidos={pedidos}
                ventas={ventas}
                compras={compras}
                resumenes={resumenes}
                insumosMap={insumosMap}
                onNuevoInsumo={() => setFormInsumo({ tipo: 'ingrediente' })}
                onNuevoProducto={() => setFormReceta({})}
                onNuevoPedido={() => nuevoPedido()}
                onNuevaVenta={(fecha, recetaId) => setFormVentasLote({ fecha, recetaId })}
                onVerVentas={() => irA('ventas')}
                onVerPedidos={() => irA('pedidos')}
                onVerCobros={() => { irA('pedidos'); setPestanaPedidos('cobros'); }}
                onVerGastos={() => irA('compras')}
                onVerEntregados={() => {
                  irA('pedidos');
                  setPestanaPedidos('entregados');
                }}
                onVerCompras={() => {
                  irA('pedidos');
                  setPestanaPedidos('compras');
                }}
                onVerProductosRevisar={() => {
                  irA('productos');
                  setFiltroProductos('revisar');
                }}
                onAbrirProducto={abrirProducto}
                onEditarPedido={(pedido) => setFormPedido({ pedido })}
                onEditarVenta={(venta) => setFormVentaEditar(venta)}
                onCambiarEstadoPedido={cambiarEstadoPedido}
                onMarcarPagado={marcarPedidoPagado}
              />
            )}

            {vista === 'ventas' && (
              <VentasView
                ventas={ventas}
                pedidos={pedidos}
                onNuevaVenta={(fecha) => setFormVentasLote({ fecha })}
                onEditarVenta={(venta) => setFormVentaEditar(venta)}
              />
            )}

            {vista === 'pedidos' && (
              <PedidosView
                key={pestanaPedidos}
                pedidos={pedidos}
                recetas={recetas}
                insumosMap={insumosMap}
                pestanaInicial={pestanaPedidos}
                onNuevo={() => nuevoPedido()}
                onEditar={(pedido) => setFormPedido({ pedido })}
                onCambiarEstado={cambiarEstadoPedido}
                onMarcarPagado={marcarPedidoPagado}
                onCrearProducto={() => setFormReceta({})}
                onAnotarCompra={anotarCompraDesdeLista}
              />
            )}

            {vista === 'productos' &&
              (productoAbierto ? (
                <RecipeDetailView
                  key={productoAbierto.id}
                  receta={productoAbierto}
                  insumosMap={insumosMap}
                  recetas={recetas}
                  onVolver={() => setProductoAbiertoId(null)}
                  onAbrirReceta={abrirProducto}
                  onActualizarPrecios={actualizarPrecio}
                  onEditarReceta={(receta) => setFormReceta({ receta })}
                  onDuplicarReceta={(receta) => setFormReceta({ receta, duplicando: true })}
                  onEliminarReceta={eliminarReceta}
                  onNuevoPedido={(receta) => nuevoPedido(receta.id)}
                  onRegistrarVenta={(receta) => setFormVentasLote({ recetaId: receta.id })}
                />
              ) : (
                <ProductosView
                  key={filtroProductos}
                  recetas={recetas}
                  resumenes={resumenes}
                  filtroInicial={filtroProductos}
                  onAbrir={abrirProducto}
                  onNuevo={() => setFormReceta({})}
                  onRegistrarVenta={(receta) => setFormVentasLote({ recetaId: receta.id })}
                />
              ))}

            {vista === 'ingredientes' && (
              <InsumosView
                insumos={insumos}
                recetas={recetas}
                onNuevo={(tipo) => setFormInsumo({ tipo })}
                onEditar={(insumo) => setFormInsumo({ insumo })}
                onAnotarCompra={() => setFormCompra({})}
              />
            )}

            {vista === 'compras' && (
              <ComprasView
                compras={compras}
                onNueva={() => setFormCompra({})}
                onEditar={(compra) => setFormCompra({ compra })}
              />
            )}
          </>
        )}
      </main>

      {/* Barra inferior fija en celular y tablet con botón central de venta */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(54,32,41,0.06)] backdrop-blur-md lg:hidden"
        aria-label="Principal"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-end px-2 pb-1.5 pt-1.5">
          {(
            [
              { id: 'inicio' as Vista, etiqueta: 'Inicio', icono: House },
              { id: 'pedidos' as Vista, etiqueta: 'Pedidos', icono: ClipboardText },
            ] as const
          ).map((item) => {
            const Icono = item.icono;
            const activo = vista === item.id && !menuMas;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={activo ? 'page' : undefined}
                onClick={() => irA(item.id)}
                className={`relative flex min-h-[52px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[11px] font-semibold transition-[background-color,color,transform] duration-150 active:scale-95 ${
                  activo ? 'bg-berry-soft/85 text-berry-dark' : 'text-ink-soft'
                }`}
              >
                <span className="relative flex h-6 w-8 items-center justify-center">
                  <Icono size={21} weight={activo ? 'fill' : 'regular'} />
                  {item.id === 'pedidos' && porEntregar > 0 && (
                    <span className="num absolute -right-1.5 -top-1 min-w-[17px] rounded-full bg-brand px-1 text-center text-[10px] leading-[17px] text-white">
                      {porEntregar}
                    </span>
                  )}
                </span>
                <span className="max-w-full truncate">{item.etiqueta}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setMenuMas(false);
              setFormVentasLote({});
            }}
            aria-label="Anotar venta"
            className="flex cursor-pointer flex-col items-center justify-end gap-0.5 pb-1 transition-transform duration-150 active:scale-95"
          >
            <span className="-mt-5 flex h-[50px] w-[50px] items-center justify-center rounded-full bg-brand text-white ring-4 ring-surface shadow-[0_6px_18px_rgba(141,83,107,0.38)]">
              <Plus size={24} weight="bold" />
            </span>
            <span className="text-[11px] font-bold text-berry-dark">Vender</span>
          </button>

          <button
            type="button"
            aria-current={vista === 'productos' && !menuMas ? 'page' : undefined}
            onClick={() => irA('productos')}
            className={`relative flex min-h-[52px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[11px] font-semibold transition-[background-color,color,transform] duration-150 active:scale-95 ${
              vista === 'productos' && !menuMas ? 'bg-berry-soft/85 text-berry-dark' : 'text-ink-soft'
            }`}
          >
            <span className="relative flex h-6 w-8 items-center justify-center">
              <Cookie size={21} weight={vista === 'productos' && !menuMas ? 'fill' : 'regular'} />
            </span>
            <span className="max-w-full truncate">Productos</span>
          </button>

          <button
            type="button"
            aria-expanded={menuMas}
            onClick={() => setMenuMas((v) => !v)}
            className={`relative flex min-h-[52px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[11px] font-semibold transition-[background-color,color,transform] duration-150 active:scale-95 ${
              menuMas || vista === 'ventas' || vista === 'ingredientes' || vista === 'compras'
                ? 'bg-berry-soft/85 text-berry-dark'
                : 'text-ink-soft'
            }`}
          >
            <span className="relative flex h-6 w-8 items-center justify-center">
              <DotsThree size={24} weight="bold" />
              {insumosSinPrecio > 0 && (
                <span
                  className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-warn ring-2 ring-surface"
                  aria-hidden="true"
                />
              )}
            </span>
            <span className="max-w-full truncate">Más</span>
          </button>
        </div>
      </nav>

      {/* Menú "Más" para móvil y tablet */}
      {menuMas && (
        <Sheet titulo="Más" onClose={() => setMenuMas(false)} ancho="sm">
          <div className="space-y-4">
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => irA('ventas')}
                className={`card card-interactive flex w-full cursor-pointer items-center gap-3.5 p-4 text-left ${
                  vista === 'ventas' ? 'border-berry bg-berry-soft/45' : ''
                }`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-berry-soft text-berry">
                  <Storefront size={20} weight="duotone" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-ink">Ventas diarias</div>
                  <div className="num text-sm text-ink-soft">
                    {vendidoHoy > 0 ? `Hoy: ${formatearMoneda(vendidoHoy)}` : 'Historial y resumen por día'}
                  </div>
                </div>
                <CaretRight size={16} weight="bold" className="shrink-0 text-ink-soft" />
              </button>

              <button
                type="button"
                onClick={() => irA('ingredientes')}
                className={`card card-interactive flex w-full cursor-pointer items-center gap-3.5 p-4 text-left ${
                  vista === 'ingredientes' ? 'border-berry bg-berry-soft/45' : ''
                }`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-lila-soft text-lila-ink">
                  <Basket size={20} weight="duotone" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-ink">Ingredientes y envases</span>
                    {insumosSinPrecio > 0 && (
                      <Etiqueta tono="warn">{insumosSinPrecio} sin precio</Etiqueta>
                    )}
                  </div>
                  <div className="num text-sm text-ink-soft">
                    {insumos.length} {insumos.length === 1 ? 'insumo' : 'insumos'}
                  </div>
                </div>
                <CaretRight size={16} weight="bold" className="shrink-0 text-ink-soft" />
              </button>

              <button
                type="button"
                onClick={() => irA('compras')}
                className={`card card-interactive flex w-full cursor-pointer items-center gap-3.5 p-4 text-left ${
                  vista === 'compras' ? 'border-berry bg-berry-soft/45' : ''
                }`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-berry-soft text-berry">
                  <ShoppingCart size={20} weight="duotone" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-ink">Compras</div>
                  <div className="num text-sm text-ink-soft">
                    {gastadoMes > 0
                      ? `Este mes: ${formatearMoneda(gastadoMes)}`
                      : 'Lo que compras para tus dulces'}
                  </div>
                </div>
                <CaretRight size={16} weight="bold" className="shrink-0 text-ink-soft" />
              </button>
            </div>

            <div className="border-t border-line pt-4">
              <div className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-ink-soft">
                Acciones rápidas
              </div>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMenuMas(false);
                    setFormCompra({});
                  }}
                  className="btn btn-secondary w-full justify-start"
                >
                  <Plus size={17} weight="bold" className="text-berry" />
                  Anotar compra
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuMas(false);
                    nuevoPedido();
                  }}
                  className="btn btn-secondary w-full justify-start"
                >
                  <Plus size={17} weight="bold" className="text-berry" />
                  Nuevo pedido
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuMas(false);
                    setFormReceta({});
                  }}
                  className="btn btn-secondary w-full justify-start"
                >
                  <Plus size={17} weight="bold" className="text-berry" />
                  Nuevo producto
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuMas(false);
                    setFormInsumo({ tipo: 'ingrediente' });
                  }}
                  className="btn btn-secondary w-full justify-start"
                >
                  <Plus size={17} weight="bold" className="text-berry" />
                  Nuevo ingrediente
                </button>
              </div>
            </div>
          </div>
        </Sheet>
      )}

      {/* Aviso de confirmación */}
      {aviso && (
        <div
          role="status"
          className="anim-sheet fixed inset-x-4 bottom-[88px] z-[60] mx-auto flex max-w-sm items-center gap-2.5 rounded-2xl border border-white/10 bg-ink px-4 py-3 text-[0.9375rem] font-medium text-white shadow-[0_12px_32px_rgba(54,32,41,0.32)] lg:bottom-8"
        >
          <CheckCircle size={20} weight="fill" className="shrink-0 text-[#7ddba6]" />
          {aviso}
        </div>
      )}

      {/* Formularios */}
      {formInsumo && (
        <InsumoFormSheet
          insumoInicial={formInsumo.insumo}
          tipoInicial={formInsumo.tipo}
          productosQueLoUsan={
            formInsumo.insumo
              ? recetas.filter((r) => r.items.some((it) => it.insumo_id === formInsumo.insumo!.id))
                  .length
              : 0
          }
          onClose={() => setFormInsumo(null)}
          onGuardar={guardarInsumo}
          onEliminar={eliminarInsumo}
        />
      )}

      {formReceta && (
        <RecipeFormModal
          recetaInicial={formReceta.receta}
          duplicando={formReceta.duplicando}
          insumos={insumos}
          recetas={recetas}
          onClose={() => setFormReceta(null)}
          onCrearInsumoRapido={guardarInsumo}
          onSave={guardarReceta}
        />
      )}

      {formPedido && (
        <PedidoFormSheet
          pedidoInicial={formPedido.pedido}
          recetaInicialId={formPedido.recetaId}
          recetas={recetas}
          insumosMap={insumosMap}
          onClose={() => setFormPedido(null)}
          onGuardar={guardarPedido}
          onEliminar={eliminarPedido}
        />
      )}

      {formVentasLote && (
        <RegistrarVentasSheet
          fechaInicial={formVentasLote.fecha}
          recetaInicialId={formVentasLote.recetaId}
          recetas={recetas}
          pedidos={pedidos}
          insumosMap={insumosMap}
          onGuardarPrecio={async (receta, precio, modo) => {
            const porPack = Math.max(1, receta.unidades_por_pack);
            const precioPack = modo === 'pack' ? precio : (receta.precio_venta_pack || precio * porPack);
            const precioUnidad = modo === 'unidad' ? precio : (receta.precio_venta_unidad || Math.round(precio / porPack));
            await actualizarPrecio(receta.id, { precio_venta_pack: precioPack, precio_venta_unidad: precioUnidad, precio_venta_lote: Math.round(precioPack * receta.rendimiento_cantidad / porPack) });
          }}
          onClose={() => setFormVentasLote(null)}
          onGuardarLote={guardarVentasLote}
        />
      )}

      {formCompra && (
        <CompraFormSheet
          compraInicial={formCompra.compra}
          lineasIniciales={formCompra.lineas}
          insumos={insumos}
          lugaresConocidos={lugaresConocidos}
          onClose={() => setFormCompra(null)}
          onGuardar={guardarCompra}
          onEliminar={eliminarCompra}
        />
      )}

      {formVentaEditar && (
        <EditarVentaSheet
          venta={formVentaEditar}
          recetas={recetas}
          insumosMap={insumosMap}
          onClose={() => setFormVentaEditar(null)}
          onGuardar={guardarVenta}
          onEliminar={eliminarVenta}
        />
      )}
    </div>
  );
}
