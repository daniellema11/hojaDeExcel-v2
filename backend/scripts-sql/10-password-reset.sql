-- Agregar flags de password temporal

ALTER TABLE usuariosbodega
    ADD COLUMN IF NOT EXISTS password_temporal BOOLEAN DEFAULT false;

ALTER TABLE usuario_tienda
    ADD COLUMN IF NOT EXISTS password_temporal BOOLEAN DEFAULT false;

SELECT 'Flags de password temporal agregados' as mensaje;
