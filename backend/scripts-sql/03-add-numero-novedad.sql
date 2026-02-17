-- Migración: Agregar columnas para soporte de múltiples novedades
-- Ejecutar este script si la base de datos ya existe

-- Agregar columna numero_novedad si no existe
DO $$ 
BEGIN 
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'novedades' AND column_name = 'numero_novedad') THEN
        ALTER TABLE novedades ADD COLUMN numero_novedad INTEGER DEFAULT 1;
    END IF;
END $$;

-- Agregar columna fecha_solucion si no existe
DO $$ 
BEGIN 
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
                   WHERE table_name = 'novedades' AND column_name = 'fecha_solucion') THEN
        ALTER TABLE novedades ADD COLUMN fecha_solucion TIMESTAMP;
    END IF;
END $$;

-- Actualizar novedades existentes que no tienen numero_novedad
UPDATE novedades SET numero_novedad = 1 WHERE numero_novedad IS NULL;

-- Agregar índice único para evitar duplicados (pedido_id + numero_novedad)
-- Solo si no existe
DO $$ 
BEGIN 
    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_novedades_pedido_numero') THEN
        CREATE UNIQUE INDEX idx_novedades_pedido_numero ON novedades(pedido_id, numero_novedad);
    END IF;
END $$;

-- Agregar índice para búsquedas por pedido
DO $$ 
BEGIN 
    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_novedades_pedido_id') THEN
        CREATE INDEX idx_novedades_pedido_id ON novedades(pedido_id);
    END IF;
END $$;

COMMENT ON COLUMN novedades.numero_novedad IS 'Número de novedad para el pedido (1, 2, 3, etc.)';
COMMENT ON COLUMN novedades.fecha_solucion IS 'Fecha en que se registró la solución';
