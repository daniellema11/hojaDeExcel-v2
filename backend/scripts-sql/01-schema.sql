-- 🐘 SCHEMA POSTGRESQL - LOGÍSTICA ÚLTIMA MILLA (Corregido según lógica del usuario)
-- Usuario = Bodega = Pestaña

-- Eliminar tablas si existen (para desarrollo)
DROP TABLE IF EXISTS wallet_movimientos CASCADE;
DROP TABLE IF EXISTS usuario_tienda CASCADE;
DROP TABLE IF EXISTS historial_estados CASCADE;
DROP TABLE IF EXISTS novedades CASCADE;
DROP TABLE IF EXISTS pedidos CASCADE;
DROP TABLE IF EXISTS mensajeros CASCADE;
DROP TABLE IF EXISTS usuariosBodega CASCADE;
DROP TABLE IF EXISTS ciudades_flete CASCADE;

-- EXTENSIONES
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 🏢 TABLA CIUDADES_FLETE (incluye valor de domicilio por ciudad)
CREATE TABLE ciudades_flete (
    id_Ciudad SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE,
    valor_domicilio DECIMAL(10,2) NOT NULL,
    activa BOOLEAN DEFAULT true,
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_modificacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 👥 TABLA USUARIOS_BODEGA (cada usuario es una bodega/pestaña)
CREATE TABLE usuariosBodega (
    id SERIAL PRIMARY KEY,
    email VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    nombre VARCHAR(100) NOT NULL, -- Se llena automáticamente desde ciudades_flete
    id_Ciudad INTEGER REFERENCES ciudades_flete(id_Ciudad) ON DELETE CASCADE, -- NULL para admin
    es_admin BOOLEAN DEFAULT false,
    activo BOOLEAN DEFAULT true,
    password_temporal BOOLEAN DEFAULT false,
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    ultimo_login TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 🏪 TABLA USUARIO_TIENDA (tiendas que pueden subir pedidos)
CREATE TABLE usuario_tienda (
    id SERIAL PRIMARY KEY,
    cedula_nit VARCHAR(50) UNIQUE NOT NULL,
    nombre_representante VARCHAR(200) NOT NULL,
    telefono VARCHAR(20),
    nombre_comercial VARCHAR(200) NOT NULL,
    correo VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL, -- Basado en cedula_nit
    password_temporal BOOLEAN DEFAULT false,
    comision_porcentaje DECIMAL(5,2) DEFAULT 0,
    comision_fija DECIMAL(10,2) DEFAULT 0,
    descuento_porcentaje DECIMAL(5,2) DEFAULT 0,
    descuento_fijo DECIMAL(10,2) DEFAULT 0,
    estado BOOLEAN DEFAULT true,
    fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    ultimo_acceso TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 🏍️ TABLA MENSAJEROS (usuarios de reparto)
CREATE TABLE mensajeros (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(120) NOT NULL,
    cedula VARCHAR(50) UNIQUE,
    telefono VARCHAR(20),
    email VARCHAR(120) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    bodega_id INTEGER REFERENCES usuariosBodega(id) ON DELETE SET NULL,
    activo BOOLEAN DEFAULT true,
    password_temporal BOOLEAN DEFAULT false,
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    ultimo_login TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 📦 TABLA PEDIDOS
CREATE TABLE pedidos (
    id VARCHAR(50) PRIMARY KEY,
    guia VARCHAR(100),
    cliente VARCHAR(200) NOT NULL,
    celular VARCHAR(20),
    direccion TEXT,
    producto TEXT,
    id_Ciudad INTEGER NOT NULL REFERENCES ciudades_flete(id_Ciudad) ON DELETE CASCADE,
    recaudo DECIMAL(12,2) DEFAULT 0,
    valor_domicilio DECIMAL(10,2) DEFAULT 0, -- Se llenará automáticamente desde ciudades_flete
    total_pagar DECIMAL(12,2) DEFAULT 0,
    estado VARCHAR(50) DEFAULT 'gestionada' CHECK (estado IN ('gestionada', 'pendiente', 'en_ruta', 'entregada', 'aplazada', 'devuelta', 'reparto', 'novedad', 'pagado', 'solucionado')),
    programacion DATE,
    color_tag VARCHAR(20) DEFAULT 'ninguno',
    observaciones TEXT,
    fecha_subida TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_reparto TIMESTAMP,
    fecha_cambio_estado TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_entrega TIMESTAMP,
    usuario_id INTEGER REFERENCES usuariosBodega(id) ON DELETE SET NULL,
    tienda_id INTEGER REFERENCES usuario_tienda(id) ON DELETE SET NULL, -- Nueva relación con tienda
    mensajero_id INTEGER REFERENCES mensajeros(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 📝 TABLA NOVEDADES
CREATE TABLE novedades (
    id SERIAL PRIMARY KEY,
    pedido_id VARCHAR(50) NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
    novedad TEXT,
    solucion TEXT,
    numero_novedad INTEGER DEFAULT 1,
    fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_solucion TIMESTAMP,
    usuario_id INTEGER REFERENCES usuariosBodega(id) ON DELETE SET NULL,
    UNIQUE(pedido_id, numero_novedad)
);

-- 📊 TABLA HISTORIAL_ESTADOS
CREATE TABLE historial_estados (
    id SERIAL PRIMARY KEY,
    pedido_id VARCHAR(50) NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
    estado_anterior VARCHAR(50),
    estado_nuevo VARCHAR(50) NOT NULL,
    fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    usuario VARCHAR(100)
);

-- 💳 TABLAS PARA LIQUIDACIONES (pendientes de aprobación)
CREATE TABLE liquidaciones (
    id SERIAL PRIMARY KEY,
    bodega_id INTEGER REFERENCES usuariosBodega(id) ON DELETE SET NULL,
    total_recaudo DECIMAL(12,2) DEFAULT 0,
    total_valor_bodega DECIMAL(12,2) DEFAULT 0,
    total_valor_tienda DECIMAL(12,2) DEFAULT 0,
    total_ganancia DECIMAL(12,2) DEFAULT 0,
    estado VARCHAR(20) DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'aprobada', 'rechazada')),
    creado_por VARCHAR(100),
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    aprobado_por VARCHAR(100),
    fecha_aprobacion TIMESTAMP
);

CREATE TABLE liquidacion_pedidos (
    id SERIAL PRIMARY KEY,
    liquidacion_id INTEGER NOT NULL REFERENCES liquidaciones(id) ON DELETE CASCADE,
    pedido_id VARCHAR(50) NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
    UNIQUE(liquidacion_id, pedido_id)
);

-- 📊 ÍNDICES PARA OPTIMIZAR CONSULTAS
CREATE INDEX idx_pedidos_ciudad ON pedidos(id_Ciudad);
CREATE INDEX idx_pedidos_estado ON pedidos(estado);
CREATE INDEX idx_pedidos_fecha ON pedidos(fecha_subida);
CREATE INDEX idx_pedidos_guia ON pedidos(guia);
CREATE INDEX idx_pedidos_cliente ON pedidos(cliente);
CREATE INDEX idx_usuarios_email ON usuariosBodega(email);
CREATE INDEX idx_usuarios_ciudad ON usuariosBodega(id_Ciudad);
CREATE INDEX idx_mensajeros_email ON mensajeros(email);
CREATE INDEX idx_mensajeros_bodega_id ON mensajeros(bodega_id);
CREATE INDEX idx_pedidos_mensajero_id ON pedidos(mensajero_id);
CREATE INDEX idx_liquidaciones_estado ON liquidaciones(estado);
CREATE INDEX idx_liquidacion_pedidos_pedido_id ON liquidacion_pedidos(pedido_id);

-- ⚡ TRIGGERS PARA UPDATED_AT
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_ciudades_updated_at BEFORE UPDATE ON ciudades_flete FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();
CREATE TRIGGER update_usuarios_updated_at BEFORE UPDATE ON usuariosBodega FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();
CREATE TRIGGER update_pedidos_updated_at BEFORE UPDATE ON pedidos FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();
CREATE TRIGGER update_mensajeros_updated_at BEFORE UPDATE ON mensajeros FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

-- 🎯 TRIGGER PARA AUTO-LLENAR NOMBRE DE USUARIO desde ciudades_flete
CREATE OR REPLACE FUNCTION auto_fill_usuario_nombre()
RETURNS TRIGGER AS $$
BEGIN
    -- Si es admin o id_Ciudad es NULL, mantener el nombre que viene
    IF NEW.es_admin = true OR NEW.id_Ciudad IS NULL THEN
        -- Para admin, mantener el nombre que se especifica manualmente
        RETURN NEW;
    END IF;
    
    -- Auto-llenar nombre desde la tabla ciudades_flete para usuarios normales
    SELECT nombre INTO NEW.nombre 
    FROM ciudades_flete 
    WHERE id_Ciudad = NEW.id_Ciudad;
    
    -- Si no se encontró, usar nombre por defecto
    IF NEW.nombre IS NULL THEN
        NEW.nombre := 'Usuario Sin Ciudad';
    END IF;
    
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER auto_fill_usuario_nombre_trigger 
    BEFORE INSERT OR UPDATE ON usuariosBodega 
    FOR EACH ROW EXECUTE PROCEDURE auto_fill_usuario_nombre();

-- 🎯 TRIGGER PARA AUTO-LLENAR VALOR_DOMICILIO desde ciudades_flete
CREATE OR REPLACE FUNCTION auto_fill_valor_domicilio()
RETURNS TRIGGER AS $$
BEGIN
    -- Auto-llenar valor_domicilio desde la tabla ciudades_flete
    SELECT valor_domicilio INTO NEW.valor_domicilio 
    FROM ciudades_flete 
    WHERE id_Ciudad = NEW.id_Ciudad;
    
    -- Si no se encontró, mantener el valor actual o 0
    IF NEW.valor_domicilio IS NULL THEN
        NEW.valor_domicilio := 0;
    END IF;
    
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER auto_fill_valor_domicilio_trigger 
    BEFORE INSERT OR UPDATE ON pedidos 
    FOR EACH ROW EXECUTE PROCEDURE auto_fill_valor_domicilio();

-- ✅ COMENTARIOS DE TABLAS
COMMENT ON TABLE ciudades_flete IS 'Ciudades con valores de flete/domicilio';
COMMENT ON TABLE usuariosBodega IS 'Usuarios del sistema - cada usuario representa una bodega/pestaña';
COMMENT ON TABLE pedidos IS 'Pedidos de logística por ciudad';
COMMENT ON TABLE novedades IS 'Novedades y seguimiento de pedidos';
COMMENT ON TABLE historial_estados IS 'Historial de cambios de estado de pedidos';

COMMENT ON COLUMN pedidos.valor_domicilio IS 'Se llena automáticamente desde ciudades_flete';
COMMENT ON COLUMN pedidos.color_tag IS 'Color de categorización: rojo, amarillo, verde, azul, morado, ninguno';
COMMENT ON COLUMN pedidos.estado IS 'Estado del pedido: gestionada, pendiente, en_ruta, entregada, aplazada, devuelta, reparto, novedad, pagado, solucionado';
COMMENT ON COLUMN usuariosBodega.es_admin IS 'true=admin (acceso total), false=usuario bodega (solo su ciudad)';

-- 🎯 VISTA PARA CONSULTAS COMPLEJAS
CREATE VIEW vista_pedidos_completa AS
SELECT 
    p.*,
    c.nombre as ciudad_nombre,
    c.id_Ciudad as ciudad_id,
    c.valor_domicilio as ciudad_valor_domicilio,
    u.nombre as usuario_nombre,
    u.email as usuario_email
FROM pedidos p
LEFT JOIN ciudades_flete c ON p.id_Ciudad = c.id_Ciudad
LEFT JOIN usuariosBodega u ON p.usuario_id = u.id;

-- 💰 TABLA WALLET_MOVIMIENTOS (registro de movimientos financieros de tiendas)
CREATE TABLE wallet_movimientos (
    id SERIAL PRIMARY KEY,
    tienda_id INTEGER NOT NULL REFERENCES usuario_tienda(id) ON DELETE CASCADE,
    fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('ingreso', 'salida')), -- ingreso=pagado de pedidos, salida=pago a tienda
    monto DECIMAL(12,2) NOT NULL,
    motivo VARCHAR(100), -- ej: 'Pedido pagado', 'Pago a tienda', etc
    descripcion TEXT,
    saldo_anterior DECIMAL(12,2) DEFAULT 0,
    saldo_nuevo DECIMAL(12,2) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 🏦 TABLA ADMIN_WALLET_MOVIMIENTOS (ganancias del sistema)
CREATE TABLE admin_wallet_movimientos (
    id SERIAL PRIMARY KEY,
    fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('ingreso', 'salida')),
    monto DECIMAL(12,2) NOT NULL,
    motivo VARCHAR(100),
    descripcion TEXT,
    saldo_anterior DECIMAL(12,2) DEFAULT 0,
    saldo_nuevo DECIMAL(12,2) DEFAULT 0
);

-- 🎯 ÍNDICES PARA OPTIMIZACIÓN
CREATE INDEX idx_wallet_movimientos_tienda_id ON wallet_movimientos(tienda_id);
CREATE INDEX idx_wallet_movimientos_fecha ON wallet_movimientos(fecha);
CREATE INDEX idx_admin_wallet_movimientos_fecha ON admin_wallet_movimientos(fecha);
CREATE INDEX idx_pedidos_tienda_id ON pedidos(tienda_id);

-- 🎯 VISTA PARA CONSULTAS COMPLEJAS CON TIENDA
CREATE OR REPLACE VIEW vista_pedidos_completa AS
SELECT 
    p.*,
    c.nombre as ciudad_nombre,
    c.id_Ciudad as ciudad_id,
    c.valor_domicilio as ciudad_valor_domicilio,
    u.nombre as usuario_nombre,
    u.email as usuario_email,
    t.nombre_comercial as tienda_nombre,
    t.cedula_nit as tienda_cedula
FROM pedidos p
LEFT JOIN ciudades_flete c ON p.id_Ciudad = c.id_Ciudad
LEFT JOIN usuariosBodega u ON p.usuario_id = u.id
LEFT JOIN usuario_tienda t ON p.tienda_id = t.id;

-- ✅ ESQUEMA CREADO EXITOSAMENTE
SELECT 'Schema PostgreSQL creado exitosamente - Lógica Usuario=Bodega=Pestaña' as mensaje;