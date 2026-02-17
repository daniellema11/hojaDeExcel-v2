-- =====================================================
-- MÓDULO DE PRODUCTOS, INVENTARIO Y DROPSHIPPING
-- Ejecutar en PostgreSQL
-- =====================================================

-- NOTA: Las bodegas son los usuarios en usuariosbodega (donde es_admin = false)

-- 1. TABLA PRODUCTOS (productos creados por las tiendas)
CREATE TABLE IF NOT EXISTS productos (
    id SERIAL PRIMARY KEY,
    tienda_id INTEGER NOT NULL REFERENCES usuario_tienda(id) ON DELETE CASCADE,
    nombre VARCHAR(200) NOT NULL,
    caracteristicas TEXT,
    costo DECIMAL(12,2) NOT NULL DEFAULT 0,
    precio_cliente DECIMAL(12,2) NOT NULL DEFAULT 0,
    permite_dropshipping BOOLEAN DEFAULT FALSE,
    precio_dropshipping DECIMAL(12,2) DEFAULT 0,
    foto_url TEXT,
    activo BOOLEAN DEFAULT TRUE,
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_actualizacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Índices para productos
CREATE INDEX IF NOT EXISTS idx_productos_tienda ON productos(tienda_id);
CREATE INDEX IF NOT EXISTS idx_productos_dropshipping ON productos(permite_dropshipping) WHERE permite_dropshipping = TRUE;
CREATE INDEX IF NOT EXISTS idx_productos_activo ON productos(activo) WHERE activo = TRUE;

-- 2. TABLA INVENTARIO POR BODEGA (stock de cada producto en cada bodega/usuariosbodega)
CREATE TABLE IF NOT EXISTS producto_inventario (
    id SERIAL PRIMARY KEY,
    producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    bodega_id INTEGER NOT NULL REFERENCES usuariosbodega(id) ON DELETE CASCADE,
    stock INTEGER NOT NULL DEFAULT 0,
    fecha_actualizacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(producto_id, bodega_id)
);

-- Índices para inventario
CREATE INDEX IF NOT EXISTS idx_inventario_producto ON producto_inventario(producto_id);
CREATE INDEX IF NOT EXISTS idx_inventario_bodega ON producto_inventario(bodega_id);

-- 3. TABLA MOVIMIENTOS DE INVENTARIO (historial de ingresos/salidas)
CREATE TABLE IF NOT EXISTS inventario_movimientos (
    id SERIAL PRIMARY KEY,
    producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    bodega_id INTEGER NOT NULL REFERENCES usuariosbodega(id) ON DELETE CASCADE,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('ingreso', 'salida', 'venta', 'devolucion', 'cancelacion')),
    cantidad INTEGER NOT NULL,
    stock_anterior INTEGER NOT NULL DEFAULT 0,
    stock_nuevo INTEGER NOT NULL DEFAULT 0,
    pedido_id VARCHAR(50) REFERENCES pedidos(id) ON DELETE SET NULL,
    observacion TEXT,
    usuario_id INTEGER,
    fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Índices para movimientos
CREATE INDEX IF NOT EXISTS idx_mov_producto ON inventario_movimientos(producto_id);
CREATE INDEX IF NOT EXISTS idx_mov_bodega ON inventario_movimientos(bodega_id);
CREATE INDEX IF NOT EXISTS idx_mov_fecha ON inventario_movimientos(fecha);
CREATE INDEX IF NOT EXISTS idx_mov_tipo ON inventario_movimientos(tipo);

-- 4. TABLA DROPSHIPPING (productos agregados por otras tiendas)
CREATE TABLE IF NOT EXISTS producto_dropshipping (
    id SERIAL PRIMARY KEY,
    producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    tienda_id INTEGER NOT NULL REFERENCES usuario_tienda(id) ON DELETE CASCADE,
    precio_venta DECIMAL(12,2) NOT NULL DEFAULT 0,
    activo BOOLEAN DEFAULT TRUE,
    fecha_agregado TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(producto_id, tienda_id)
);

-- Índices para dropshipping
CREATE INDEX IF NOT EXISTS idx_drop_producto ON producto_dropshipping(producto_id);
CREATE INDEX IF NOT EXISTS idx_drop_tienda ON producto_dropshipping(tienda_id);

-- 5. TABLA PEDIDO_PRODUCTOS (productos incluidos en cada pedido)
CREATE TABLE IF NOT EXISTS pedido_productos (
    id SERIAL PRIMARY KEY,
    pedido_id VARCHAR(50) NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
    producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE RESTRICT,
    cantidad INTEGER NOT NULL DEFAULT 1,
    precio_unitario DECIMAL(12,2) NOT NULL DEFAULT 0,
    es_dropshipping BOOLEAN DEFAULT FALSE,
    tienda_origen_id INTEGER REFERENCES usuario_tienda(id),
    precio_dropshipping DECIMAL(12,2) DEFAULT 0,
    subtotal DECIMAL(12,2) GENERATED ALWAYS AS (cantidad * precio_unitario) STORED,
    fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Índices para pedido_productos
CREATE INDEX IF NOT EXISTS idx_pp_pedido ON pedido_productos(pedido_id);
CREATE INDEX IF NOT EXISTS idx_pp_producto ON pedido_productos(producto_id);
CREATE INDEX IF NOT EXISTS idx_pp_dropshipping ON pedido_productos(es_dropshipping) WHERE es_dropshipping = TRUE;

-- 6. TABLA LIQUIDACION_DROPSHIPPING (registro de pagos dropshipping en liquidaciones)
CREATE TABLE IF NOT EXISTS liquidacion_dropshipping (
    id SERIAL PRIMARY KEY,
    liquidacion_id INTEGER NOT NULL REFERENCES liquidaciones(id) ON DELETE CASCADE,
    pedido_id VARCHAR(50) NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
    producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE RESTRICT,
    tienda_vendedora_id INTEGER NOT NULL REFERENCES usuario_tienda(id),
    tienda_dueña_id INTEGER NOT NULL REFERENCES usuario_tienda(id),
    cantidad INTEGER NOT NULL DEFAULT 1,
    precio_dropshipping DECIMAL(12,2) NOT NULL DEFAULT 0,
    total DECIMAL(12,2) NOT NULL DEFAULT 0,
    pagado BOOLEAN DEFAULT FALSE,
    fecha_pago TIMESTAMP,
    fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Índices para liquidacion_dropshipping
CREATE INDEX IF NOT EXISTS idx_ld_liquidacion ON liquidacion_dropshipping(liquidacion_id);
CREATE INDEX IF NOT EXISTS idx_ld_tienda_vendedora ON liquidacion_dropshipping(tienda_vendedora_id);
CREATE INDEX IF NOT EXISTS idx_ld_tienda_duena ON liquidacion_dropshipping(tienda_dueña_id);
CREATE INDEX IF NOT EXISTS idx_ld_pagado ON liquidacion_dropshipping(pagado);

-- 7. FUNCIÓN PARA ACTUALIZAR STOCK
CREATE OR REPLACE FUNCTION actualizar_stock_producto(
    p_producto_id INTEGER,
    p_bodega_id INTEGER,
    p_cantidad INTEGER,
    p_tipo VARCHAR(20),
    p_pedido_id INTEGER DEFAULT NULL,
    p_observacion TEXT DEFAULT NULL,
    p_usuario_id INTEGER DEFAULT NULL
) RETURNS INTEGER AS $$
DECLARE
    v_stock_anterior INTEGER;
    v_stock_nuevo INTEGER;
BEGIN
    -- Obtener stock actual o crear registro si no existe
    INSERT INTO producto_inventario (producto_id, bodega_id, stock)
    VALUES (p_producto_id, p_bodega_id, 0)
    ON CONFLICT (producto_id, bodega_id) DO NOTHING;
    
    SELECT stock INTO v_stock_anterior
    FROM producto_inventario
    WHERE producto_id = p_producto_id AND bodega_id = p_bodega_id
    FOR UPDATE;
    
    -- Calcular nuevo stock según tipo
    IF p_tipo IN ('ingreso', 'devolucion', 'cancelacion') THEN
        v_stock_nuevo := v_stock_anterior + p_cantidad;
    ELSIF p_tipo IN ('salida', 'venta') THEN
        v_stock_nuevo := v_stock_anterior - p_cantidad;
        IF v_stock_nuevo < 0 THEN
            RAISE EXCEPTION 'Stock insuficiente. Disponible: %, Solicitado: %', v_stock_anterior, p_cantidad;
        END IF;
    ELSE
        RAISE EXCEPTION 'Tipo de movimiento no válido: %', p_tipo;
    END IF;
    
    -- Actualizar stock
    UPDATE producto_inventario
    SET stock = v_stock_nuevo, fecha_actualizacion = CURRENT_TIMESTAMP
    WHERE producto_id = p_producto_id AND bodega_id = p_bodega_id;
    
    -- Registrar movimiento
    INSERT INTO inventario_movimientos (
        producto_id, bodega_id, tipo, cantidad, 
        stock_anterior, stock_nuevo, pedido_id, observacion, usuario_id
    ) VALUES (
        p_producto_id, p_bodega_id, p_tipo, p_cantidad,
        v_stock_anterior, v_stock_nuevo, p_pedido_id, p_observacion, p_usuario_id
    );
    
    RETURN v_stock_nuevo;
END;
$$ LANGUAGE plpgsql;

-- 8. VISTA PARA PRODUCTOS CON STOCK TOTAL
CREATE OR REPLACE VIEW vista_productos_stock AS
SELECT 
    p.id,
    p.tienda_id,
    t.nombre_comercial as tienda_nombre,
    p.nombre,
    p.caracteristicas,
    p.costo,
    p.precio_cliente,
    p.permite_dropshipping,
    p.precio_dropshipping,
    p.foto_url,
    p.activo,
    p.fecha_creacion,
    COALESCE(SUM(pi.stock), 0) as stock_total
FROM productos p
LEFT JOIN usuario_tienda t ON p.tienda_id = t.id
LEFT JOIN producto_inventario pi ON p.id = pi.producto_id
GROUP BY p.id, t.nombre_comercial;

-- 9. VISTA PARA STOCK POR BODEGA
CREATE OR REPLACE VIEW vista_stock_bodega AS
SELECT 
    pi.id,
    pi.producto_id,
    p.nombre as producto_nombre,
    p.tienda_id,
    pi.bodega_id,
    ub.nombre as bodega_nombre,
    pi.stock,
    pi.fecha_actualizacion
FROM producto_inventario pi
JOIN productos p ON pi.producto_id = p.id
JOIN usuariosbodega ub ON pi.bodega_id = ub.id;

-- 10. COMENTARIOS
COMMENT ON TABLE productos IS 'Productos creados por las tiendas';
COMMENT ON TABLE producto_inventario IS 'Stock de cada producto por bodega (usuariosbodega)';
COMMENT ON TABLE inventario_movimientos IS 'Historial de movimientos de inventario';
COMMENT ON TABLE producto_dropshipping IS 'Productos agregados como dropshipping por otras tiendas';
COMMENT ON TABLE pedido_productos IS 'Productos incluidos en cada pedido';
COMMENT ON TABLE liquidacion_dropshipping IS 'Registro de pagos dropshipping en liquidaciones';

-- Mostrar resumen
DO $$
BEGIN
    RAISE NOTICE '✅ Módulo de Productos e Inventario creado correctamente';
    RAISE NOTICE '   - Tabla productos';
    RAISE NOTICE '   - Tabla producto_inventario (stock por bodega/usuariosbodega)';
    RAISE NOTICE '   - Tabla inventario_movimientos (historial)';
    RAISE NOTICE '   - Tabla producto_dropshipping';
    RAISE NOTICE '   - Tabla pedido_productos';
    RAISE NOTICE '   - Tabla liquidacion_dropshipping';
    RAISE NOTICE '   - Función actualizar_stock_producto()';
    RAISE NOTICE '   - Vista vista_productos_stock';
    RAISE NOTICE '   - Vista vista_stock_bodega';
END $$;
