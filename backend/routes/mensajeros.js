const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../config/database');
const { verificarToken, verificarAdmin } = require('../middleware/auth');

const router = express.Router();

function esAdmin(usuario) {
    return usuario && (usuario.es_admin === true || usuario.esAdmin === true);
}

function asegurarAdminOBodega(req, res, next) {
    if (!req.usuario) {
        return res.status(401).json({ error: 'Token requerido' });
    }
    if (esAdmin(req.usuario) || req.usuario.tipo === 'bodega') {
        return next();
    }
    return res.status(403).json({ error: 'No autorizado' });
}

function asegurarMensajero(req, res, next) {
    if (!req.usuario || req.usuario.tipo !== 'mensajero') {
        return res.status(403).json({ error: 'Solo disponible para mensajeros' });
    }
    next();
}

// GET /api/mensajeros - listar mensajeros (admin o bodega)
router.get('/', verificarToken, asegurarAdminOBodega, async (req, res) => {
    try {
        const { bodega_id, activo, q } = req.query;
        const params = [];
        let where = 'WHERE 1=1';

        if (!esAdmin(req.usuario)) {
            params.push(req.usuario.id);
            where += ` AND m.bodega_id = $${params.length}`;
        } else if (bodega_id) {
            params.push(bodega_id);
            where += ` AND m.bodega_id = $${params.length}`;
        }

        if (typeof activo !== 'undefined') {
            params.push(String(activo) === 'true');
            where += ` AND m.activo = $${params.length}`;
        }

        if (q) {
            const queryText = `%${q.toString().trim().toLowerCase()}%`;
            params.push(queryText);
            const idx = params.length;
            where += ` AND (LOWER(m.nombre) LIKE $${idx} OR LOWER(m.email) LIKE $${idx} OR LOWER(m.cedula) LIKE $${idx})`;
        }

        const result = await db.query(`
            SELECT 
                m.id,
                m.nombre,
                m.cedula,
                m.telefono,
                m.email,
                m.activo,
                m.bodega_id,
                b.nombre as bodega_nombre,
                m.fecha_creacion,
                m.ultimo_login
            FROM mensajeros m
            LEFT JOIN usuariosbodega b ON m.bodega_id = b.id
            ${where}
            ORDER BY m.nombre
        `, params);

        res.json(result.rows);
    } catch (error) {
        console.error('Error al listar mensajeros:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// POST /api/mensajeros - crear mensajero (solo admin)
router.post('/', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { nombre, cedula, telefono, email, password, bodega_id, activo } = req.body;

        if (!nombre || !email || !password || !bodega_id) {
            return res.status(400).json({ error: 'Nombre, email, contrasena y bodega son requeridos' });
        }

        const passwordHash = await bcrypt.hash(String(password).trim(), 10);

        const result = await db.query(`
            INSERT INTO mensajeros (nombre, cedula, telefono, email, password_hash, bodega_id, activo)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING id, nombre, cedula, telefono, email, bodega_id, activo
        `, [
            nombre.trim(),
            cedula ? String(cedula).trim() : null,
            telefono ? String(telefono).trim() : null,
            email.trim().toLowerCase(),
            passwordHash,
            bodega_id || null,
            activo !== false
        ]);

        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error('Error al crear mensajero:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// PUT /api/mensajeros/:id - actualizar mensajero (solo admin)
router.put('/:id', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { nombre, cedula, telefono, email, password, bodega_id, activo, password_temporal } = req.body;

        const campos = [];
        const valores = [];
        let idx = 1;

        if (nombre !== undefined) {
            campos.push(`nombre = $${idx++}`);
            valores.push(String(nombre).trim());
        }
        if (cedula !== undefined) {
            campos.push(`cedula = $${idx++}`);
            valores.push(cedula ? String(cedula).trim() : null);
        }
        if (telefono !== undefined) {
            campos.push(`telefono = $${idx++}`);
            valores.push(telefono ? String(telefono).trim() : null);
        }
        if (email !== undefined) {
            campos.push(`email = $${idx++}`);
            valores.push(String(email).trim().toLowerCase());
        }
        if (bodega_id !== undefined) {
            campos.push(`bodega_id = $${idx++}`);
            valores.push(bodega_id || null);
        }
        if (activo !== undefined) {
            campos.push(`activo = $${idx++}`);
            valores.push(activo === true || activo === 'true');
        }
        if (password !== undefined && String(password).trim().length > 0) {
            const passwordHash = await bcrypt.hash(String(password).trim(), 10);
            campos.push(`password_hash = $${idx++}`);
            valores.push(passwordHash);
            campos.push(`password_temporal = $${idx++}`);
            valores.push(password_temporal === true || password_temporal === 'true');
        } else if (password_temporal !== undefined) {
            campos.push(`password_temporal = $${idx++}`);
            valores.push(password_temporal === true || password_temporal === 'true');
        }

        if (campos.length === 0) {
            return res.status(400).json({ error: 'No hay campos para actualizar' });
        }

        valores.push(id);

        const result = await db.query(`
            UPDATE mensajeros
            SET ${campos.join(', ')}, updated_at = CURRENT_TIMESTAMP
            WHERE id = $${idx}
            RETURNING id, nombre, cedula, telefono, email, bodega_id, activo, password_temporal
        `, valores);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Mensajero no encontrado' });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Error al actualizar mensajero:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// DELETE /api/mensajeros/:id - desactivar mensajero (solo admin)
router.delete('/:id', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const result = await db.query(`
            UPDATE mensajeros
            SET activo = false, updated_at = CURRENT_TIMESTAMP
            WHERE id = $1
            RETURNING id, nombre, email, activo
        `, [id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Mensajero no encontrado' });
        }

        res.json({ mensaje: 'Mensajero desactivado', mensajero: result.rows[0] });
    } catch (error) {
        console.error('Error al desactivar mensajero:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// POST /api/mensajeros/asignar - asignar pedidos a mensajero
router.post('/asignar', verificarToken, asegurarAdminOBodega, async (req, res) => {
    try {
        const { mensajero_id, pedido_ids } = req.body;

        if (!mensajero_id || !Array.isArray(pedido_ids) || pedido_ids.length === 0) {
            return res.status(400).json({ error: 'Mensajero y pedidos son requeridos' });
        }

        const mensajeroCheck = await db.query('SELECT id, bodega_id, nombre FROM mensajeros WHERE id = $1', [mensajero_id]);
        if (mensajeroCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Mensajero no encontrado' });
        }

        const mensajeroNombre = mensajeroCheck.rows[0].nombre;

        if (!esAdmin(req.usuario)) {
            const bodegaId = mensajeroCheck.rows[0].bodega_id;
            if (!bodegaId || bodegaId !== req.usuario.id) {
                return res.status(403).json({ error: 'No puedes asignar a un mensajero de otra bodega' });
            }

            const pedidosValidos = await db.query(`
                SELECT p.id
                FROM pedidos p
                JOIN ciudades_flete c ON p.id_ciudad = c.id_ciudad
                WHERE p.id = ANY($1) AND c.bodega_id = $2
            `, [pedido_ids, req.usuario.id]);

            if (pedidosValidos.rows.length !== pedido_ids.length) {
                return res.status(403).json({ error: 'Hay pedidos que no pertenecen a tu bodega' });
            }
        }

        // Obtener estados previos y mensajeros anteriores
        const pedidosPrevios = await db.query(
            'SELECT id, estado, mensajero_id FROM pedidos WHERE id = ANY($1)',
            [pedido_ids]
        );
        const pedidoMap = new Map(pedidosPrevios.rows.map(r => [r.id, r]));

        const updateResult = await db.query(`
            UPDATE pedidos
            SET mensajero_id = $1,
                fecha_reparto = COALESCE(fecha_reparto, CURRENT_TIMESTAMP),
                estado = CASE WHEN estado IN ('gestionada', 'pendiente') THEN 'reparto' ELSE estado END,
                fecha_cambio_estado = CASE WHEN estado IN ('gestionada', 'pendiente') THEN CURRENT_TIMESTAMP ELSE fecha_cambio_estado END,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ANY($2)
            RETURNING id, estado
        `, [mensajero_id, pedido_ids]);

        if (updateResult.rowCount === 0) {
            return res.status(404).json({ error: 'No se encontraron pedidos para asignar' });
        }

        for (const row of updateResult.rows) {
            const pedidoAnterior = pedidoMap.get(row.id);
            const estadoAnterior = pedidoAnterior?.estado;
            
            // Registrar cambio de estado si cambió
            if (estadoAnterior && estadoAnterior !== row.estado) {
                await db.query(
                    `INSERT INTO historial_estados (pedido_id, estado_anterior, estado_nuevo, usuario)
                     VALUES ($1, $2, $3, $4)`,
                    [row.id, estadoAnterior, row.estado, `Asignado a ${mensajeroNombre}`]
                );
            }
            
            // Registrar asignación de mensajero
            await db.query(
                `INSERT INTO historial_estados (pedido_id, estado_anterior, estado_nuevo, usuario)
                 VALUES ($1, $2, $3, $4)`,
                [row.id, 'Sin mensajero', `Asignado a: ${mensajeroNombre}`, 'Asignación Mensajero']
            );
        }

        res.json({ mensaje: 'Pedidos asignados', total: updateResult.rowCount });
    } catch (error) {
        console.error('Error asignando pedidos:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// GET /api/mensajeros/mis-pedidos - pedidos asignados (mensajero)
router.get('/mis-pedidos', verificarToken, asegurarMensajero, async (req, res) => {
    try {
        const result = await db.query(`
            SELECT 
                p.*, 
                c.nombre as ciudad_nombre,
                c.id_ciudad as ciudad_id,
                c.costo_bodega as ganancia_mensajero,
                b.nombre as bodega_nombre,
                t.nombre_comercial as tienda_nombre,
                t.cedula_nit as tienda_cedula
            FROM pedidos p
            LEFT JOIN ciudades_flete c ON p.id_ciudad = c.id_ciudad
            LEFT JOIN usuariosbodega b ON c.bodega_id = b.id
            LEFT JOIN usuario_tienda t ON p.tienda_id = t.id
            WHERE p.mensajero_id = $1 AND LOWER(p.estado) <> 'pagado'
            ORDER BY p.fecha_subida DESC
        `, [req.usuario.id]);

        const pedidosConNovedades = await Promise.all(result.rows.map(async (pedido) => {
            const novedadesResult = await db.query(
                `SELECT id, novedad, solucion, fecha as fecha_novedad, fecha_solucion, numero_novedad
                 FROM novedades WHERE pedido_id = $1 ORDER BY numero_novedad ASC`,
                [pedido.id]
            );
            return {
                ...pedido,
                novedades_bd: novedadesResult.rows
            };
        }));

        res.json(pedidosConNovedades);
    } catch (error) {
        console.error('Error obteniendo pedidos de mensajero:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// GET /api/mensajeros/mis-ganancias - historial de ganancias del mensajero
router.get('/mis-ganancias', verificarToken, asegurarMensajero, async (req, res) => {
    try {
        const { filtro } = req.query; // dia, semana, mes, año
        
        let whereDate = '';
        const params = [req.usuario.id];
        
        if (filtro === 'dia') {
            whereDate = "AND DATE(p.fecha_entrega) = CURRENT_DATE";
        } else if (filtro === 'semana') {
            whereDate = "AND p.fecha_entrega >= CURRENT_DATE - INTERVAL '7 days'";
        } else if (filtro === 'mes') {
            whereDate = "AND p.fecha_entrega >= CURRENT_DATE - INTERVAL '30 days'";
        } else if (filtro === 'año') {
            whereDate = "AND p.fecha_entrega >= CURRENT_DATE - INTERVAL '365 days'";
        }
        
        const result = await db.query(`
            SELECT 
                p.id,
                p.guia,
                p.cliente,
                p.direccion,
                p.producto,
                p.recaudo,
                p.estado,
                p.fecha_entrega,
                c.nombre as ciudad_nombre,
                c.costo_bodega as ganancia_mensajero
            FROM pedidos p
            LEFT JOIN ciudades_flete c ON p.id_ciudad = c.id_ciudad
            WHERE p.mensajero_id = $1 
              AND LOWER(p.estado) = 'entregada'
              ${whereDate}
            ORDER BY p.fecha_entrega DESC
        `, params);
        
        // Calcular totales
        const pedidos = result.rows;
        const totalGanancia = pedidos.reduce((sum, p) => sum + (parseFloat(p.ganancia_mensajero) || 0), 0);
        const totalPedidos = pedidos.length;
        
        // Agrupar por día
        const gananciasPorDia = {};
        pedidos.forEach(p => {
            const fecha = p.fecha_entrega ? new Date(p.fecha_entrega).toISOString().split('T')[0] : 'Sin fecha';
            if (!gananciasPorDia[fecha]) {
                gananciasPorDia[fecha] = { pedidos: 0, ganancia: 0 };
            }
            gananciasPorDia[fecha].pedidos++;
            gananciasPorDia[fecha].ganancia += parseFloat(p.ganancia_mensajero) || 0;
        });
        
        res.json({
            pedidos,
            resumen: {
                totalGanancia,
                totalPedidos,
                gananciasPorDia
            }
        });
    } catch (error) {
        console.error('Error obteniendo ganancias de mensajero:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// POST /api/mensajeros/pedidos/:id/entregado - marcar entregado
router.post('/pedidos/:id/entregado', verificarToken, asegurarMensajero, async (req, res) => {
    try {
        const { id } = req.params;

        const anterior = await db.query(
            'SELECT estado FROM pedidos WHERE id = $1 AND mensajero_id = $2',
            [id, req.usuario.id]
        );

        if (anterior.rows.length === 0) {
            return res.status(404).json({ error: 'Pedido no encontrado' });
        }

        const estadoAnterior = anterior.rows[0].estado;

        const result = await db.query(`
            UPDATE pedidos
            SET estado = 'entregada',
                fecha_entrega = CURRENT_TIMESTAMP,
                fecha_cambio_estado = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $1 AND mensajero_id = $2
            RETURNING *
        `, [id, req.usuario.id]);

        if (estadoAnterior !== 'entregada') {
            await db.query(
                `INSERT INTO historial_estados (pedido_id, estado_anterior, estado_nuevo, usuario)
                 VALUES ($1, $2, $3, $4)`,
                [id, estadoAnterior, 'entregada', `Mensajero ID: ${req.usuario.id}`]
            );
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Error marcando pedido entregado:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

module.exports = router;
