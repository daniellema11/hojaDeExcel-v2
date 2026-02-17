-- =====================================================
-- SISTEMA DE RETIROS Y CUENTAS BANCARIAS
-- =====================================================

-- Tabla de cuentas bancarias de tiendas
CREATE TABLE IF NOT EXISTS cuentas_bancarias (
    id SERIAL PRIMARY KEY,
    tienda_id INTEGER NOT NULL REFERENCES tiendas(id) ON DELETE CASCADE,
    numero_cuenta VARCHAR(50) NOT NULL,
    tipo_cuenta VARCHAR(20) NOT NULL CHECK (tipo_cuenta IN ('ahorros', 'corriente')),
    banco VARCHAR(100) NOT NULL,
    titular VARCHAR(150) NOT NULL,
    cedula_titular VARCHAR(20) NOT NULL,
    activa BOOLEAN DEFAULT true,
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(tienda_id, numero_cuenta, banco)
);

-- Tabla de solicitudes de retiro
CREATE TABLE IF NOT EXISTS retiros (
    id SERIAL PRIMARY KEY,
    tienda_id INTEGER NOT NULL REFERENCES tiendas(id) ON DELETE CASCADE,
    cuenta_bancaria_id INTEGER NOT NULL REFERENCES cuentas_bancarias(id),
    valor DECIMAL(12,2) NOT NULL CHECK (valor > 0),
    estado VARCHAR(20) DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'aprobado', 'rechazado')),
    fecha_solicitud TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_respuesta TIMESTAMP,
    respondido_por INTEGER REFERENCES usuarios(id),
    observaciones TEXT,
    CONSTRAINT valor_positivo CHECK (valor > 0)
);

-- Índices para mejor rendimiento
CREATE INDEX IF NOT EXISTS idx_cuentas_tienda ON cuentas_bancarias(tienda_id);
CREATE INDEX IF NOT EXISTS idx_retiros_tienda ON retiros(tienda_id);
CREATE INDEX IF NOT EXISTS idx_retiros_estado ON retiros(estado);
CREATE INDEX IF NOT EXISTS idx_retiros_fecha ON retiros(fecha_solicitud DESC);

-- Comentarios
COMMENT ON TABLE cuentas_bancarias IS 'Cuentas bancarias registradas por las tiendas para recibir retiros';
COMMENT ON TABLE retiros IS 'Solicitudes de retiro de dinero de las tiendas';
