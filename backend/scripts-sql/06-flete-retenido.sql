-- 📦 SCRIPT: Sistema de fletes retenidos para pedidos sin recaudo
-- Fecha: 2026-02-05

-- 1. Agregar columna para trackear si el flete está retenido del wallet de la tienda
ALTER TABLE pedidos 
ADD COLUMN IF NOT EXISTS flete_retenido BOOLEAN DEFAULT false;

-- 2. Agregar columna para guardar el monto del flete retenido (puede variar)
ALTER TABLE pedidos 
ADD COLUMN IF NOT EXISTS monto_flete_retenido DECIMAL(12,2) DEFAULT 0;

-- 3. Actualizar el CHECK constraint de estados para incluir 'cancelado' y 'devolucion'
-- Primero eliminamos el constraint existente
ALTER TABLE pedidos DROP CONSTRAINT IF EXISTS pedidos_estado_check;

-- Creamos el nuevo constraint con todos los estados
ALTER TABLE pedidos ADD CONSTRAINT pedidos_estado_check 
CHECK (estado IN (
    'gestionada', 
    'pendiente', 
    'en_ruta', 
    'entregada', 
    'aplazada', 
    'devuelta',      -- Ya existía
    'devolucion',    -- NUEVO: Devolución en proceso
    'cancelado',     -- NUEVO: Pedido cancelado
    'reparto', 
    'novedad', 
    'cobro-domi', 
    'pagado', 
    'solucionado'
));

-- 4. Agregar nuevo tipo de movimiento en wallet para retenciones
-- Actualizamos el CHECK constraint de wallet_movimientos
ALTER TABLE wallet_movimientos DROP CONSTRAINT IF EXISTS wallet_movimientos_tipo_check;

ALTER TABLE wallet_movimientos ADD CONSTRAINT wallet_movimientos_tipo_check 
CHECK (tipo IN ('ingreso', 'salida', 'retencion', 'liberacion'));

-- 5. Agregar columna pedido_id a wallet_movimientos para trackear el movimiento relacionado
ALTER TABLE wallet_movimientos 
ADD COLUMN IF NOT EXISTS pedido_id VARCHAR(50) REFERENCES pedidos(id) ON DELETE SET NULL;

-- 6. Crear índice para búsquedas de pedidos con flete retenido
CREATE INDEX IF NOT EXISTS idx_pedidos_flete_retenido ON pedidos(tienda_id, flete_retenido) WHERE flete_retenido = true;

-- 7. Crear índice para búsquedas de movimientos por pedido
CREATE INDEX IF NOT EXISTS idx_wallet_movimientos_pedido_id ON wallet_movimientos(pedido_id);

-- 8. Comentarios de documentación
COMMENT ON COLUMN pedidos.flete_retenido IS 'true si el flete fue retenido del wallet de la tienda (pedido sin recaudo)';
COMMENT ON COLUMN pedidos.monto_flete_retenido IS 'Monto del flete retenido del wallet de la tienda';
COMMENT ON COLUMN wallet_movimientos.pedido_id IS 'ID del pedido asociado al movimiento (para retenciones/liberaciones)';

-- ✅ Script ejecutado exitosamente
SELECT 'Script 06-flete-retenido ejecutado correctamente' as mensaje;
