// Rutas para gestión de wallet y movimientos financieros
const express = require('express');
const { verificarToken, verificarAdmin } = require('../middleware/auth');
const db = require('../config/database');
const router = express.Router();

let walletTablesChecked = false;

async function ensureWalletTables() {
    if (walletTablesChecked) return;
    await db.query(`
        CREATE TABLE IF NOT EXISTS wallet_movimientos (
            id SERIAL PRIMARY KEY,
            tienda_id INTEGER NOT NULL REFERENCES usuario_tienda(id) ON DELETE CASCADE,
            fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('ingreso', 'salida')),
            monto DECIMAL(12,2) NOT NULL,
            motivo VARCHAR(100),
            descripcion TEXT,
            saldo_anterior DECIMAL(12,2) DEFAULT 0,
            saldo_nuevo DECIMAL(12,2) DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);
    await db.query(`
        CREATE TABLE IF NOT EXISTS admin_wallet_movimientos (
            id SERIAL PRIMARY KEY,
            fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('ingreso', 'salida')),
            monto DECIMAL(12,2) NOT NULL,
            motivo VARCHAR(100),
            descripcion TEXT,
            saldo_anterior DECIMAL(12,2) DEFAULT 0,
            saldo_nuevo DECIMAL(12,2) DEFAULT 0
        )
    `);
    walletTablesChecked = true;
}


// 💰 AGREGAR MOVIMIENTO AL WALLET (Solo Admin)
router.post('/movimiento', verificarToken, verificarAdmin, async (req, res) => {
    const client = await db.pool.connect();
    
    try {
        await client.query('BEGIN');
        
        const { tienda_id, tipo, monto, motivo, descripcion } = req.body;

        await ensureWalletTables();

        // Validar campos requeridos
        if (!tienda_id || !tipo || !monto || !motivo) {
            return res.status(400).json({ 
                error: 'Campos requeridos: tienda_id, tipo, monto, motivo' 
            });
        }

        // Verificar que existe la tienda
        const tiendaQuery = 'SELECT nombre_comercial FROM usuario_tienda WHERE id = $1 AND estado = true';
        const tienda = await client.query(tiendaQuery, [tienda_id]);
        
        if (tienda.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Tienda no encontrada o inactiva' });
        }

        // Obtener saldo anterior
        const saldoAnteriorQuery = `
            SELECT saldo_nuevo 
            FROM wallet_movimientos 
            WHERE tienda_id = $1 
            ORDER BY fecha DESC, id DESC 
            LIMIT 1
        `;
        const saldoAnteriorResult = await client.query(saldoAnteriorQuery, [tienda_id]);
        const saldoAnterior = saldoAnteriorResult.rows.length > 0 ? 
            parseFloat(saldoAnteriorResult.rows[0].saldo_nuevo) : 0;

        // Calcular nuevo saldo
        const montoNum = parseFloat(monto);
        const saldoNuevo = tipo === 'ingreso' ? 
            saldoAnterior + montoNum : 
            saldoAnterior - montoNum;

        // Insertar movimiento
        const insertQuery = `
            INSERT INTO wallet_movimientos (
                tienda_id, tipo, monto, motivo, descripcion, 
                saldo_anterior, saldo_nuevo
            ) VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING id, fecha, saldo_nuevo
        `;
        
        const result = await client.query(insertQuery, [
            tienda_id, tipo, montoNum, motivo, descripcion,
            saldoAnterior, saldoNuevo
        ]);

        await client.query('COMMIT');

        res.status(201).json({
            mensaje: 'Movimiento registrado exitosamente',
            movimiento: result.rows[0],
            tienda: tienda.rows[0].nombre_comercial,
            saldo_anterior: saldoAnterior,
            saldo_nuevo: saldoNuevo
        });

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error registrando movimiento:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    } finally {
        client.release();
    }
});

// 💸 PROCESAR PAGO A TIENDA (Solo Admin)
router.post('/pago-tienda/:tienda_id', verificarToken, verificarAdmin, async (req, res) => {
    const client = await db.pool.connect();
    
    try {
        await client.query('BEGIN');
        
        const { tienda_id } = req.params;
        const { monto, descripcion } = req.body;

        await ensureWalletTables();

        // Validar campos requeridos
        if (!monto || monto <= 0) {
            return res.status(400).json({ 
                error: 'El monto debe ser mayor a 0' 
            });
        }

        // Verificar que existe la tienda
        const tiendaQuery = 'SELECT nombre_comercial FROM usuario_tienda WHERE id = $1 AND estado = true';
        const tienda = await client.query(tiendaQuery, [tienda_id]);
        
        if (tienda.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Tienda no encontrada o inactiva' });
        }

        // Obtener saldo actual
        const saldoQuery = `
            SELECT saldo_nuevo 
            FROM wallet_movimientos 
            WHERE tienda_id = $1 
            ORDER BY fecha DESC, id DESC 
            LIMIT 1
        `;
        const saldoResult = await client.query(saldoQuery, [tienda_id]);
        const saldoAnterior = saldoResult.rows.length > 0 ? 
            parseFloat(saldoResult.rows[0].saldo_nuevo) : 0;

        // Verificar saldo suficiente
        if (saldoAnterior < parseFloat(monto)) {
            await client.query('ROLLBACK');
            return res.status(400).json({ 
                error: `Saldo insuficiente. Saldo actual: $${saldoAnterior.toLocaleString()}` 
            });
        }

        // Registrar pago como salida
        const saldoNuevo = saldoAnterior - parseFloat(monto);
        const insertQuery = `
            INSERT INTO wallet_movimientos (
                tienda_id, tipo, monto, motivo, descripcion, 
                saldo_anterior, saldo_nuevo
            ) VALUES ($1, 'salida', $2, 'Pago a tienda', $3, $4, $5)
            RETURNING id, fecha
        `;
        
        const result = await client.query(insertQuery, [
            tienda_id, parseFloat(monto), descripcion || 'Pago realizado',
            saldoAnterior, saldoNuevo
        ]);

        await client.query('COMMIT');

        res.json({
            mensaje: 'Pago procesado exitosamente',
            tienda: tienda.rows[0].nombre_comercial,
            monto_pagado: parseFloat(monto),
            saldo_anterior: saldoAnterior,
            saldo_nuevo: saldoNuevo
        });

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error procesando pago:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    } finally {
        client.release();
    }
});

// 📊 LISTADO DE TIENDAS CON SALDOS (Solo Admin)
router.get('/saldos', verificarToken, verificarAdmin, async (req, res) => {
    try {
        await ensureWalletTables();
        const query = `
            SELECT 
                t.id,
                t.nombre_comercial,
                t.correo,
                COALESCE(w.saldo_actual, 0) as saldo_actual,
                w.ultimo_movimiento
            FROM usuario_tienda t
            LEFT JOIN (
                SELECT DISTINCT ON (tienda_id) 
                    tienda_id,
                    saldo_nuevo as saldo_actual,
                    fecha as ultimo_movimiento
                FROM wallet_movimientos 
                ORDER BY tienda_id, fecha DESC, id DESC
            ) w ON t.id = w.tienda_id
            ORDER BY t.nombre_comercial
        `;
        
        const result = await db.query(query);
        
        res.json({
            tiendas: result.rows,
            total: result.rows.length
        });

    } catch (error) {
        console.error('Error obteniendo saldos:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// 🏦 WALLET ADMIN (saldo y movimientos)
router.get('/admin/estado', verificarToken, verificarAdmin, async (req, res) => {
    try {
        await ensureWalletTables();

        const saldoResult = await db.query(`
            SELECT saldo_nuevo as saldo_actual
            FROM admin_wallet_movimientos
            ORDER BY fecha DESC, id DESC
            LIMIT 1
        `);
        const saldoActual = saldoResult.rows.length > 0 ? parseFloat(saldoResult.rows[0].saldo_actual) : 0;

        const movimientosResult = await db.query(`
            SELECT id, tipo, monto, motivo, descripcion, saldo_anterior, saldo_nuevo, fecha
            FROM admin_wallet_movimientos
            ORDER BY fecha DESC, id DESC
            LIMIT 20
        `);

        res.json({ saldo: saldoActual, movimientos: movimientosResult.rows });
    } catch (error) {
        console.error('Error obteniendo wallet admin:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// 🏦 MOVIMIENTO WALLET ADMIN
router.post('/admin/movimiento', verificarToken, verificarAdmin, async (req, res) => {
    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');
        const { tipo, monto, motivo, descripcion } = req.body;

        await ensureWalletTables();

        if (!tipo || !monto || !motivo) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'Campos requeridos: tipo, monto, motivo' });
        }

        const saldoAnteriorResult = await client.query(`
            SELECT saldo_nuevo FROM admin_wallet_movimientos ORDER BY fecha DESC, id DESC LIMIT 1
        `);
        const saldoAnterior = saldoAnteriorResult.rows.length > 0 ? parseFloat(saldoAnteriorResult.rows[0].saldo_nuevo) : 0;
        const montoNum = parseFloat(monto);
        const saldoNuevo = tipo === 'ingreso' ? saldoAnterior + montoNum : saldoAnterior - montoNum;

        const insertResult = await client.query(`
            INSERT INTO admin_wallet_movimientos (
                tipo, monto, motivo, descripcion, saldo_anterior, saldo_nuevo
            ) VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id, fecha, saldo_nuevo
        `, [tipo, montoNum, motivo, descripcion || '', saldoAnterior, saldoNuevo]);

        await client.query('COMMIT');
        res.status(201).json({ movimiento: insertResult.rows[0], saldo_nuevo: saldoNuevo });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error registrando wallet admin:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    } finally {
        client.release();
    }
});

// 💰 OBTENER SALDO Y MOVIMIENTOS DE UNA TIENDA (Para la propia tienda)
router.get('/tienda/:tienda_id', verificarToken, async (req, res) => {
    try {
        const { tienda_id } = req.params;

        await ensureWalletTables();
        
        console.log('🔍 Wallet request - Usuario:', req.usuario);
        console.log('🔍 Wallet request - tienda_id param:', tienda_id);
        
        // Verificar que el usuario tiene acceso a esta tienda
        // (debe ser la misma tienda o un admin)
        const esAdmin = req.usuario?.esAdmin || req.usuario?.es_admin;
        const esTienda = req.usuario?.tipo === 'tienda';
        const usuarioId = String(req.usuario?.id);
        const tiendaIdParam = String(tienda_id);
        
        if (esTienda && usuarioId !== tiendaIdParam) {
            console.log('❌ Acceso denegado: usuario', usuarioId, 'intentó acceder a tienda', tiendaIdParam);
            return res.status(403).json({ error: 'No tienes acceso a esta información' });
        }

        // Obtener información de la tienda
        const tiendaQuery = `
            SELECT id, nombre_comercial, cedula_nit, correo
            FROM usuario_tienda 
            WHERE id = $1
        `;
        const tiendaResult = await db.query(tiendaQuery, [tienda_id]);
        
        if (tiendaResult.rows.length === 0) {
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
        const saldoResult = await db.query(saldoQuery, [tienda_id]);
        const saldoActual = saldoResult.rows.length > 0 ? 
            parseFloat(saldoResult.rows[0].saldo_actual) : 0;

        // 🔒 Obtener saldo retenido (pedidos sin recaudo con flete pendiente)
        const saldoRetenidoQuery = `
            SELECT COALESCE(SUM(monto_flete_retenido), 0) as saldo_retenido,
                   COUNT(*) as pedidos_retenidos
            FROM pedidos 
            WHERE tienda_id = $1 
            AND flete_retenido = true 
            AND estado NOT IN ('cancelado', 'devolucion', 'devuelta', 'pagado')
        `;
        const saldoRetenidoResult = await db.query(saldoRetenidoQuery, [tienda_id]);
        const saldoRetenido = parseFloat(saldoRetenidoResult.rows[0]?.saldo_retenido) || 0;
        const pedidosRetenidos = parseInt(saldoRetenidoResult.rows[0]?.pedidos_retenidos) || 0;

        // Calcular saldo disponible
        const saldoDisponible = saldoActual - saldoRetenido;

        // Obtener movimientos recientes (últimos 20)
        const movimientosQuery = `
            SELECT id, tipo, monto, motivo, descripcion, 
                   saldo_anterior, saldo_nuevo, fecha, pedido_id
            FROM wallet_movimientos 
            WHERE tienda_id = $1 
            ORDER BY fecha DESC, id DESC 
            LIMIT 20
        `;
        const movimientosResult = await db.query(movimientosQuery, [tienda_id]);

        // Calcular total del mes actual
        const totalMesQuery = `
            SELECT 
                COALESCE(SUM(CASE WHEN tipo = 'ingreso' THEN monto ELSE 0 END), 0) as ingresos,
                COALESCE(SUM(CASE WHEN tipo = 'salida' THEN monto ELSE 0 END), 0) as salidas
            FROM wallet_movimientos 
            WHERE tienda_id = $1 
            AND DATE_TRUNC('month', fecha) = DATE_TRUNC('month', CURRENT_DATE)
        `;
        const totalMesResult = await db.query(totalMesQuery, [tienda_id]);
        const totalMes = totalMesResult.rows[0];

        res.json({
            tienda: tiendaResult.rows[0],
            saldo: saldoActual,
            saldo_retenido: saldoRetenido,
            saldo_disponible: saldoDisponible,
            pedidos_con_flete_retenido: pedidosRetenidos,
            resumen_mes: {
                ingresos: parseFloat(totalMes.ingresos) || 0,
                salidas: parseFloat(totalMes.salidas) || 0,
                neto: (parseFloat(totalMes.ingresos) || 0) - (parseFloat(totalMes.salidas) || 0)
            },
            movimientos: movimientosResult.rows
        });

    } catch (error) {
        console.error('Error obteniendo wallet:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// 📈 REPORTE DE MOVIMIENTOS POR PERIODO (Solo Admin)
router.get('/reporte/:tienda_id', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { tienda_id } = req.params;
        const { fecha_inicio, fecha_fin } = req.query;

        let whereClause = 'WHERE tienda_id = $1';
        let params = [tienda_id];

        if (fecha_inicio && fecha_fin) {
            whereClause += ' AND fecha >= $2 AND fecha <= $3';
            params.push(fecha_inicio, fecha_fin);
        }

        const query = `
            SELECT 
                w.fecha,
                w.tipo,
                w.monto,
                w.motivo,
                w.descripcion,
                w.saldo_anterior,
                w.saldo_nuevo,
                t.nombre_comercial
            FROM wallet_movimientos w
            JOIN usuario_tienda t ON w.tienda_id = t.id
            ${whereClause}
            ORDER BY w.fecha DESC, w.id DESC
        `;
        
        const result = await db.query(query, params);
        
        // Calcular totales
        const ingresos = result.rows
            .filter(m => m.tipo === 'ingreso')
            .reduce((sum, m) => sum + parseFloat(m.monto), 0);
        
        const salidas = result.rows
            .filter(m => m.tipo === 'salida')
            .reduce((sum, m) => sum + parseFloat(m.monto), 0);

        res.json({
            tienda: result.rows.length > 0 ? result.rows[0].nombre_comercial : '',
            periodo: {
                inicio: fecha_inicio || 'Todos',
                fin: fecha_fin || 'Todos'
            },
            resumen: {
                total_ingresos: ingresos,
                total_salidas: salidas,
                neto: ingresos - salidas,
                cantidad_movimientos: result.rows.length
            },
            movimientos: result.rows
        });

    } catch (error) {
        console.error('Error generando reporte:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// 📋 HISTORIAL DE AJUSTES MANUALES DEL ADMIN (Solo Admin)
// Este endpoint muestra todos los ajustes que el admin ha hecho a las wallets de las tiendas
router.get('/historial-ajustes', verificarToken, verificarAdmin, async (req, res) => {
    try {
        await ensureWalletTables();
        
        // Obtener todos los movimientos manuales (Abono, Descuento, Ajuste positivo, Ajuste negativo)
        // Excluimos los movimientos automáticos de liquidaciones
        const query = `
            SELECT 
                w.id,
                w.fecha,
                w.tipo,
                w.monto,
                w.motivo,
                w.descripcion,
                w.saldo_anterior,
                w.saldo_nuevo,
                t.nombre_comercial as nombre_tienda
            FROM wallet_movimientos w
            JOIN usuario_tienda t ON w.tienda_id = t.id
            WHERE w.motivo NOT IN ('Recaudo por entrega', 'Cobro Domicilio')
            ORDER BY w.fecha DESC, w.id DESC
            LIMIT 100
        `;
        
        const result = await db.query(query);
        
        res.json({
            ajustes: result.rows,
            total: result.rows.length
        });

    } catch (error) {
        console.error('Error obteniendo historial de ajustes:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

module.exports = router;