-- =====================================================
-- ANULACIONES DE PEDIDOS (SOLICITUDES DE TIENDA)
-- =====================================================

CREATE TABLE IF NOT EXISTS pedido_anulaciones (
    id SERIAL PRIMARY KEY,
    pedido_id VARCHAR(50) NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
    tienda_id INTEGER REFERENCES usuario_tienda(id) ON DELETE SET NULL,
    motivo TEXT NOT NULL,
    estado VARCHAR(20) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'aprobada', 'rechazada')),
    fecha_solicitud TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_respuesta TIMESTAMP,
    respondido_por VARCHAR(100),
    observaciones_admin TEXT
);

CREATE INDEX IF NOT EXISTS idx_anulaciones_pedido ON pedido_anulaciones(pedido_id);
CREATE INDEX IF NOT EXISTS idx_anulaciones_tienda ON pedido_anulaciones(tienda_id);
CREATE INDEX IF NOT EXISTS idx_anulaciones_estado ON pedido_anulaciones(estado);

CREATE UNIQUE INDEX IF NOT EXISTS idx_anulaciones_pendiente_unica
ON pedido_anulaciones(pedido_id)
WHERE estado = 'pendiente';
