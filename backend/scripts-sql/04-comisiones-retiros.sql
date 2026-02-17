-- Script para agregar columnas de comisiones a la tabla retiros
-- Ejecutar en pgAdmin

-- Agregar columnas de comisiones a la tabla retiros
ALTER TABLE retiros ADD COLUMN IF NOT EXISTS comision_bajo_monto DECIMAL(15,2) DEFAULT 0;
ALTER TABLE retiros ADD COLUMN IF NOT EXISTS comision_4x1000 DECIMAL(15,2) DEFAULT 0;
ALTER TABLE retiros ADD COLUMN IF NOT EXISTS comision_retiro_extra DECIMAL(15,2) DEFAULT 0;
ALTER TABLE retiros ADD COLUMN IF NOT EXISTS total_comisiones DECIMAL(15,2) DEFAULT 0;
ALTER TABLE retiros ADD COLUMN IF NOT EXISTS valor_neto DECIMAL(15,2);

-- Actualizar valor_neto para retiros existentes (si hay)
UPDATE retiros SET valor_neto = valor WHERE valor_neto IS NULL;

-- Verificar columnas
SELECT column_name, data_type, is_nullable, column_default 
FROM information_schema.columns 
WHERE table_name = 'retiros' 
ORDER BY ordinal_position;
