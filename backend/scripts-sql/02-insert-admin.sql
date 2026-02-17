-- Crear usuario admin por defecto si no existe
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM usuariosBodega WHERE email = 'admin') THEN
        INSERT INTO usuariosBodega (email, password_hash, nombre, id_Ciudad, es_admin, activo) 
        VALUES ('admin', '$2b$10$8K1p/a0dqailSh.ms.BxaO.Yf.2aQ.z.J3.LQ.b.JQ.dQZ.N9vQ.2', 'Administrador', NULL, true, true);
        
        RAISE NOTICE 'Usuario admin creado exitosamente';
    ELSE
        RAISE NOTICE 'Usuario admin ya existe';
    END IF;
END $$;