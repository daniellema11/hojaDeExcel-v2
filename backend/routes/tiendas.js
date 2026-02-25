// Rutas para gestión de tiendas
const express = require('express');
const bcrypt = require('bcrypt');
const { verificarToken, verificarAdmin } = require('../middleware/auth');
const db = require('../config/database');
const router = express.Router();

function asegurarTienda(req, res, next) {
    if (!req.usuario || req.usuario.tipo !== 'tienda') {
        return res.status(403).json({ error: 'Solo disponible para tiendas' });
    }
    next();
}

// 📋 OBTENER TODAS LAS TIENDAS (para filtros/selectores - requiere auth)
router.get('/', verificarToken, async (req, res) => {
    try {
        const query = `
            SELECT id, nombre_comercial, nombre_representante, cedula_nit, correo, estado
            FROM usuario_tienda 
            ORDER BY nombre_comercial
        `;
        const result = await db.query(query);
        res.json(result.rows);
    } catch (error) {
        console.error('Error obteniendo tiendas:', error);
        res.status(500).json({ error: 'Error obteniendo tiendas' });
    }
});

// 👤 PERFIL DE TIENDA (tienda autenticada)
router.get('/mi-perfil', verificarToken, asegurarTienda, async (req, res) => {
    try {
        const result = await db.query(`
            SELECT id, cedula_nit, nombre_representante, telefono, nombre_comercial,
                   correo, estado, fecha_registro, ultimo_acceso
            FROM usuario_tienda
            WHERE id = $1
        `, [req.usuario.id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Tienda no encontrada' });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error('Error obteniendo perfil tienda:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// 🔒 CAMBIAR CONTRASENA (tienda autenticada)
router.put('/mi-perfil/password', verificarToken, asegurarTienda, async (req, res) => {
    try {
        const { password_actual, nueva_password } = req.body;

        if (!nueva_password) {
            return res.status(400).json({ error: 'La nueva contrasena es requerida' });
        }

        const result = await db.query(`
            SELECT password_hash, password_temporal
            FROM usuario_tienda
            WHERE id = $1
        `, [req.usuario.id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Tienda no encontrada' });
        }

        if (!result.rows[0].password_temporal && !password_actual) {
            return res.status(400).json({ error: 'Debes ingresar la contrasena actual' });
        }

        if (password_actual) {
            const valido = await bcrypt.compare(password_actual, result.rows[0].password_hash);
            if (!valido) {
                return res.status(400).json({ error: 'Contrasena actual incorrecta' });
            }
        }

        const passwordHash = await bcrypt.hash(nueva_password, 10);

        await db.query(`
            UPDATE usuario_tienda
            SET password_hash = $1,
                password_temporal = false,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $2
        `, [passwordHash, req.usuario.id]);

        res.json({ mensaje: 'Contrasena actualizada' });
    } catch (error) {
        console.error('Error cambiando contrasena tienda:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// 🔑 RESET CONTRASENA TIENDA (admin)
router.post('/:id/reset-password', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { password_temporal } = req.body;

        if (!password_temporal || String(password_temporal).trim().length < 6) {
            return res.status(400).json({ error: 'La contrasena temporal debe tener al menos 6 caracteres' });
        }

        const passwordHash = await bcrypt.hash(String(password_temporal).trim(), 10);

        const result = await db.query(`
            UPDATE usuario_tienda
            SET password_hash = $1,
                password_temporal = true,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $2
            RETURNING id, correo, nombre_comercial
        `, [passwordHash, id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Tienda no encontrada' });
        }

        res.json({ mensaje: 'Contrasena temporal asignada', tienda: result.rows[0] });
    } catch (error) {
        console.error('Error reset password tienda:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// 🏪 CREAR NUEVA TIENDA (Solo Admin)
router.post('/crear', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { 
            cedula_nit, 
            nombre_representante, 
            telefono, 
            nombre_comercial, 
            correo,
            comision_porcentaje = 0,
            comision_fija = 0,
            descuento_porcentaje = 0,
            descuento_fijo = 0
        } = req.body;

        // Validar campos requeridos
        if (!cedula_nit || !nombre_representante || !nombre_comercial || !correo) {
            return res.status(400).json({ 
                error: 'Campos requeridos: cedula_nit, nombre_representante, nombre_comercial, correo' 
            });
        }

        // Verificar si ya existe la cédula/nit o correo
        const existeQuery = 'SELECT id FROM usuario_tienda WHERE cedula_nit = $1 OR correo = $2';
        const existe = await db.query(existeQuery, [cedula_nit, correo]);
        
        if (existe.rows.length > 0) {
            return res.status(400).json({ 
                error: 'Ya existe una tienda con esa cédula/NIT o correo electrónico' 
            });
        }

        // Hashear contraseña (cédula/nit)
        const password_hash = await bcrypt.hash(cedula_nit, 10);

        // Insertar nueva tienda
        const insertQuery = `
            INSERT INTO usuario_tienda (
                cedula_nit, nombre_representante, telefono, nombre_comercial, 
                correo, password_hash, comision_porcentaje, comision_fija,
                descuento_porcentaje, descuento_fijo
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
            RETURNING id, cedula_nit, nombre_representante, nombre_comercial, correo, estado, fecha_registro
        `;
        
        const result = await db.query(insertQuery, [
            cedula_nit, nombre_representante, telefono, nombre_comercial,
            correo, password_hash, comision_porcentaje, comision_fija,
            descuento_porcentaje, descuento_fijo
        ]);

        res.status(201).json({
            mensaje: 'Tienda creada exitosamente',
            tienda: result.rows[0]
        });

    } catch (error) {
        console.error('Error creando tienda:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// 📋 LISTAR TODAS LAS TIENDAS (Solo Admin)
router.get('/listar', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const query = `
            SELECT 
                id, cedula_nit, nombre_representante, telefono, nombre_comercial,
                correo, comision_porcentaje, comision_fija, descuento_porcentaje,
                descuento_fijo, estado, fecha_registro, ultimo_acceso
            FROM usuario_tienda 
            ORDER BY fecha_registro DESC
        `;
        
        const result = await db.query(query);
        
        res.json({
            tiendas: result.rows,
            total: result.rows.length
        });

    } catch (error) {
        console.error('Error listando tiendas:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// ✏️ EDITAR TIENDA (Solo Admin)
router.put('/:id', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const {
            nombre_representante,
            telefono,
            nombre_comercial,
            correo,
            comision_porcentaje,
            comision_fija,
            descuento_porcentaje,
            descuento_fijo,
            estado
        } = req.body;

        console.log('📝 Datos recibidos para actualizar tienda:', req.body);

        // Verificar si existe la tienda
        const existeQuery = 'SELECT * FROM usuario_tienda WHERE id = $1';
        const existe = await db.query(existeQuery, [id]);
        
        if (existe.rows.length === 0) {
            return res.status(404).json({ error: 'Tienda no encontrada' });
        }

        const tiendaExistente = existe.rows[0];
        console.log('🔍 Tienda existente:', tiendaExistente);

        // Construir query dinámicamente solo con campos que se envían
        const camposParaActualizar = [];
        const valores = [];
        let contador = 1;

        if (nombre_representante !== undefined) {
            camposParaActualizar.push(`nombre_representante = $${contador}`);
            valores.push(nombre_representante);
            contador++;
        }
        
        if (telefono !== undefined) {
            camposParaActualizar.push(`telefono = $${contador}`);
            valores.push(telefono);
            contador++;
        }
        
        if (nombre_comercial !== undefined) {
            camposParaActualizar.push(`nombre_comercial = $${contador}`);
            valores.push(nombre_comercial);
            contador++;
        }
        
        if (correo !== undefined) {
            camposParaActualizar.push(`correo = $${contador}`);
            valores.push(correo);
            contador++;
        }
        
        if (comision_porcentaje !== undefined) {
            camposParaActualizar.push(`comision_porcentaje = $${contador}`);
            valores.push(comision_porcentaje);
            contador++;
        }
        
        if (comision_fija !== undefined) {
            camposParaActualizar.push(`comision_fija = $${contador}`);
            valores.push(comision_fija);
            contador++;
        }
        
        if (descuento_porcentaje !== undefined) {
            camposParaActualizar.push(`descuento_porcentaje = $${contador}`);
            valores.push(descuento_porcentaje);
            contador++;
        }
        
        if (descuento_fijo !== undefined) {
            camposParaActualizar.push(`descuento_fijo = $${contador}`);
            valores.push(descuento_fijo);
            contador++;
        }
        
        if (estado !== undefined) {
            camposParaActualizar.push(`estado = $${contador}`);
            valores.push(estado);
            contador++;
        }

        if (camposParaActualizar.length === 0) {
            return res.status(400).json({ error: 'No se proporcionaron campos para actualizar' });
        }

        // Agregar timestamp de actualización
        camposParaActualizar.push(`updated_at = CURRENT_TIMESTAMP`);
        
        // Agregar ID al final
        valores.push(id);

        const updateQuery = `
            UPDATE usuario_tienda SET
                ${camposParaActualizar.join(', ')}
            WHERE id = $${contador}
            RETURNING id, cedula_nit, nombre_representante, nombre_comercial, correo, telefono, estado
        `;

        console.log('🔧 Query a ejecutar:', updateQuery);
        console.log('🔧 Valores:', valores);

        const result = await db.query(updateQuery, valores);

        res.json({
            mensaje: 'Tienda actualizada exitosamente',
            tienda: result.rows[0]
        });

    } catch (error) {
        console.error('❌ Error actualizando tienda:', error);
        res.status(500).json({ error: 'Error interno del servidor: ' + error.message });
    }
});

// 🗑️ ELIMINAR/DESACTIVAR TIENDA (Solo Admin)
router.delete('/:id', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { id } = req.params;

        // Verificar si existe la tienda
        const existeQuery = 'SELECT id, nombre_comercial FROM usuario_tienda WHERE id = $1';
        const existe = await db.query(existeQuery, [id]);
        
        if (existe.rows.length === 0) {
            return res.status(404).json({ error: 'Tienda no encontrada' });
        }

        // Desactivar en lugar de eliminar para mantener historial
        const updateQuery = `
            UPDATE usuario_tienda SET
                estado = false,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $1
            RETURNING nombre_comercial
        `;
        
        const result = await db.query(updateQuery, [id]);

        res.json({
            mensaje: `Tienda "${result.rows[0].nombre_comercial}" desactivada exitosamente`
        });

    } catch (error) {
        console.error('Error desactivando tienda:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// 💰 OBTENER BALANCE/WALLET DE TIENDA
router.get('/:id/wallet', verificarToken, async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar que existe la tienda
        const tiendaQuery = 'SELECT nombre_comercial FROM usuario_tienda WHERE id = $1';
        const tienda = await db.query(tiendaQuery, [id]);
        
        if (tienda.rows.length === 0) {
            return res.status(404).json({ error: 'Tienda no encontrada' });
        }

        // Obtener saldo actual (último movimiento)
        const saldoQuery = `
            SELECT saldo_nuevo as saldo_actual 
            FROM wallet_movimientos 
            WHERE tienda_id = $1 
            ORDER BY fecha DESC, id DESC 
            LIMIT 1
        `;
        const saldoResult = await db.query(saldoQuery, [id]);
        const saldoActual = saldoResult.rows.length > 0 ? saldoResult.rows[0].saldo_actual : 0;

        // Obtener movimientos recientes
        const movimientosQuery = `
            SELECT fecha, tipo, monto, motivo, descripcion, saldo_anterior, saldo_nuevo
            FROM wallet_movimientos 
            WHERE tienda_id = $1 
            ORDER BY fecha DESC, id DESC 
            LIMIT 50
        `;
        const movimientos = await db.query(movimientosQuery, [id]);

        res.json({
            tienda: tienda.rows[0].nombre_comercial,
            saldo_actual: parseFloat(saldoActual) || 0,
            movimientos: movimientos.rows
        });

    } catch (error) {
        console.error('Error obteniendo wallet:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// 📊 INDICADORES DE TIENDA (resumen rápido debajo de billetera)
router.get('/:id/indicadores', verificarToken, async (req, res) => {
    try {
        const { id } = req.params;

        const tiendaQuery = 'SELECT id FROM usuario_tienda WHERE id = $1';
        const tienda = await db.query(tiendaQuery, [id]);

        if (tienda.rows.length === 0) {
            return res.status(404).json({ error: 'Tienda no encontrada' });
        }

        const indicadoresQuery = `
            SELECT
                COALESCE((
                    SELECT SUM(recaudo)
                    FROM pedidos
                    WHERE tienda_id = $1
                      AND estado NOT IN ('pagado', 'cancelado', 'devuelta', 'devolucion')
                ), 0) AS recaudo_pendiente,
                COALESCE((
                    SELECT SUM(pp.cantidad * pp.precio_dropshipping)
                    FROM pedido_productos pp
                    JOIN pedidos p ON p.id = pp.pedido_id
                    WHERE pp.es_dropshipping = TRUE
                      AND pp.tienda_origen_id = $1
                      AND p.tienda_id <> $1
                      AND p.estado NOT IN ('pagado', 'cancelado', 'devuelta', 'devolucion')
                ), 0) AS dropshipping_pendiente,
                COALESCE((
                    SELECT COUNT(*)
                    FROM pedidos
                    WHERE tienda_id = $1
                      AND DATE(fecha_subida) = CURRENT_DATE
                ), 0) AS ventas_hoy,
                COALESCE((
                    SELECT SUM(recaudo)
                    FROM pedidos
                    WHERE tienda_id = $1
                      AND DATE(fecha_subida) = CURRENT_DATE
                      AND estado NOT IN ('cancelado', 'devuelta', 'devolucion')
                ), 0) AS recaudo_hoy
        `;

        const result = await db.query(indicadoresQuery, [id]);
        const row = result.rows[0] || {};

        res.json({
            recaudo_pendiente: parseFloat(row.recaudo_pendiente) || 0,
            dropshipping_pendiente: parseFloat(row.dropshipping_pendiente) || 0,
            ventas_hoy: parseInt(row.ventas_hoy || 0, 10),
            recaudo_hoy: parseFloat(row.recaudo_hoy) || 0
        });
    } catch (error) {
        console.error('Error obteniendo indicadores de tienda:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

module.exports = router;