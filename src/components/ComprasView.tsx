'use client';

import { normalizarDecimal } from '@/lib/decimal';

import React, { useMemo, useState } from 'react';
import { Compra, CompraItem, Insumo, TipoInsumo, UnidadMedida } from '@/lib/types';
import {
  formatearCantidad,
  formatearFechaVenta,
  formatearMesAnio,
  formatearMoneda,
  hoyISO,
  sumarDiasISO,
  unidadesCompatibles,
  NOMBRE_UNIDAD,
} from '@/lib/costing';
import {
  AvisoFaltaCompletar,
  Campo,
  CampoDinero,
  Confirmar,
  EncabezadoVista,
  Etiqueta,
  useConfirmarSalida,
  Sheet,
  Vacio,
  mostrarPrimerError,
} from './ui';
import { CaretRight, Minus, Plus, ShoppingCart, Trash } from '@phosphor-icons/react';

const UNIDADES: UnidadMedida[] = ['g', 'kg', 'ml', 'l', 'u', 'cm'];

/** Una línea del formulario. Si `nuevo` es verdadero, el insumo se crea al guardar. */
export interface LineaCompraDraft {
  tempId: string;
  insumoId: string | null;
  nuevo: boolean;
  nombreNuevo: string;
  tipoNuevo: TipoInsumo;
  paquetes: string;
  cantidadPaquete: string;
  unidad: UnidadMedida;
  total: string;
}

export function lineaDesdeInsumo(insumo: Insumo, paquetes = 1): LineaCompraDraft {
  const precio = Number(insumo.precio_compra) || 0;
  return {
    tempId: crypto.randomUUID(),
    insumoId: insumo.id,
    nuevo: false,
    nombreNuevo: '',
    tipoNuevo: insumo.tipo,
    paquetes: String(paquetes),
    cantidadPaquete: String(insumo.cantidad_paquete || 1),
    unidad: insumo.unidad,
    total: precio > 0 ? String(Math.round(precio * paquetes)) : '',
  };
}

export function lineaNueva(): LineaCompraDraft {
  return {
    tempId: crypto.randomUUID(),
    insumoId: null,
    nuevo: true,
    nombreNuevo: '',
    tipoNuevo: 'ingrediente',
    paquetes: '1',
    cantidadPaquete: '',
    unidad: 'g',
    total: '',
  };
}

function lineaDesdeItem(item: CompraItem): LineaCompraDraft {
  return {
    tempId: crypto.randomUUID(),
    insumoId: item.insumo_id,
    nuevo: false,
    nombreNuevo: '',
    tipoNuevo: 'ingrediente',
    paquetes: String(item.paquetes),
    cantidadPaquete: String(item.cantidad_paquete),
    unidad: item.unidad,
    total: String(item.total),
  };
}

function numeroCorto(n: number): string {
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

/* -------------------------------------------------------------------------- */
/* Una línea del formulario de compra                                         */
/* -------------------------------------------------------------------------- */

function LineaCompraEditor({
  linea,
  insumo,
  mostrarErrores,
  onChange,
  onQuitar,
}: {
  linea: LineaCompraDraft;
  insumo: Insumo | undefined;
  mostrarErrores: boolean;
  onChange: (cambios: Partial<LineaCompraDraft>) => void;
  onQuitar: () => void;
}) {
  const paquetes = Number(linea.paquetes) || 0;
  const total = Number(linea.total) || 0;
  const precioAnterior = insumo ? Number(insumo.precio_compra) || 0 : 0;
  const precioNuevo = paquetes > 0 ? Math.round(total / paquetes) : 0;
  const mismoPaquete =
    insumo &&
    Number(linea.cantidadPaquete) === Number(insumo.cantidad_paquete) &&
    linea.unidad === insumo.unidad;
  const diferencia =
    mismoPaquete && precioAnterior > 0 && precioNuevo > 0
      ? Math.round(((precioNuevo - precioAnterior) / precioAnterior) * 100)
      : null;
  const unidades = linea.nuevo ? UNIDADES : insumo ? unidadesCompatibles(insumo.unidad) : [linea.unidad];
  const nombre = linea.nuevo ? linea.nombreNuevo : insumo?.nombre || 'Insumo eliminado';

  const errNombre = mostrarErrores && linea.nuevo && !linea.nombreNuevo.trim();
  const errPaquete = mostrarErrores && !(Number(linea.cantidadPaquete) > 0);
  const errTotal = mostrarErrores && linea.total === '';

  return (
    <div className="rounded-2xl border border-line bg-paper p-3.5 sm:p-4">
      <div className="flex items-start justify-between gap-3">
        {linea.nuevo ? (
          <div className="min-w-0 flex-1 space-y-2.5">
            <input
              type="text"
              autoFocus
              placeholder="Nombre (ej: Eritritol, Caja x6)"
              aria-label="Nombre del insumo nuevo"
              value={linea.nombreNuevo}
              onChange={(e) => onChange({ nombreNuevo: e.target.value })}
              className={`input ${errNombre ? 'input-error' : ''}`}
            />
            <div className="flex gap-2" role="radiogroup" aria-label="Tipo">
              {(
                [
                  { id: 'ingrediente', t: 'Ingrediente' },
                  { id: 'empaque', t: 'Envase' },
                ] as const
              ).map((op) => (
                <button
                  key={op.id}
                  type="button"
                  role="radio"
                  aria-checked={linea.tipoNuevo === op.id}
                  onClick={() =>
                    onChange({
                      tipoNuevo: op.id,
                      unidad: op.id === 'empaque' ? 'u' : linea.unidad === 'u' ? 'g' : linea.unidad,
                    })
                  }
                  className={`btn btn-sm ${
                    linea.tipoNuevo === op.id ? 'bg-berry-soft text-berry-dark' : 'btn-secondary'
                  }`}
                >
                  {op.t}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="min-w-0 flex-1">
            <div className="truncate font-bold text-ink">{nombre}</div>
            {insumo && precioAnterior > 0 && (
              <div className="num text-sm text-ink-soft">
                Antes pagabas {formatearMoneda(precioAnterior)} por{' '}
                {formatearCantidad(insumo.cantidad_paquete, insumo.unidad)}
              </div>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={onQuitar}
          aria-label={`Quitar ${nombre || 'línea'}`}
          className="-mr-1.5 -mt-1 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-soft hover:bg-bad-soft hover:text-bad"
        >
          <Trash size={18} />
        </button>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-[auto_1fr]">
        <div>
          <span className="mb-1 block text-sm font-semibold text-ink-soft">Paquetes</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Uno menos"
              disabled={paquetes <= 1}
              onClick={() => onChange({ paquetes: String(Math.max(1, paquetes - 1)) })}
              className="btn btn-secondary h-12 w-12 px-0"
            >
              <Minus size={16} weight="bold" />
            </button>
            <input
              type="text"
              inputMode="decimal"
              min={1}
              aria-label="Cantidad de paquetes"
              value={linea.paquetes}
              onChange={(e) => onChange({ paquetes: normalizarDecimal(e.target.value) })}
              className="input num w-16 text-center font-bold"
            />
            <button
              type="button"
              aria-label="Uno más"
              onClick={() => onChange({ paquetes: String(paquetes + 1) })}
              className="btn btn-secondary h-12 w-12 px-0"
            >
              <Plus size={16} weight="bold" />
            </button>
          </div>
        </div>
        <div>
          <span className="mb-1 block text-sm font-semibold text-ink-soft">Cada uno trae</span>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder="500"
              aria-label="Cuánto trae cada paquete"
              value={linea.cantidadPaquete}
              onChange={(e) => onChange({ cantidadPaquete: normalizarDecimal(e.target.value) })}
              className={`input num w-24 font-semibold ${errPaquete ? 'input-error' : ''}`}
            />
            {unidades.length > 1 ? (
              <select
                value={linea.unidad}
                aria-label="Unidad"
                onChange={(e) => onChange({ unidad: e.target.value as UnidadMedida })}
                className="input min-w-0 flex-1"
              >
                {unidades.map((u) => (
                  <option key={u} value={u}>
                    {NOMBRE_UNIDAD[u]}
                  </option>
                ))}
              </select>
            ) : (
              <span className="self-center text-[0.9375rem] text-ink-soft">
                {NOMBRE_UNIDAD[linea.unidad]}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3">
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink-soft">
            Pagaste en total{paquetes > 1 ? ` por los ${numeroCorto(paquetes)}` : ''}
          </span>
          <CampoDinero
            value={linea.total}
            onChange={(v) => onChange({ total: v })}
            placeholder="0"
            className={errTotal ? 'input-error' : ''}
          />
        </label>
        {paquetes > 1 && total > 0 && (
          <p className="num mt-1.5 text-sm text-ink-soft">{formatearMoneda(precioNuevo)} cada paquete</p>
        )}
        {diferencia !== null && diferencia !== 0 && (
          <p
            className={`num mt-1.5 text-sm font-semibold ${diferencia > 0 ? 'text-warn' : 'text-ok'}`}
          >
            {diferencia > 0 ? `Subió ${diferencia}%` : `Bajó ${Math.abs(diferencia)}%`} desde la última vez
          </p>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Hoja para anotar o editar una compra                                       */
/* -------------------------------------------------------------------------- */

export interface CompraParaGuardar {
  id?: string;
  created_at?: string;
  fecha: string;
  lugar: string;
  notas: string;
  actualizarPrecios: boolean;
  lineas: Array<{
    insumoId: string | null;
    nuevo?: { nombre: string; tipo: TipoInsumo };
    paquetes: number;
    cantidadPaquete: number;
    unidad: UnidadMedida;
    total: number;
  }>;
}

export function CompraFormSheet({
  compraInicial,
  lineasIniciales,
  insumos,
  lugaresConocidos,
  onClose,
  onGuardar,
  onEliminar,
}: {
  compraInicial?: Compra | null;
  lineasIniciales?: LineaCompraDraft[];
  insumos: Insumo[];
  lugaresConocidos: string[];
  onClose: () => void;
  onGuardar: (compra: CompraParaGuardar) => Promise<void>;
  onEliminar?: (compra: Compra) => Promise<void>;
}) {
  const insumosMap = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);
  const ordenados = useMemo(
    () => [...insumos].sort((a, b) => a.nombre.localeCompare(b.nombre)),
    [insumos]
  );

  const hoy = hoyISO();
  const ayer = sumarDiasISO(hoy, -1);
  const [fecha, setFecha] = useState(compraInicial?.fecha || hoy);
  const [lugar, setLugar] = useState(compraInicial?.lugar || '');
  const [notas, setNotas] = useState(compraInicial?.notas || '');
  const [actualizarPrecios, setActualizarPrecios] = useState(
    compraInicial ? compraInicial.actualizo_precios : true
  );
  const [lineas, setLineas] = useState<LineaCompraDraft[]>(() => {
    if (compraInicial) return compraInicial.items.map(lineaDesdeItem);
    if (lineasIniciales && lineasIniciales.length > 0) return lineasIniciales;
    return insumos.length === 0 ? [lineaNueva()] : [];
  });
  const [intento, setIntento] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState('');
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const cerrarConAviso = useConfirmarSalida(onClose, [fecha, lugar, notas, actualizarPrecios, lineas]);

  const yaAgregados = new Set(lineas.map((l) => l.insumoId).filter(Boolean));
  const disponibles = ordenados.filter((i) => !yaAgregados.has(i.id));
  const total = lineas.reduce((s, l) => s + (Number(l.total) || 0), 0);
  const lineaInvalida = (l: LineaCompraDraft) =>
    (l.nuevo && !l.nombreNuevo.trim()) ||
    (!l.nuevo && !insumosMap.has(l.insumoId || '')) ||
    !(Number(l.paquetes) > 0) ||
    !(Number(l.cantidadPaquete) > 0) ||
    l.total === '';
  const hayErrores = lineas.length === 0 || lineas.some(lineaInvalida);

  const cambiar = (tempId: string, cambios: Partial<LineaCompraDraft>) =>
    setLineas((prev) =>
      prev.map((l) => {
        if (l.tempId !== tempId) return l;
        const nueva = { ...l, ...cambios };
        // Si cambian los paquetes y el total venía calculado del precio anterior, se recalcula
        const ins = l.insumoId ? insumosMap.get(l.insumoId) : undefined;
        if (cambios.paquetes !== undefined && ins && Number(ins.precio_compra) > 0) {
          const antes = Math.round(Number(ins.precio_compra) * (Number(l.paquetes) || 0));
          if (l.total === '' || Number(l.total) === antes) {
            nueva.total = String(Math.round(Number(ins.precio_compra) * (Number(cambios.paquetes) || 0)));
          }
        }
        return nueva;
      })
    );

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setIntento(true);
    if (hayErrores) {
      mostrarPrimerError();
      return;
    }
    setErrorGuardar('');
    setGuardando(true);
    try {
      await onGuardar({
        id: compraInicial?.id,
        created_at: compraInicial?.created_at,
        fecha,
        lugar,
        notas,
        actualizarPrecios,
        lineas: lineas.map((l) => ({
          insumoId: l.nuevo ? null : l.insumoId,
          nuevo: l.nuevo ? { nombre: l.nombreNuevo.trim(), tipo: l.tipoNuevo } : undefined,
          paquetes: Number(l.paquetes) || 1,
          cantidadPaquete: Number(l.cantidadPaquete) || 1,
          unidad: l.unidad,
          total: Number(l.total) || 0,
        })),
      });
      onClose();
    } catch {
      setErrorGuardar('No se pudo guardar. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setGuardando(false);
    }
  };

  if (confirmarBorrado && compraInicial && onEliminar) {
    return (
      <Confirmar
        titulo="¿Eliminar esta compra?"
        detalle="Lo que sumó a tus ingredientes en casa se descuenta. Los precios quedan como están."
        onCancelar={() => setConfirmarBorrado(false)}
        onConfirmar={async () => {
          await onEliminar(compraInicial);
          onClose();
        }}
      />
    );
  }

  return (
    <Sheet
      titulo={compraInicial ? 'Editar compra' : 'Anotar compra'}
      subtitulo={
        compraInicial
          ? undefined
          : 'Lo que compres se suma a lo que tienes en casa y, si quieres, actualiza tus precios.'
      }
      ancho="lg"
      alta
      onClose={cerrarConAviso}
      pie={
        <div>
          {intento && hayErrores ? (
            <AvisoFaltaCompletar />
          ) : errorGuardar ? (
            <AvisoFaltaCompletar texto={errorGuardar} />
          ) : null}
          {lineas.length > 0 && (
            <div className="num mb-3 flex items-baseline justify-between gap-3 text-sm">
              <span className="text-ink-soft">
                {lineas.length} {lineas.length === 1 ? 'producto' : 'productos'}
              </span>
              <span className="font-display text-lg font-bold text-ink">
                Total {formatearMoneda(total)}
              </span>
            </div>
          )}
          <div className="flex items-center gap-3">
            {compraInicial && onEliminar && (
              <button
                type="button"
                onClick={() => setConfirmarBorrado(true)}
                aria-label="Eliminar compra"
                className="btn btn-secondary px-3 text-bad"
              >
                <Trash size={20} />
              </button>
            )}
            <button type="button" className="btn btn-secondary flex-1" onClick={cerrarConAviso}>
              Cancelar
            </button>
            <button
              type="submit"
              form="form-compra"
              disabled={guardando}
              className="btn btn-primary flex-1"
            >
              {guardando ? 'Guardando…' : compraInicial ? 'Guardar cambios' : 'Guardar compra'}
            </button>
          </div>
        </div>
      }
    >
      <form id="form-compra" onSubmit={guardar} className="space-y-6" noValidate>
        <div className="grid gap-5 sm:grid-cols-2">
          <Campo
            etiqueta="¿Cuándo?"
            ayuda={<span className="first-letter:uppercase">{formatearFechaVenta(fecha).larga}</span>}
          >
            <div className="flex flex-wrap items-center gap-2">
              {[
                { f: hoy, t: 'Hoy' },
                { f: ayer, t: 'Ayer' },
              ].map((op) => (
                <button
                  key={op.t}
                  type="button"
                  aria-pressed={fecha === op.f}
                  onClick={() => setFecha(op.f)}
                  className={`btn btn-sm ${fecha === op.f ? 'bg-berry-soft text-berry-dark' : 'btn-secondary'}`}
                >
                  {op.t}
                </button>
              ))}
              <input
                type="date"
                value={fecha}
                aria-label="Otra fecha"
                onChange={(e) => e.target.value && setFecha(e.target.value)}
                className="input min-w-[140px] flex-1 font-medium"
              />
            </div>
          </Campo>
          <Campo etiqueta="¿Dónde compraste? (opcional)">
            <input
              type="text"
              list="lugares-compra"
              placeholder="Ej: Lider, tienda de repostería"
              value={lugar}
              onChange={(e) => setLugar(e.target.value)}
              className="input"
            />
            <datalist id="lugares-compra">
              {lugaresConocidos.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </Campo>
        </div>

        <section className="space-y-3">
          <span className="label mb-0">¿Qué compraste?</span>
          {lineas.length === 0 && (
            <div
              data-error={intento ? 'true' : undefined}
              className={`rounded-2xl border border-dashed px-4 py-6 text-center text-sm ${
                intento ? 'border-bad bg-bad-soft/40 text-bad' : 'border-line-strong text-ink-soft'
              }`}
            >
              {intento
                ? 'Agrega al menos un ingrediente o envase.'
                : 'Elige de tu lista lo que compraste. Si es algo nuevo, créalo aquí mismo.'}
            </div>
          )}
          {lineas.map((l) => (
            <LineaCompraEditor
              key={l.tempId}
              linea={l}
              insumo={l.insumoId ? insumosMap.get(l.insumoId) : undefined}
              mostrarErrores={intento}
              onChange={(c) => cambiar(l.tempId, c)}
              onQuitar={() => setLineas((prev) => prev.filter((x) => x.tempId !== l.tempId))}
            />
          ))}

          <div className="flex flex-col gap-2 sm:flex-row">
            {disponibles.length > 0 && (
              <select
                value=""
                aria-label="Agregar algo de tu lista"
                onChange={(e) => {
                  const ins = insumosMap.get(e.target.value);
                  if (ins) setLineas((prev) => [...prev, lineaDesdeInsumo(ins)]);
                }}
                className="input flex-1 font-semibold text-berry"
              >
                <option value="">+ Agregar de mi lista</option>
                {(['ingrediente', 'empaque'] as const).map((tipo) => {
                  const grupo = disponibles.filter((i) => i.tipo === tipo);
                  return grupo.length > 0 ? (
                    <optgroup key={tipo} label={tipo === 'ingrediente' ? 'Ingredientes' : 'Envases'}>
                      {grupo.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.nombre}
                        </option>
                      ))}
                    </optgroup>
                  ) : null;
                })}
              </select>
            )}
            <button
              type="button"
              onClick={() => setLineas((prev) => [...prev, lineaNueva()])}
              className={`btn ${disponibles.length > 0 ? 'btn-secondary' : 'btn-primary'}`}
            >
              <Plus size={18} weight="bold" />
              Algo nuevo
            </button>
          </div>
        </section>

        <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-sunken px-4 py-3.5">
          <input
            type="checkbox"
            checked={actualizarPrecios}
            onChange={(e) => setActualizarPrecios(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[var(--color-berry)]"
          />
          <span>
            <span className="block font-semibold text-ink">Usar estos precios en mis recetas</span>
            <span className="block text-sm text-ink-soft">
              Cada ingrediente queda con lo que pagaste hoy, y el costo y la ganancia de tus productos
              se recalculan solos.
            </span>
          </span>
        </label>

        <Campo etiqueta="Notas (opcional)">
          <input
            type="text"
            placeholder="Ej: estaba en oferta, pagué con transferencia"
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            className="input"
          />
        </Campo>
      </form>
    </Sheet>
  );
}

/* -------------------------------------------------------------------------- */
/* Pantalla de compras                                                         */
/* -------------------------------------------------------------------------- */

export default function ComprasView({
  compras,
  onNueva,
  onEditar,
}: {
  compras: Compra[];
  onNueva: () => void;
  onEditar: (compra: Compra) => void;
}) {
  const mesActual = hoyISO().slice(0, 7);
  const gastadoMes = compras
    .filter((c) => c.fecha.startsWith(mesActual))
    .reduce((s, c) => s + c.total, 0);
  const comprasMes = compras.filter((c) => c.fecha.startsWith(mesActual)).length;

  const porMes = useMemo(() => {
    const mapa = new Map<string, Compra[]>();
    for (const c of compras) {
      const mes = c.fecha.slice(0, 7);
      mapa.set(mes, [...(mapa.get(mes) || []), c]);
    }
    return Array.from(mapa.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([mes, lista]) => ({ mes, lista, total: lista.reduce((s, c) => s + c.total, 0) }));
  }, [compras]);

  return (
    <div className="anim-rise space-y-6">
      <EncabezadoVista titulo="Compras">
        {compras.length > 0 && (
          <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={onNueva}>
            <Plus size={18} weight="bold" />
            Anotar compra
          </button>
        )}
      </EncabezadoVista>

      {compras.length === 0 ? (
        <Vacio
          icono={<ShoppingCart size={28} weight="duotone" />}
          titulo="Anota lo que compras"
          texto="Cada vez que compres ingredientes o envases, anótalo aquí. Se suma a lo que tienes en casa, tus precios se mantienen al día y sabes cuánto gastas al mes."
        >
          <button type="button" className="btn btn-primary" onClick={onNueva}>
            <Plus size={18} weight="bold" />
            Anotar compra
          </button>
        </Vacio>
      ) : (
        <>
          <dl className="card grid grid-cols-2 divide-x divide-line">
            <div className="p-4 sm:p-5">
              <dt className="text-sm text-ink-soft first-letter:uppercase">
                Gastado en {formatearMesAnio(mesActual).split(' ')[0]}
              </dt>
              <dd className="num mt-0.5 font-display text-2xl font-bold">{formatearMoneda(gastadoMes)}</dd>
            </div>
            <div className="p-4 sm:p-5">
              <dt className="text-sm text-ink-soft">Compras este mes</dt>
              <dd className="num mt-0.5 font-display text-2xl font-bold">{comprasMes}</dd>
            </div>
          </dl>

          {porMes.map(({ mes, lista, total }) => (
            <section key={mes}>
              <div className="mb-2.5 flex items-baseline justify-between gap-3 px-1">
                <h2 className="font-display text-base font-bold text-ink first-letter:uppercase">
                  {formatearMesAnio(mes)}
                </h2>
                <span className="num text-sm font-semibold text-ink-soft">{formatearMoneda(total)}</span>
              </div>
              <ul className="card divide-y divide-line overflow-hidden">
                {lista.map((c) => {
                  const info = formatearFechaVenta(c.fecha);
                  const resumen = c.items
                    .map((it) =>
                      it.paquetes === 1 ? it.nombre : `${numeroCorto(it.paquetes)} × ${it.nombre}`
                    )
                    .join(', ');
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => onEditar(c)}
                        className="flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-paper/75 sm:px-5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-bold text-ink first-letter:uppercase">{info.texto}</span>
                            {c.lugar && <span className="text-sm text-ink-soft">· {c.lugar}</span>}
                            {!c.actualizo_precios && <Etiqueta>Sin cambiar precios</Etiqueta>}
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-sm text-ink-soft">{resumen}</div>
                        </div>
                        <span className="num shrink-0 text-[1.0625rem] font-bold text-ink">
                          {formatearMoneda(c.total)}
                        </span>
                        <CaretRight size={16} weight="bold" className="shrink-0 text-ink-soft" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
