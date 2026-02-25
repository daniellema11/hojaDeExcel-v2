-- Script para soportes de pago y mensajes a tiendas
-- Ejecutar en pgAdmin

-- 📎 TABLA SOPORTES DE PAGO (archivos adjuntos a retiros aprobados)
CREATE TABLE IF NOT EXISTS soportes_retiro (
    id SERIAL PRIMARY KEY,
    retiro_id INTEGER NOT NULL REFERENCES retiros(id) ON DELETE CASCADE,
    nombre_archivo VARCHAR(255) NOT NULL,
    url_archivo TEXT NOT NULL, -- URL o base64 del archivo
    tipo_archivo VARCHAR(50), -- image/png, image/jpeg, application/pdf
    fecha_subida TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 📢 TABLA MENSAJES DEL ADMIN (mensajes que ven las tiendas)
CREATE TABLE IF NOT EXISTS mensajes_admin (
    id SERIAL PRIMARY KEY,
    titulo VARCHAR(200),
    mensaje TEXT,
    imagen_url TEXT,
    tipo VARCHAR(20) DEFAULT 'info' CHECK (tipo IN ('info', 'warning', 'success', 'error')),
    activo BOOLEAN DEFAULT true,
    fecha_inicio DATE DEFAULT CURRENT_DATE,
    fecha_fin DATE, -- NULL = sin fecha de expiración
    creado_por VARCHAR(100),
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_modificacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 📊 TABLA REGISTRO DE MENSAJES VISTOS (para no mostrar el mismo mensaje dos veces en el día)
CREATE TABLE IF NOT EXISTS mensajes_vistos (
    id SERIAL PRIMARY KEY,
    tienda_id INTEGER NOT NULL REFERENCES usuario_tienda(id) ON DELETE CASCADE,
    mensaje_id INTEGER NOT NULL REFERENCES mensajes_admin(id) ON DELETE CASCADE,
    fecha_visto DATE DEFAULT CURRENT_DATE,
    UNIQUE(tienda_id, mensaje_id, fecha_visto)
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_soportes_retiro_id ON soportes_retiro(retiro_id);
CREATE INDEX IF NOT EXISTS idx_mensajes_admin_activo ON mensajes_admin(activo);
CREATE INDEX IF NOT EXISTS idx_mensajes_vistos_tienda ON mensajes_vistos(tienda_id, fecha_visto);

-- Verificar creación
SELECT 'Tablas de soportes y mensajes creadas exitosamente' as mensaje;
