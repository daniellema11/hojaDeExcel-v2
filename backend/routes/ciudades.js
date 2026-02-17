const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { verificarToken } = require('../middleware/auth');

// GET /api/ciudades - Obtener todas las ciudades
router.get('/', async (req, res) => {
    try {
        // Obtener tipo de usuario del query param (tienda, bodega, admin)
        const { tipoUsuario } = req.query;
        
        const result = await db.query(`
            SELECT id_ciudad as id, nombre, valor_domicilio, costo_bodega, bodega_id, activa, fecha_creacion, fecha_modificacion 
            FROM ciudades_flete 
            WHERE activa = true
            ORDER BY nombre
        `);
        
        // Mapear según tipo de usuario
        let ciudades = result.rows;
        
        if (tipoUsuario === 'tienda') {
            // Tiendas solo ven valor_domicilio
            ciudades = ciudades.map(c => ({
                id: c.id,
                nombre: c.nombre,
                valor_domicilio: c.valor_domicilio,
                bodega_id: c.bodega_id
            }));
        } else if (tipoUsuario === 'bodega') {
            // Bodegas ven costo_bodega como "valor_domicilio"
            ciudades = ciudades.map(c => ({
                id: c.id,
                nombre: c.nombre,
                valor_domicilio: c.costo_bodega, // La bodega ve el costo interno
                costo_bodega: c.costo_bodega,
                bodega_id: c.bodega_id
            }));
        }
        // Admin ve todo sin filtrar
        
        res.json(ciudades);
    } catch (error) {
        console.error('Error al obtener ciudades:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// POST /api/ciudades - Crear nueva ciudad
router.post('/', verificarToken, async (req, res) => {
    try {
        const { nombre, valor_domicilio, costo_bodega, bodega_id } = req.body;

        if (!nombre) {
            return res.status(400).json({ error: 'Nombre es requerido' });
        }

        const valorDom = parseFloat(valor_domicilio) || 0;
        const costoBod = parseFloat(costo_bodega) || valorDom; // Por defecto igual a valor_domicilio

        if (valorDom < 0 || costoBod < 0) {
            return res.status(400).json({ error: 'Los valores deben ser positivos' });
        }

        // Verificar si la ciudad ya existe (case-insensitive)
        const existeResult = await db.query(`
            SELECT id_ciudad FROM ciudades_flete 
            WHERE LOWER(nombre) = LOWER($1)
        `, [nombre]);

        if (existeResult.rows.length > 0) {
            return res.status(400).json({ error: 'Ya existe una ciudad con ese nombre' });
        }

        // Insertar nueva ciudad
        const result = await db.query(`
            INSERT INTO ciudades_flete (nombre, valor_domicilio, costo_bodega, bodega_id)
            VALUES ($1, $2, $3, $4)
            RETURNING *
        `, [nombre, valorDom, costoBod, bodega_id || null]);

        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error('Error al crear ciudad:', error);
        if (error.code === '23505') {
            res.status(400).json({ error: 'Ya existe una ciudad con ese nombre' });
        } else {
            res.status(500).json({ error: 'Error interno del servidor' });
        }
    }
});

// PUT /api/ciudades/:id - Actualizar ciudad
router.put('/:id', verificarToken, async (req, res) => {
    try {
        const { id } = req.params;
        const { nombre, valor_domicilio, costo_bodega, bodega_id } = req.body;

        if (!nombre) {
            return res.status(400).json({ error: 'Nombre es requerido' });
        }

        const valorDom = parseFloat(valor_domicilio) || 0;
        const costoBod = parseFloat(costo_bodega) || 0;

        if (valorDom < 0 || costoBod < 0) {
            return res.status(400).json({ error: 'Los valores deben ser positivos' });
        }

        const result = await db.query(`
            UPDATE ciudades_flete 
            SET nombre = $1, 
                valor_domicilio = $2,
                costo_bodega = $3,
                bodega_id = $4,
                fecha_modificacion = NOW()
            WHERE id_ciudad = $5 AND activa = true
            RETURNING *
        `, [nombre, valorDom, costoBod, bodega_id || null, id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Ciudad no encontrada' });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Error al actualizar ciudad:', error);
        if (error.code === '23505') {
            res.status(400).json({ error: 'Ya existe una ciudad con ese nombre' });
        } else {
            res.status(500).json({ error: 'Error interno del servidor' });
        }
    }
});

// DELETE /api/ciudades/:id - Eliminar ciudad (soft delete)
router.delete('/:id', verificarToken, async (req, res) => {
    try {
        const { id } = req.params;

        const result = await db.query(`
            UPDATE ciudades_flete 
            SET activa = false, fecha_modificacion = NOW()
            WHERE id_ciudad = $1 AND activa = true
            RETURNING *
        `, [id]);

        if (result.recordset.length === 0) {
            return res.status(404).json({ error: 'Ciudad no encontrada' });
        }

        res.json({ message: 'Ciudad eliminada correctamente' });
    } catch (error) {
        console.error('Error al eliminar ciudad:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// POST /api/ciudades/import - Importar múltiples ciudades
router.post('/import', verificarToken, async (req, res) => {
    try {
        const { ciudades } = req.body;

        if (!Array.isArray(ciudades) || ciudades.length === 0) {
            return res.status(400).json({ error: 'Se requiere un array de ciudades' });
        }

        const resultados = [];
        const errores = [];

        for (const ciudad of ciudades) {
            try {
                const { nombre, valor_domicilio } = ciudad;
                
                if (!nombre || !valor_domicilio) {
                    errores.push(`Ciudad inválida: ${JSON.stringify(ciudad)}`);
                    continue;
                }

                const result = await sql.query`
                    MERGE ciudades_flete AS target
                    USING (SELECT ${nombre} as nombre, ${valor_domicilio} as valor_domicilio) AS source
                    ON target.nombre = source.nombre
                    WHEN MATCHED THEN
                        UPDATE SET valor_domicilio = source.valor_domicilio, 
                                   activa = 1,
                                   fecha_modificacion = GETDATE()
                    WHEN NOT MATCHED THEN
                        INSERT (nombre, valor_domicilio)
                        VALUES (source.nombre, source.valor_domicilio)
                    OUTPUT $action, INSERTED.*;
                `;

                resultados.push(result.recordset[0]);
            } catch (error) {
                errores.push(`Error con ciudad ${ciudad.nombre}: ${error.message}`);
            }
        }

        res.json({
            message: `Procesadas ${resultados.length} ciudades`,
            ciudades: resultados,
            errores: errores
        });
    } catch (error) {
        console.error('Error al importar ciudades:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

module.exports = router;