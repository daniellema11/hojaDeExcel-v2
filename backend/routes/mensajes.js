const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const { verificarToken, verificarAdmin } = require('../middleware/auth');

// =====================================================
// MENSAJES DEL ADMIN PARA TIENDAS
// =====================================================

// Obtener todos los mensajes (admin)
router.get('/', verificarToken, async (req, res) => {
    try {
        if (!req.usuario.es_admin && !req.usuario.esAdmin) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        const result = await pool.query(`
            SELECT * FROM mensajes_admin 
            ORDER BY fecha_creacion DESC
        `);
        
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener mensajes:', error);
        res.status(500).json({ error: 'Error al obtener mensajes' });
    }
});

// Obtener mensajes activos para una tienda (los que no ha visto hoy)
router.get('/para-tienda', verificarToken, async (req, res) => {
    try {
        // Solo para tiendas
        if (req.usuario.tipo !== 'tienda') {
            return res.json([]); // Vacío para otros usuarios
        }
        
        const tiendaId = req.usuario.id;
        
        const result = await pool.query(`
            SELECT m.* FROM mensajes_admin m
            WHERE m.activo = true
            AND (m.fecha_inicio IS NULL OR m.fecha_inicio <= CURRENT_DATE)
            AND (m.fecha_fin IS NULL OR m.fecha_fin >= CURRENT_DATE)
            AND m.id NOT IN (
                SELECT mensaje_id FROM mensajes_vistos 
                WHERE tienda_id = $1 AND fecha_visto = CURRENT_DATE
            )
            ORDER BY m.fecha_creacion DESC
        `, [tiendaId]);
        
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener mensajes para tienda:', error);
        res.status(500).json({ error: 'Error al obtener mensajes' });
    }
});

// Marcar mensaje como visto
router.post('/marcar-visto/:id', verificarToken, async (req, res) => {
    try {
        if (req.usuario.tipo !== 'tienda') {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        const { id } = req.params;
        const tiendaId = req.usuario.id;
        
        // Insertar o ignorar si ya existe
        await pool.query(`
            INSERT INTO mensajes_vistos (tienda_id, mensaje_id, fecha_visto)
            VALUES ($1, $2, CURRENT_DATE)
            ON CONFLICT (tienda_id, mensaje_id, fecha_visto) DO NOTHING
        `, [tiendaId, id]);
        
        res.json({ mensaje: 'Mensaje marcado como visto' });
    } catch (error) {
        console.error('Error al marcar mensaje como visto:', error);
        res.status(500).json({ error: 'Error al marcar mensaje' });
    }
});

// Crear mensaje (admin)
router.post('/', verificarToken, async (req, res) => {
    try {
        if (!req.usuario.es_admin && !req.usuario.esAdmin) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        const { titulo, mensaje, tipo, fecha_inicio, fecha_fin, imagen_url } = req.body;
        const mensajeLimpio = (mensaje || '').trim();
        const imagenUrlLimpia = (imagen_url || '').trim();
        
        if (!mensajeLimpio && !imagenUrlLimpia) {
            return res.status(400).json({ error: 'Debes enviar un mensaje o una imagen' });
        }
        
        const result = await pool.query(`
            INSERT INTO mensajes_admin (titulo, mensaje, tipo, fecha_inicio, fecha_fin, creado_por, imagen_url)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *
        `, [
            titulo || null,
            mensajeLimpio || null,
            tipo || 'info',
            fecha_inicio || null,
            fecha_fin || null,
            req.usuario.nombre || req.usuario.email || 'Admin',
            imagenUrlLimpia || null
        ]);
        
        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error('Error al crear mensaje:', error);
        res.status(500).json({ error: 'Error al crear mensaje' });
    }
});

// Actualizar mensaje (admin)
router.put('/:id', verificarToken, async (req, res) => {
    try {
        if (!req.usuario.es_admin && !req.usuario.esAdmin) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        const { id } = req.params;
        const { titulo, mensaje, tipo, activo, fecha_inicio, fecha_fin, imagen_url } = req.body;
        
        const result = await pool.query(`
            UPDATE mensajes_admin 
            SET titulo = COALESCE($1, titulo),
                mensaje = COALESCE($2, mensaje),
                tipo = COALESCE($3, tipo),
                activo = COALESCE($4, activo),
                fecha_inicio = $5,
                fecha_fin = $6,
                imagen_url = COALESCE($7, imagen_url),
                fecha_modificacion = CURRENT_TIMESTAMP
            WHERE id = $8
            RETURNING *
        `, [titulo, mensaje, tipo, activo, fecha_inicio, fecha_fin, imagen_url, id]);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Mensaje no encontrado' });
        }
        
        res.json(result.rows[0]);
    } catch (error) {
        console.error('Error al actualizar mensaje:', error);
        res.status(500).json({ error: 'Error al actualizar mensaje' });
    }
});

// Eliminar mensaje (admin)
router.delete('/:id', verificarToken, async (req, res) => {
    try {
        if (!req.usuario.es_admin && !req.usuario.esAdmin) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        const { id } = req.params;
        
        await pool.query('DELETE FROM mensajes_admin WHERE id = $1', [id]);
        
        res.json({ mensaje: 'Mensaje eliminado' });
    } catch (error) {
        console.error('Error al eliminar mensaje:', error);
        res.status(500).json({ error: 'Error al eliminar mensaje' });
    }
});

// Toggle activo (admin)
router.patch('/:id/toggle', verificarToken, async (req, res) => {
    try {
        if (!req.usuario.es_admin && !req.usuario.esAdmin) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        const { id } = req.params;
        
        const result = await pool.query(`
            UPDATE mensajes_admin 
            SET activo = NOT activo,
                fecha_modificacion = CURRENT_TIMESTAMP
            WHERE id = $1
            RETURNING *
        `, [id]);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Mensaje no encontrado' });
        }
        
        res.json(result.rows[0]);
    } catch (error) {
        console.error('Error al toggle mensaje:', error);
        res.status(500).json({ error: 'Error al toggle mensaje' });
    }
});

module.exports = router;
