'use client';

import React, { useEffect, useRef } from 'react';
import { X } from '@phosphor-icons/react';

export function useConfirmarSalida(onClose: () => void, datos: unknown) {
  const inicial = useRef(JSON.stringify(datos));
  return () => {
    if (JSON.stringify(datos) !== inicial.current && !window.confirm('Tienes cambios sin guardar. ¿Quieres salir y descartarlos?')) return;
    onClose();
  };
}

/* -------------------------------------------------------------------------- */
/* Hoja / diálogo: sube desde abajo en celular, centrada en computador         */
/* -------------------------------------------------------------------------- */

export function Sheet({
  titulo,
  subtitulo,
  onClose,
  children,
  pie,
  ancho = 'md',
  alta = false,
}: {
  titulo: string;
  subtitulo?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  pie?: React.ReactNode;
  ancho?: 'sm' | 'md' | 'lg';
  alta?: boolean;
}) {
  useEffect(() => {
    const previo = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', alTeclear);
    return () => {
      document.body.style.overflow = previo;
      window.removeEventListener('keydown', alTeclear);
    };
  }, [onClose]);

  const anchoClase =
    ancho === 'sm' ? 'sm:max-w-sm' : ancho === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg';

  return (
    <div
      className="anim-fade fixed inset-0 z-50 flex items-end justify-center bg-ink/45 backdrop-blur-[3px] sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`anim-sheet flex w-full ${anchoClase} ${
          alta ? 'h-[95dvh] sm:h-auto sm:max-h-[91dvh]' : 'max-h-[93dvh]'
        } flex-col rounded-t-[24px] border border-line/90 bg-surface shadow-[0_-12px_40px_rgba(54,32,41,0.18)] sm:rounded-[24px] sm:shadow-[0_24px_60px_rgba(54,32,41,0.24)]`}
      >
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-line-strong" />
        </div>
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-bold leading-tight sm:text-[1.375rem]">{titulo}</h2>
            {subtitulo && <div className="mt-1 text-sm text-ink-soft">{subtitulo}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="-mr-1.5 -mt-1 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-soft transition-[background-color,color,transform] duration-150 hover:bg-sunken hover:text-ink active:scale-95"
          >
            <X size={20} weight="bold" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">{children}</div>
        {pie && (
          <div className="border-t border-line bg-paper/45 px-4 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:rounded-b-[24px] sm:px-6 sm:py-4">
            {pie}
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Confirmación antes de borrar                                                */
/* -------------------------------------------------------------------------- */

export function Confirmar({
  titulo,
  detalle,
  accion = 'Eliminar',
  onConfirmar,
  onCancelar,
}: {
  titulo: string;
  detalle?: React.ReactNode;
  accion?: string;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  return (
    <Sheet
      titulo={titulo}
      onClose={onCancelar}
      ancho="sm"
      pie={
        <div className="flex gap-3">
          <button type="button" className="btn btn-secondary flex-1" onClick={onCancelar}>
            Cancelar
          </button>
          <button type="button" className="btn btn-danger flex-1" onClick={onConfirmar}>
            {accion}
          </button>
        </div>
      }
    >
      <p className="text-[0.9375rem] text-ink-soft">{detalle || 'Esta acción no se puede deshacer.'}</p>
    </Sheet>
  );
}

/* -------------------------------------------------------------------------- */
/* Campos                                                                      */
/* -------------------------------------------------------------------------- */

export function Campo({
  etiqueta,
  ayuda,
  error,
  children,
  className = '',
}: {
  etiqueta: string;
  ayuda?: React.ReactNode;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{etiqueta}</span>
      {children}
      {error ? (
        <span className="mt-1.5 block text-[0.8125rem] font-medium text-bad">{error}</span>
      ) : (
        ayuda && <span className="hint block">{ayuda}</span>
      )}
    </label>
  );
}

/** Campo de dinero: muestra el signo $ y abre el teclado numérico en el celular */
export function CampoDinero({
  value,
  onChange,
  placeholder,
  autoFocus,
  className = '',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  // En Chile se escribe "1.500" con punto de miles. Un input type="number" lo
  // leía como 1,5 y guardaba la venta por $2. Aquí aceptamos cualquier formato
  // ("1.500", "1,500", "$ 1500") y nos quedamos solo con los dígitos (CLP no usa decimales).
  // Un valor inicial que viene de un número guardado puede traer decimales ("3200.5"):
  // se redondea en vez de pegar los dígitos.
  const crudo = String(value ?? '').trim();
  const digitos = /^\d+\.\d+$/.test(crudo)
    ? String(Math.round(Number(crudo)))
    : crudo.replace(/\D/g, '');
  const mostrado = digitos ? Number(digitos).toLocaleString('es-CL') : '';
  const placeholderMostrado =
    placeholder && /^\d+$/.test(placeholder)
      ? Number(placeholder).toLocaleString('es-CL')
      : placeholder;
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-semibold text-ink-soft">
        $
      </span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        placeholder={placeholderMostrado}
        value={mostrado}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, ''))}
        className={`input num pl-8 font-semibold ${className}`}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Selector de pestañas internas                                               */
/* -------------------------------------------------------------------------- */

export function Segmentos<T extends string>({
  opciones,
  valor,
  onChange,
  className = '',
}: {
  opciones: Array<{ id: T; etiqueta: string; cuenta?: number }>;
  valor: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div
      className={`no-scrollbar flex gap-1 overflow-x-auto rounded-2xl bg-sunken/85 p-1 ring-1 ring-inset ring-line ${className}`}
      role="tablist"
    >
      {opciones.map((op) => {
        const activo = op.id === valor;
        return (
          <button
            key={op.id}
            type="button"
            role="tab"
            aria-selected={activo}
            onClick={() => onChange(op.id)}
            className={`flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl px-2 text-xs font-semibold transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.98] sm:gap-1.5 sm:px-3.5 sm:text-sm ${
              activo
                ? 'bg-surface text-berry-dark shadow-[0_1px_4px_rgba(54,32,41,0.1)]'
                : 'text-ink-soft hover:text-ink'
            }`}
          >
            <span>{op.etiqueta}</span>
            {typeof op.cuenta === 'number' && op.cuenta > 0 && (
              <span
                className={`num rounded-full px-1.5 py-0.25 text-xs ${
                  activo ? 'bg-berry-soft text-berry-dark' : 'bg-surface/75 text-ink-soft'
                }`}
              >
                {op.cuenta}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Etiquetas de estado                                                         */
/* -------------------------------------------------------------------------- */

export type Tono = 'ok' | 'warn' | 'bad' | 'neutro' | 'berry' | 'lila';

const TONOS: Record<Tono, string> = {
  ok: 'bg-ok-soft text-ok ring-1 ring-inset ring-ok/20',
  warn: 'bg-warn-soft text-warn ring-1 ring-inset ring-warn/20',
  bad: 'bg-bad-soft text-bad ring-1 ring-inset ring-bad/20',
  neutro: 'bg-sunken text-ink-soft ring-1 ring-inset ring-line-strong/55',
  berry: 'bg-berry-soft text-berry-dark ring-1 ring-inset ring-berry/20',
  lila: 'bg-lila-soft text-lila-ink ring-1 ring-inset ring-lila/50',
};

export function Etiqueta({
  tono = 'neutro',
  children,
}: {
  tono?: Tono;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[0.8125rem] font-semibold ${TONOS[tono]}`}
    >
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Estado vacío: explica qué va aquí y ofrece el siguiente paso                */
/* -------------------------------------------------------------------------- */

export function Vacio({
  icono,
  titulo,
  texto,
  children,
}: {
  icono?: React.ReactNode;
  titulo: string;
  texto: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="card-atelier anim-rise flex flex-col items-center px-6 py-12 text-center sm:py-14">
      {icono && (
        <div className="mb-5 rounded-[22px] bg-berry-soft/75 p-1.5 ring-1 ring-inset ring-berry/15">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface text-berry shadow-[0_4px_14px_rgba(141,83,107,0.12)]">
            {icono}
          </div>
        </div>
      )}
      <h3 className="font-display text-[clamp(1.375rem,1.2rem+0.7vw,1.625rem)] font-bold">
        {titulo}
      </h3>
      <p className="mt-2 max-w-[46ch] text-[0.9375rem] leading-relaxed text-ink-soft">{texto}</p>
      {children && <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div>}
    </div>
  );
}

/** Encabezado de cada pantalla: título, una línea de ayuda y la acción principal */
export function EncabezadoVista({
  etiqueta,
  titulo,
  ayuda,
  children,
}: {
  etiqueta?: string;
  titulo: string;
  ayuda?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {etiqueta && <p className="eyebrow mb-1 text-berry">{etiqueta}</p>}
        <h1 className="font-display text-[clamp(1.625rem,1.35rem+1.1vw,2.125rem)] font-bold leading-[1.12]">
          {titulo}
        </h1>
        {ayuda && (
          <p className="mt-1.5 max-w-[58ch] text-[0.9375rem] leading-relaxed text-ink-soft">
            {ayuda}
          </p>
        )}
      </div>
      {children && (
        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto sm:gap-3">
          {children}
        </div>
      )}
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* Llevar la vista al primer campo con error                                   */
/* -------------------------------------------------------------------------- */

/**
 * Cuando se aprieta "Guardar" y falta algo, el aviso rojo puede quedar fuera de
 * la pantalla (sobre todo en el celular) y parece que el botón "no hace nada".
 * Esto desplaza la hoja hasta el primer error y lo enfoca.
 */
export function mostrarPrimerError() {
  window.setTimeout(() => {
    const el = document.querySelector<HTMLElement>(
      '[role="dialog"] .input-error, [role="dialog"] [data-error="true"]'
    );
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (el.matches('input, select, textarea')) el.focus({ preventScroll: true });
  }, 60);
}

/** Aviso corto para el pie de una hoja cuando no se pudo guardar */
export function AvisoFaltaCompletar({ texto = 'Falta completar lo marcado en rojo.' }: { texto?: string }) {
  return (
    <p role="alert" className="mb-2.5 rounded-lg bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">
      {texto}
    </p>
  );
}
