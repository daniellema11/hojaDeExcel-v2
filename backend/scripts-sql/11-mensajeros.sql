-- Crear tabla de mensajeros y asignacion en pedidos

CREATE TABLE IF NOT EXISTS mensajeros (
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

ALTER TABLE pedidos
    ADD COLUMN IF NOT EXISTS mensajero_id INTEGER REFERENCES mensajeros(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_mensajeros_email ON mensajeros(email);
CREATE INDEX IF NOT EXISTS idx_mensajeros_bodega_id ON mensajeros(bodega_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_mensajero_id ON pedidos(mensajero_id);

-- Trigger para updated_at
CREATE TRIGGER update_mensajeros_updated_at
    BEFORE UPDATE ON mensajeros
    FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

SELECT 'Tabla mensajeros creada y pedidos actualizado' as mensaje;
