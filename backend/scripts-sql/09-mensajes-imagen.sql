-- Actualizar tabla mensajes_admin para soportar imagenes
-- Ejecutar en pgAdmin si la tabla ya existe

ALTER TABLE mensajes_admin
    ADD COLUMN IF NOT EXISTS imagen_url TEXT;

ALTER TABLE mensajes_admin
    ALTER COLUMN mensaje DROP NOT NULL;

SELECT 'Tabla mensajes_admin actualizada para imagenes' as mensaje;
