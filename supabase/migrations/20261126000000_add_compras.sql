-- Compras de insumos dentro de la tabla unificada de pedidos/ventas/compras
ALTER TABLE public.pedidos DROP CONSTRAINT IF EXISTS pedidos_registro_tipo_check;
ALTER TABLE public.pedidos
  ADD CONSTRAINT pedidos_registro_tipo_check CHECK (registro_tipo IN ('pedido', 'venta', 'compra'));

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS compra_lugar TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS compra_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS compra_actualizo_precios BOOLEAN NOT NULL DEFAULT false;
