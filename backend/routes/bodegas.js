const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../config/database');
const { verificarToken, verificarAdmin } = require('../middleware/auth');
const router = express.Router();

// ====================================
// ENDPOINTS DE BODEGAS
// ====================================

// GET /api/bodegas - Obtener todas las bodegas con su cobertura
router.get('/', async (req, res) => {
    try {
        const result = await db.query(`
            SELECT 
                u.id,
                u.nombre,
                u.email,
                u.prefijo_guia,
                u.id_ciudad,
                c.nombre as ciudad_principal,
                u.es_admin,
                u.activo as estado,
                u.fecha_creacion as fechaCreacion
            FROM usuariosbodega u
            LEFT JOIN ciudades_flete c ON u.id_ciudad = c.id_ciudad
            WHERE u.es_admin = false
            ORDER BY u.nombre
        `);

        // Para cada bodega, obtener las ciudades que cubre
        const bodegas = await Promise.all(result.rows.map(async (bodega) => {
            const cobertura = await db.query(`
                SELECT id_ciudad as id, nombre, valor_domicilio 
                FROM ciudades_flete 
                WHERE bodega_id = $1
                ORDER BY nombre
            `, [bodega.id]);
            
            return {
                ...bodega,
                estado: bodega.estado ? 'activa' : 'inactiva',
                ciudades_cobertura: cobertura.rows
            };
        }));

        res.json(bodegas);
    } catch (error) {
        console.error('Error al obtener bodegas:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// GET /api/bodegas/ciudades/sin-asignar - Ciudades sin bodega asignada
router.get('/ciudades/sin-asignar', async (req, res) => {
    try {
        const result = await db.query(`
            SELECT id_ciudad, nombre, valor_domicilio 
            FROM ciudades_flete 
            WHERE bodega_id IS NULL
            ORDER BY nombre
        `);

        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener ciudades sin asignar:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// GET /api/bodegas/:id - Obtener una bodega específica con cobertura
router.get('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        
        const result = await db.query(`
            SELECT 
                u.id,
                u.nombre,
                u.email,
                u.prefijo_guia,
                u.id_ciudad,
                c.nombre as ciudad_principal,
                u.es_admin,
                u.activo as estado
            FROM usuariosbodega u
            LEFT JOIN ciudades_flete c ON u.id_ciudad = c.id_ciudad
            WHERE u.id = $1 AND u.es_admin = false
        `, [id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Bodega no encontrada' });
        }

        const bodega = result.rows[0];

        // Obtener ciudades de cobertura
        const cobertura = await db.query(`
            SELECT id_ciudad as id, nombre, valor_domicilio 
            FROM ciudades_flete 
            WHERE bodega_id = $1
            ORDER BY nombre
        `, [id]);

        res.json({
            ...bodega,
            estado: bodega.estado ? 'activa' : 'inactiva',
            ciudades_cobertura: cobertura.rows
        });
    } catch (error) {
        console.error('Error al obtener bodega:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// POST /api/bodegas - Crear nueva bodega
router.post('/', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { nombre, email, password, prefijo_guia } = req.body;

        if (!nombre || !email || !password || !prefijo_guia) {
            return res.status(400).json({ 
                error: 'Nombre, email, contraseña y prefijo de guía son requeridos' 
            });
        }

        // Validar prefijo (2-5 caracteres, solo letras)
        const prefijoUpper = prefijo_guia.toUpperCase();
        if (!/^[A-Z]{2,5}$/.test(prefijoUpper)) {
            return res.status(400).json({ 
                error: 'El prefijo debe tener entre 2 y 5 letras' 
            });
        }

        // Verificar si el email ya existe
        const checkEmail = await db.query(
            'SELECT id FROM usuariosbodega WHERE email = $1',
            [email]
        );

        if (checkEmail.rows.length > 0) {
            return res.status(400).json({ error: 'Ya existe un usuario con este email' });
        }

        // Verificar si el prefijo ya existe
        const checkPrefijo = await db.query(
            'SELECT id FROM usuariosbodega WHERE prefijo_guia = $1',
            [prefijoUpper]
        );

        if (checkPrefijo.rows.length > 0) {
            return res.status(400).json({ error: 'Ya existe una bodega con este prefijo' });
        }

        // Hashear contraseña
        const hashedPassword = await bcrypt.hash(password, 12);

        // Insertar nueva bodega
        const result = await db.query(`
            INSERT INTO usuariosbodega (nombre, email, password_hash, prefijo_guia, es_admin, activo, fecha_creacion)
            VALUES ($1, $2, $3, $4, false, true, NOW())
            RETURNING id, nombre, prefijo_guia
        `, [nombre, email, hashedPassword, prefijoUpper]);

        console.log(`✅ Bodega creada: ${result.rows[0].nombre} (${result.rows[0].prefijo_guia})`);

        res.status(201).json({
            success: true,
            message: 'Bodega creada exitosamente',
            bodega: result.rows[0]
        });

    } catch (error) {
        console.error('Error al crear bodega:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// PUT /api/bodegas/:id - Actualizar bodega
router.put('/:id', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { nombre, email, password, prefijo_guia, estado } = req.body;

        if (!nombre || !email || !prefijo_guia) {
            return res.status(400).json({ 
                error: 'Nombre, email y prefijo son requeridos' 
            });
        }

        const prefijoUpper = prefijo_guia.toUpperCase();

        // Verificar email duplicado (excluyendo el actual)
        const checkEmail = await db.query(
            'SELECT id FROM usuariosbodega WHERE email = $1 AND id != $2',
            [email, id]
        );

        if (checkEmail.rows.length > 0) {
            return res.status(400).json({ error: 'Ya existe otro usuario con este email' });
        }

        // Verificar prefijo duplicado (excluyendo el actual)
        const checkPrefijo = await db.query(
            'SELECT id FROM usuariosbodega WHERE prefijo_guia = $1 AND id != $2',
            [prefijoUpper, id]
        );

        if (checkPrefijo.rows.length > 0) {
            return res.status(400).json({ error: 'Ya existe otra bodega con este prefijo' });
        }

        // Actualizar bodega
        let query = `
            UPDATE usuariosbodega 
            SET nombre = $1, email = $2, prefijo_guia = $3, activo = $4, updated_at = NOW()
        `;
        let params = [nombre, email, prefijoUpper, estado === 'activa' || estado === true];

        // Solo actualizar contraseña si se proporciona
        if (password && password.trim() !== '') {
            const hashedPassword = await bcrypt.hash(password, 12);
            query += ', password_hash = $5 WHERE id = $6';
            params.push(hashedPassword, id);
        } else {
            query += ' WHERE id = $5';
            params.push(id);
        }

        await db.query(query, params);

        res.json({
            success: true,
            message: 'Bodega actualizada exitosamente'
        });

    } catch (error) {
        console.error('Error al actualizar bodega:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// DELETE /api/bodegas/:id - Eliminar bodega
router.delete('/:id', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { id } = req.params;

        // Verificar que no sea admin
        const check = await db.query(
            'SELECT email, es_admin FROM usuariosbodega WHERE id = $1',
            [id]
        );

        if (check.rows.length === 0) {
            return res.status(404).json({ error: 'Bodega no encontrada' });
        }

        if (check.rows[0].es_admin) {
            return res.status(400).json({ error: 'No se puede eliminar el administrador' });
        }

        // Quitar la asignación de ciudades antes de eliminar
        await db.query('UPDATE ciudades_flete SET bodega_id = NULL WHERE bodega_id = $1', [id]);

        // Eliminar bodega
        await db.query('DELETE FROM usuariosbodega WHERE id = $1', [id]);

        res.json({
            success: true,
            message: 'Bodega eliminada exitosamente'
        });

    } catch (error) {
        console.error('Error al eliminar bodega:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// ====================================
// ENDPOINTS DE COBERTURA
// ====================================

// POST /api/bodegas/:id/cobertura - Asignar ciudad a bodega
router.post('/:id/cobertura', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { ciudad_id } = req.body;

        if (!ciudad_id) {
            return res.status(400).json({ error: 'ciudad_id es requerido' });
        }
        
        const ciudadIdNum = parseInt(ciudad_id);
        const bodegaIdNum = parseInt(id);

        // Verificar que la bodega existe
        const bodega = await db.query(
            'SELECT id, nombre FROM usuariosbodega WHERE id = $1 AND es_admin = false',
            [bodegaIdNum]
        );

        if (bodega.rows.length === 0) {
            return res.status(404).json({ error: 'Bodega no encontrada' });
        }

        // Verificar que la ciudad existe
        const ciudad = await db.query(
            'SELECT id_ciudad, nombre, bodega_id FROM ciudades_flete WHERE id_ciudad = $1',
            [ciudadIdNum]
        );

        if (ciudad.rows.length === 0) {
            return res.status(404).json({ error: 'Ciudad no encontrada' });
        }

        // Verificar si ya está asignada a otra bodega
        if (ciudad.rows[0].bodega_id && ciudad.rows[0].bodega_id !== bodegaIdNum) {
            const otraBodega = await db.query(
                'SELECT nombre FROM usuariosbodega WHERE id = $1',
                [ciudad.rows[0].bodega_id]
            );
            return res.status(400).json({ 
                error: `Esta ciudad ya está asignada a la bodega ${otraBodega.rows[0]?.nombre || 'otra'}` 
            });
        }

        // Asignar ciudad a bodega
        await db.query(
            'UPDATE ciudades_flete SET bodega_id = $1 WHERE id_ciudad = $2',
            [bodegaIdNum, ciudadIdNum]
        );

        console.log(`✅ Ciudad ${ciudad.rows[0].nombre} asignada a bodega ${bodega.rows[0].nombre}`);

        res.json({
            success: true,
            message: `Ciudad ${ciudad.rows[0].nombre} asignada a ${bodega.rows[0].nombre}`
        });

    } catch (error) {
        console.error('Error al asignar ciudad:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// DELETE /api/bodegas/:id/cobertura/:ciudad_id - Quitar ciudad de bodega
router.delete('/:id/cobertura/:ciudad_id', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { id, ciudad_id } = req.params;

        // Verificar que la ciudad está asignada a esta bodega
        const ciudad = await db.query(
            'SELECT nombre, bodega_id FROM ciudades_flete WHERE id_ciudad = $1',
            [ciudad_id]
        );

        if (ciudad.rows.length === 0) {
            return res.status(404).json({ error: 'Ciudad no encontrada' });
        }

        if (ciudad.rows[0].bodega_id !== parseInt(id)) {
            return res.status(400).json({ error: 'Esta ciudad no está asignada a esta bodega' });
        }

        // Quitar asignación
        await db.query(
            'UPDATE ciudades_flete SET bodega_id = NULL WHERE id_ciudad = $1',
            [ciudad_id]
        );

        console.log(`✅ Ciudad ${ciudad.rows[0].nombre} removida de la bodega`);

        res.json({
            success: true,
            message: `Ciudad ${ciudad.rows[0].nombre} removida de la cobertura`
        });

    } catch (error) {
        console.error('Error al quitar ciudad:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

module.exports = router;
