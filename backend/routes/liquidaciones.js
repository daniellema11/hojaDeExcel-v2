// Rutas para liquidación de pedidos entregados
const express = require('express');
const { verificarToken, verificarAdmin } = require('../middleware/auth');
const db = require('../config/database');
const router = express.Router();

let adminWalletChecked = false;
let liquidacionesChecked = false;
let liquidacionesNormalized = false;
let liquidacionesPendientesNormalized = false;

async function ensureAdminWalletTable() {
    if (adminWalletChecked) return;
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
    adminWalletChecked = true;
}

async function ensureLiquidacionesTables() {
    if (liquidacionesChecked) return;
    await db.query(`
        CREATE TABLE IF NOT EXISTS liquidaciones (
            id SERIAL PRIMARY KEY,
            bodega_id INTEGER REFERENCES usuariosBodega(id) ON DELETE SET NULL,
            codigo VARCHAR(30),
            secuencia_bodega INTEGER,
            total_recaudo DECIMAL(12,2) DEFAULT 0,
            total_valor_bodega DECIMAL(12,2) DEFAULT 0,
            total_valor_tienda DECIMAL(12,2) DEFAULT 0,
            total_ganancia DECIMAL(12,2) DEFAULT 0,
            estado VARCHAR(20) DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'aprobada', 'rechazada')),
            creado_por VARCHAR(100),
            fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            aprobado_por VARCHAR(100),
            fecha_aprobacion TIMESTAMP,
            soporte_nombre TEXT,
            soporte_mime TEXT,
            soporte_base64 TEXT
        )
    `);
    await db.query(`
        ALTER TABLE liquidaciones
        ADD COLUMN IF NOT EXISTS codigo VARCHAR(30)
    `);
    await db.query(`
        ALTER TABLE liquidaciones
        ADD COLUMN IF NOT EXISTS secuencia_bodega INTEGER
    `);
    await db.query(`
        ALTER TABLE liquidaciones
        ADD COLUMN IF NOT EXISTS soporte_nombre TEXT
    `);
    await db.query(`
        ALTER TABLE liquidaciones
        ADD COLUMN IF NOT EXISTS soporte_mime TEXT
    `);
    await db.query(`
        ALTER TABLE liquidaciones
        ADD COLUMN IF NOT EXISTS soporte_base64 TEXT
    `);
    await db.query(`
        CREATE TABLE IF NOT EXISTS liquidacion_pedidos (
            id SERIAL PRIMARY KEY,
            liquidacion_id INTEGER NOT NULL REFERENCES liquidaciones(id) ON DELETE CASCADE,
            pedido_id VARCHAR(50) NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
            UNIQUE(liquidacion_id, pedido_id)
        )
    `);
    await db.query(`
        CREATE TABLE IF NOT EXISTS liquidacion_dropshipping (
            id SERIAL PRIMARY KEY,
            liquidacion_id INTEGER NOT NULL REFERENCES liquidaciones(id) ON DELETE CASCADE,
            pedido_id VARCHAR(50) NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
            producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE RESTRICT,
            tienda_vendedora_id INTEGER NOT NULL REFERENCES usuario_tienda(id) ON DELETE CASCADE,
            tienda_dueña_id INTEGER NOT NULL REFERENCES usuario_tienda(id) ON DELETE CASCADE,
            cantidad INTEGER NOT NULL DEFAULT 1,
            precio_dropshipping DECIMAL(12,2) NOT NULL DEFAULT 0,
            total DECIMAL(12,2) NOT NULL DEFAULT 0,
            pagado BOOLEAN DEFAULT FALSE,
            fecha_pago TIMESTAMP,
            fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);
    await normalizarCodigosLiquidaciones();
    await normalizarPendientesUnicas();
    try {
        await db.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS idx_liquidaciones_codigo
            ON liquidaciones(codigo)
            WHERE codigo IS NOT NULL
        `);
    } catch (error) {
        console.warn('⚠️ No se pudo crear índice único de código:', error.message);
    }
    try {
        await db.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS idx_liquidaciones_bodega_secuencia
            ON liquidaciones(bodega_id, secuencia_bodega)
            WHERE bodega_id IS NOT NULL AND secuencia_bodega IS NOT NULL
        `);
    } catch (error) {
        console.warn('⚠️ No se pudo crear índice único por bodega:', error.message);
    }
    // Nota: Se permite múltiples liquidaciones pendientes por bodega (con diferentes pedidos)
    liquidacionesChecked = true;
}

async function normalizarCodigosLiquidaciones() {
    if (liquidacionesNormalized) return;
    const result = await db.query(`
        SELECT l.id, l.bodega_id, l.fecha_creacion, b.nombre AS bodega_nombre
        FROM liquidaciones l
        LEFT JOIN usuariosBodega b ON l.bodega_id = b.id
        ORDER BY l.bodega_id NULLS LAST, l.fecha_creacion ASC, l.id ASC
    `);

    const secuencias = new Map();
    for (const row of result.rows) {
        const bodegaId = row.bodega_id || 0;
        const bodegaNombre = row.bodega_nombre || 'bodega';
        const prefijoRaw = bodegaNombre
            .normalize('NFD')
            .replace(/[^a-zA-Z]/g, '')
            .toLowerCase();
        const prefijo = (prefijoRaw.slice(0, 4) || 'bode');
        const actual = (secuencias.get(bodegaId) || 0) + 1;
        secuencias.set(bodegaId, actual);
        const codigo = `${prefijo}-${String(actual).padStart(4, '0')}`;

        await db.query(
            `UPDATE liquidaciones
             SET codigo = $1, secuencia_bodega = $2
             WHERE id = $3`,
            [codigo, actual, row.id]
        );
    }
    liquidacionesNormalized = true;
}

async function normalizarPendientesUnicas() {
    if (liquidacionesPendientesNormalized) return;
    const result = await db.query(`
        SELECT id, bodega_id, fecha_creacion
        FROM liquidaciones
        WHERE estado = 'pendiente'
        ORDER BY bodega_id NULLS LAST, fecha_creacion ASC, id ASC
    `);
    const visto = new Set();
    for (const row of result.rows) {
        const key = row.bodega_id || 0;
        if (visto.has(key)) {
            await db.query(
                `UPDATE liquidaciones
                 SET estado = 'rechazada', aprobado_por = $1, fecha_aprobacion = CURRENT_TIMESTAMP
                 WHERE id = $2`,
                ['Auto-normalización', row.id]
            );
        } else {
            visto.add(key);
        }
    }
    liquidacionesPendientesNormalized = true;
}

async function obtenerSaldoAdmin(client) {
    const result = await client.query(`
        SELECT saldo_nuevo
        FROM admin_wallet_movimientos
        ORDER BY fecha DESC, id DESC
        LIMIT 1
    `);
    return result.rows.length > 0 ? parseFloat(result.rows[0].saldo_nuevo) : 0;
}

// 📋 Obtener pedidos entregados pendientes de liquidación
router.get('/pendientes', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { bodega } = req.query;

        const params = [];
        let whereClause = "WHERE p.estado = 'entregada'";

        if (bodega) {
            params.push(bodega.toLowerCase());
            whereClause += ` AND LOWER(b.nombre) = $${params.length}`;
        }

        await ensureLiquidacionesTables();

        const query = `
            SELECT 
                p.id,
                p.guia,
            p.cliente,
            p.celular,
            p.direccion,
            p.producto,
                p.recaudo,
                p.valor_domicilio,
                p.fecha_entrega,
                p.fecha_subida,
                p.tienda_id,
                t.nombre_comercial AS tienda_nombre,
                c.nombre AS ciudad_nombre,
                c.costo_bodega AS costo_bodega,
                c.valor_domicilio AS valor_tienda_config,
                b.nombre AS bodega_nombre
            FROM pedidos p
            LEFT JOIN ciudades_flete c ON p.id_ciudad = c.id_ciudad
            LEFT JOIN usuario_tienda t ON p.tienda_id = t.id
            LEFT JOIN usuariosBodega b ON c.bodega_id = b.id
            LEFT JOIN liquidacion_pedidos lp ON lp.pedido_id = p.id
            LEFT JOIN liquidaciones lq ON lq.id = lp.liquidacion_id AND lq.estado IN ('pendiente','aprobada')
            ${whereClause}
            AND lq.id IS NULL
            ORDER BY p.fecha_entrega DESC, p.fecha_subida DESC
        `;

        const result = await db.query(query, params);

        const pedidoIds = result.rows.map(p => p.id);
        let dropshippingRows = [];
        if (pedidoIds.length > 0) {
            const dropshippingResult = await db.query(
                `SELECT 
                    pp.pedido_id,
                    pp.tienda_origen_id as tienda_duena_id,
                    t.nombre_comercial as tienda_duena_nombre,
                    SUM(pp.cantidad * pp.precio_dropshipping) as total_dropshipping
                 FROM pedido_productos pp
                 JOIN usuario_tienda t ON pp.tienda_origen_id = t.id
                 WHERE pp.es_dropshipping = TRUE
                   AND pp.pedido_id = ANY($1::varchar[])
                 GROUP BY pp.pedido_id, pp.tienda_origen_id, t.nombre_comercial`,
                [pedidoIds]
            );
            dropshippingRows = dropshippingResult.rows || [];
        }

        const dropshippingByPedido = new Map();
        dropshippingRows.forEach(row => {
            const pedidoId = row.pedido_id;
            const total = parseFloat(row.total_dropshipping) || 0;
            const item = {
                tienda_duena_id: row.tienda_duena_id,
                tienda_duena_nombre: row.tienda_duena_nombre,
                total_dropshipping: total
            };
            const current = dropshippingByPedido.get(pedidoId) || { total: 0, items: [] };
            current.total += total;
            current.items.push(item);
            dropshippingByPedido.set(pedidoId, current);
        });

        const pedidos = result.rows.map(p => {
            const recaudo = parseFloat(p.recaudo) || 0;
            const valorTiendaConfig = parseFloat(p.valor_tienda_config) || 0; // valor domicilio (config)
            const costoBodega = parseFloat(p.costo_bodega) || 0; // costo bodega (config)
            const valorTiendaPago = valorTiendaConfig; // mostrar suma de valor domicilio
            const valorBodegaPago = costoBodega; // mostrar suma de costo bodega
            const ganancia = recaudo - valorTiendaConfig; // lo que queda para la tienda
            const dropshippingInfo = dropshippingByPedido.get(p.id) || { total: 0, items: [] };

            return {
                ...p,
                recaudo,
                valor_domicilio: p.valor_domicilio,
                costo_bodega: costoBodega,
                valor_tienda_config: valorTiendaConfig,
                valor_tienda_pago: valorTiendaPago,
                valor_bodega_pago: valorBodegaPago,
                ganancia,
                dropshipping_total: dropshippingInfo.total,
                dropshipping_items: dropshippingInfo.items
            };
        });

        const resumen = pedidos.reduce((acc, p) => {
            acc.total_recaudo += p.recaudo;
            acc.total_valor_tienda += p.valor_tienda_pago;
            acc.total_valor_bodega += p.valor_bodega_pago;
            acc.total_ganancia += p.ganancia;
            acc.total_dropshipping += p.dropshipping_total || 0;
            return acc;
        }, {
            total_recaudo: 0,
            total_valor_tienda: 0,
            total_valor_bodega: 0,
            total_ganancia: 0,
            total_dropshipping: 0
        });

        // Resumen por tienda
        const resumenTiendas = {};
        pedidos.forEach(p => {
            if (!p.tienda_id) return;
            if (!resumenTiendas[p.tienda_id]) {
                resumenTiendas[p.tienda_id] = {
                    tienda_id: p.tienda_id,
                    tienda_nombre: p.tienda_nombre,
                    total_valor_tienda: 0,
                    total_pedidos: 0
                };
            }
            resumenTiendas[p.tienda_id].total_valor_tienda += p.valor_tienda_pago;
            resumenTiendas[p.tienda_id].total_pedidos += 1;
        });

        res.json({
            pedidos,
            resumen,
            resumenTiendas: Object.values(resumenTiendas)
        });
    } catch (error) {
        console.error('Error obteniendo pendientes de liquidación:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// ✅ Procesar liquidación
router.post('/procesar', verificarToken, verificarAdmin, async (req, res) => {
    const client = await db.pool.connect();
    try {
        const { pedido_ids, soporte_base64, soporte_nombre, soporte_mime } = req.body;

        if (!Array.isArray(pedido_ids) || pedido_ids.length === 0) {
            return res.status(400).json({ error: 'Se requiere un array de pedidos' });
        }

        await client.query('BEGIN');
        await ensureAdminWalletTable();
        await ensureLiquidacionesTables();

        const query = `
            SELECT 
                p.id,
                p.guia,
                p.recaudo,
                p.valor_domicilio,
                p.tienda_id,
                t.nombre_comercial AS tienda_nombre,
                c.costo_bodega AS costo_bodega,
                c.valor_domicilio AS valor_tienda_config,
                c.bodega_id AS bodega_id
            FROM pedidos p
            LEFT JOIN ciudades_flete c ON p.id_ciudad = c.id_ciudad
            LEFT JOIN usuario_tienda t ON p.tienda_id = t.id
            WHERE p.estado = 'entregada' AND p.id = ANY($1::varchar[])
        `;

        const pedidosResult = await client.query(query, [pedido_ids]);
        const pedidos = pedidosResult.rows;

        if (pedidos.length === 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'No hay pedidos entregados para liquidar' });
        }

        // Validar una sola bodega
        const bodegaId = pedidos[0]?.bodega_id || null;
        if (pedidos.some(p => p.bodega_id !== bodegaId)) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'La liquidación debe ser de una sola bodega' });
        }

        // Evitar pedidos ya liquidados o en liquidación pendiente
        const duplicadosResult = await client.query(
            `SELECT DISTINCT lp.pedido_id
             FROM liquidacion_pedidos lp
             JOIN liquidaciones lq ON lq.id = lp.liquidacion_id
             WHERE lp.pedido_id = ANY($1::varchar[])
             AND lq.estado IN ('pendiente','aprobada')`,
            [pedido_ids]
        );
        if (duplicadosResult.rows.length > 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'Algunos pedidos ya están en liquidación o pagados' });
        }

        // Obtener lock exclusivo por bodega para generar secuencia
        if (bodegaId) {
            await client.query('SELECT pg_advisory_xact_lock($1)', [Number(bodegaId)]);
        }

        const bodegaNombreResult = await client.query(
            'SELECT nombre FROM usuariosBodega WHERE id = $1',
            [bodegaId]
        );
        const bodegaNombre = bodegaNombreResult.rows[0]?.nombre || 'bodega';
        const prefijoRaw = bodegaNombre
            .normalize('NFD')
            .replace(/[^a-zA-Z]/g, '')
            .toLowerCase();
        const prefijo = (prefijoRaw.slice(0, 4) || 'bode');

        const secuenciaResult = await client.query(
            'SELECT COALESCE(MAX(secuencia_bodega), 0) + 1 AS siguiente FROM liquidaciones WHERE bodega_id = $1',
            [bodegaId]
        );
        const secuenciaBodega = parseInt(secuenciaResult.rows[0]?.siguiente, 10) || 1;
        const codigo = `${prefijo}-${String(secuenciaBodega).padStart(4, '0')}`;

        // Agrupar por tienda
        const movimientosTienda = new Map();
        let totalGanancia = 0;
        let totalRecaudo = 0;
        let totalValorBodega = 0;
        let totalValorTienda = 0;

        pedidos.forEach(p => {
            const recaudo = parseFloat(p.recaudo) || 0;
            const valorTiendaConfig = parseFloat(p.valor_tienda_config) || 0;
            const costoBodega = parseFloat(p.costo_bodega) || 0;
            const valorTiendaPago = recaudo - valorTiendaConfig; // lo que queda para la tienda
            const valorBodegaPago = costoBodega; // costo bodega
            const gananciaTienda = recaudo - valorTiendaConfig;
            totalRecaudo += recaudo;
            totalValorBodega += valorBodegaPago;
            totalValorTienda += valorTiendaConfig;
            totalGanancia += gananciaTienda;

            if (p.tienda_id) {
                const actual = movimientosTienda.get(p.tienda_id) || {
                    tienda_id: p.tienda_id,
                    tienda_nombre: p.tienda_nombre,
                    total_valor_tienda: 0
                };
                actual.total_valor_tienda += valorTiendaPago;
                movimientosTienda.set(p.tienda_id, actual);
            }
        });

        // Crear liquidación pendiente de aprobación
        const soporteMatch = typeof soporte_base64 === 'string'
            ? soporte_base64.trim().match(/^data:(.+);base64,(.*)$/)
            : null;
        let soporteBase64Clean = null;
        let soporteMimeClean = soporte_mime || null;
        if (soporteMatch) {
            soporteMimeClean = soporteMatch[1] || soporteMimeClean;
            soporteBase64Clean = soporteMatch[2] || null;
        } else if (typeof soporte_base64 === 'string') {
            soporteBase64Clean = soporte_base64.trim();
        }
        if (!soporteMimeClean && typeof soporte_nombre === 'string') {
            const ext = soporte_nombre.toLowerCase().split('.').pop();
            if (ext === 'png') soporteMimeClean = 'image/png';
            if (ext === 'jpg' || ext === 'jpeg') soporteMimeClean = 'image/jpeg';
            if (ext === 'webp') soporteMimeClean = 'image/webp';
        }
        if (soporteBase64Clean) {
            soporteBase64Clean = soporteBase64Clean.replace(/\s/g, '');
        }

        const liquidacionResult = await client.query(
            `INSERT INTO liquidaciones (
                bodega_id, codigo, secuencia_bodega,
                total_recaudo, total_valor_bodega, total_valor_tienda, total_ganancia,
                estado, creado_por, soporte_nombre, soporte_mime, soporte_base64
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'pendiente', $8, $9, $10, $11)
            RETURNING id`,
            [
                bodegaId,
                codigo,
                secuenciaBodega,
                totalRecaudo,
                totalValorBodega,
                totalValorTienda,
                totalGanancia,
                req.usuario?.email || 'Admin',
                soporte_nombre || null,
                soporteMimeClean || null,
                soporteBase64Clean || null
            ]
        );

        const liquidacionId = liquidacionResult.rows[0].id;

        for (const pedido of pedidos) {
            await client.query(
                `INSERT INTO liquidacion_pedidos (liquidacion_id, pedido_id) VALUES ($1, $2)`,
                [liquidacionId, pedido.id]
            );
        }

        await client.query('COMMIT');

        res.json({
            mensaje: 'Liquidación enviada a pagos',
            liquidacion_id: liquidacionId,
            pedidos_procesados: pedidos.length
        });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error procesando liquidación:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    } finally {
        client.release();
    }
});

// 📥 Listar liquidaciones pendientes de aprobación
router.get('/aprobaciones', verificarToken, verificarAdmin, async (req, res) => {
    try {
        await ensureLiquidacionesTables();
        const result = await db.query(`
            SELECT lq.*, COALESCE(lp.total_pedidos, 0) as total_pedidos, COALESCE(ds.total_dropshipping, 0) as total_dropshipping
            FROM (
                SELECT
                    l.id, l.codigo, l.secuencia_bodega,
                    l.total_recaudo, l.total_valor_bodega, l.total_valor_tienda,
                    l.total_ganancia, l.estado, l.fecha_creacion, l.creado_por,
                    l.aprobado_por, l.fecha_aprobacion,
                    (l.soporte_base64 IS NOT NULL AND length(l.soporte_base64) > 0) AS tiene_soporte,
                    b.nombre AS bodega_nombre
                FROM liquidaciones l
                LEFT JOIN usuariosBodega b ON l.bodega_id = b.id
            ) lq
            LEFT JOIN (
                SELECT liquidacion_id, COUNT(*) as total_pedidos
                FROM liquidacion_pedidos
                GROUP BY liquidacion_id
            ) lp ON lp.liquidacion_id = lq.id
            LEFT JOIN (
                SELECT lp.liquidacion_id, SUM(pp.cantidad * pp.precio_dropshipping) as total_dropshipping
                FROM liquidacion_pedidos lp
                JOIN pedido_productos pp ON pp.pedido_id = lp.pedido_id
                WHERE pp.es_dropshipping = TRUE
                GROUP BY lp.liquidacion_id
            ) ds ON ds.liquidacion_id = lq.id
            ORDER BY lq.fecha_creacion ASC
        `);
        res.json({ liquidaciones: result.rows });
    } catch (error) {
        console.error('Error listando liquidaciones:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// ✅ Aprobar liquidación y dispersar dinero
router.post('/aprobaciones/:id/aprobar', verificarToken, verificarAdmin, async (req, res) => {
    const client = await db.pool.connect();
    try {
        const { id } = req.params;
        await client.query('BEGIN');
        await ensureAdminWalletTable();
        await ensureLiquidacionesTables();

        const liquidacionResult = await client.query(
            'SELECT * FROM liquidaciones WHERE id = $1 FOR UPDATE',
            [id]
        );
        if (liquidacionResult.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Liquidación no encontrada' });
        }
        const liquidacion = liquidacionResult.rows[0];
        if (liquidacion.estado !== 'pendiente') {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'La liquidación no está pendiente' });
        }

        // Nota: Ya no rechazamos otras liquidaciones - cada una se maneja independientemente

        const pedidosResult = await client.query(
            `SELECT p.id, p.recaudo, p.valor_domicilio, p.tienda_id, p.flete_retenido, p.monto_flete_retenido,
                    c.costo_bodega, c.valor_domicilio AS valor_tienda_config
             FROM liquidacion_pedidos lp
             JOIN pedidos p ON lp.pedido_id = p.id
             LEFT JOIN ciudades_flete c ON p.id_ciudad = c.id_ciudad
             WHERE lp.liquidacion_id = $1`,
            [id]
        );

        const movimientosTienda = new Map();
        let gananciaTotal = 0;

        console.log('📦 Total pedidos en liquidación:', pedidosResult.rows.length);
        
        pedidosResult.rows.forEach(p => {
            console.log(`📋 Pedido ${p.id}: tienda_id=${p.tienda_id}, recaudo=${p.recaudo}, valor_tienda_config=${p.valor_tienda_config}`);
            
            const recaudo = parseFloat(p.recaudo) || 0;
            const valorTiendaConfig = parseFloat(p.valor_tienda_config) || 0;
            const costoBodega = parseFloat(p.costo_bodega) || 0;
            const valorTiendaPago = recaudo - valorTiendaConfig; // lo que queda para la tienda
            const gananciaAdmin = valorTiendaConfig - costoBodega; // ganancia para admin
            gananciaTotal += gananciaAdmin;

            if (p.tienda_id) {
                const actual = movimientosTienda.get(p.tienda_id) || { tienda_id: p.tienda_id, total_valor_tienda: 0 };
                actual.total_valor_tienda += valorTiendaPago;
                movimientosTienda.set(p.tienda_id, actual);
                console.log(`✅ Pedido ${p.id} asignado a tienda ${p.tienda_id}, valor: ${valorTiendaPago}`);
            } else {
                console.log(`⚠️ Pedido ${p.id} NO tiene tienda_id asignado`);
            }
        });

        // Actualizar pedidos a pagado e historial
        await client.query(
            `UPDATE pedidos SET estado = 'pagado', fecha_cambio_estado = CURRENT_TIMESTAMP
             WHERE id IN (SELECT pedido_id FROM liquidacion_pedidos WHERE liquidacion_id = $1)`,
            [id]
        );

        const historialInsert = `
            INSERT INTO historial_estados (pedido_id, estado_anterior, estado_nuevo, usuario)
            VALUES ($1, $2, $3, $4)
        `;

        for (const pedido of pedidosResult.rows) {
            await client.query(historialInsert, [pedido.id, 'entregada', 'pagado', 'Pago aprobado']);
        }

        // Movimientos detallados por cada pedido para las tiendas
        // Registrar INGRESO (recaudo) y SALIDA (cobro domicilio) por separado
        console.log('📊 Registrando movimientos detallados por pedido...');
        
        // Función auxiliar para obtener saldo actual de tienda
        const obtenerSaldoTienda = async (tiendaId) => {
            const result = await client.query(
                `SELECT saldo_nuevo FROM wallet_movimientos WHERE tienda_id = $1 ORDER BY fecha DESC, id DESC LIMIT 1`,
                [tiendaId]
            );
            return result.rows.length > 0 ? parseFloat(result.rows[0].saldo_nuevo) : 0;
        };
        
        for (const pedido of pedidosResult.rows) {
            if (!pedido.tienda_id) {
                console.log(`⚠️ Pedido ${pedido.id} NO tiene tienda_id, saltando...`);
                continue;
            }
            
            const recaudo = parseFloat(pedido.recaudo) || 0;
            const valorDomicilio = parseFloat(pedido.valor_tienda_config) || 0; // Esto es el valor_domicilio configurado
            const guia = pedido.id;
            const fleteRetenido = pedido.flete_retenido || false;
            const montoFleteRetenido = parseFloat(pedido.monto_flete_retenido) || 0;
            
            // 🔒 CASO ESPECIAL: Pedido con flete retenido (sin recaudo o recaudo insuficiente)
            if (fleteRetenido && montoFleteRetenido > 0) {
                // 1. Descontar definitivamente el flete retenido de la wallet
                const saldoAnterior = await obtenerSaldoTienda(pedido.tienda_id);
                const saldoNuevo = saldoAnterior - montoFleteRetenido;
                
                await client.query(
                    `INSERT INTO wallet_movimientos (
                        tienda_id, tipo, monto, motivo, descripcion,
                        saldo_anterior, saldo_nuevo, pedido_id
                    ) VALUES ($1, 'salida', $2, $3, $4, $5, $6, $7)`,
                    [
                        pedido.tienda_id,
                        montoFleteRetenido,
                        'Cobro Flete (Sin Recaudo)',
                        `GUIA: ${guia} - Flete descontado de wallet (pedido sin recaudo)`,
                        saldoAnterior,
                        saldoNuevo,
                        guia
                    ]
                );
                
                // 2. Marcar el pedido como flete ya no retenido
                await client.query(
                    `UPDATE pedidos SET flete_retenido = false WHERE id = $1`,
                    [guia]
                );
                
                console.log(`🔒 FLETE RETENIDO descontado: Guía ${guia}, Flete $${montoFleteRetenido} descontado de wallet`);
                
                // Si hay recaudo parcial, registrarlo como ingreso
                if (recaudo > 0) {
                    const saldoAnteriorRecaudo = await obtenerSaldoTienda(pedido.tienda_id);
                    const saldoNuevoRecaudo = saldoAnteriorRecaudo + recaudo;
                    
                    await client.query(
                        `INSERT INTO wallet_movimientos (
                            tienda_id, tipo, monto, motivo, descripcion,
                            saldo_anterior, saldo_nuevo, pedido_id
                        ) VALUES ($1, 'ingreso', $2, $3, $4, $5, $6, $7)`,
                        [
                            pedido.tienda_id,
                            recaudo,
                            'Recaudo Parcial',
                            `GUIA: ${guia} - Recaudo parcial (flete pagado por tienda)`,
                            saldoAnteriorRecaudo,
                            saldoNuevoRecaudo,
                            guia
                        ]
                    );
                    console.log(`✅ RECAUDO PARCIAL registrado: Guía ${guia}, Recaudo $${recaudo}`);
                }
                
                continue; // Saltar al siguiente pedido
            }
            
            // CASO NORMAL: Pedido con recaudo completo
            // 1. INGRESO: Recaudo total de la guía
            if (recaudo > 0) {
                const saldoAnterior = await obtenerSaldoTienda(pedido.tienda_id);
                const saldoNuevo = saldoAnterior + recaudo;
                
                await client.query(
                    `INSERT INTO wallet_movimientos (
                        tienda_id, tipo, monto, motivo, descripcion,
                        saldo_anterior, saldo_nuevo
                    ) VALUES ($1, 'ingreso', $2, $3, $4, $5, $6)`,
                    [
                        pedido.tienda_id,
                        recaudo,
                        'Recaudo',
                        `GUIA: ${guia} - Recaudo por entrega`,
                        saldoAnterior,
                        saldoNuevo
                    ]
                );
                console.log(`✅ INGRESO registrado: Guía ${guia}, Recaudo $${recaudo}`);
            }
            
            // 2. SALIDA: Cobro del valor domicilio (flete)
            if (valorDomicilio > 0) {
                const saldoAnterior = await obtenerSaldoTienda(pedido.tienda_id);
                const saldoNuevo = saldoAnterior - valorDomicilio;
                
                await client.query(
                    `INSERT INTO wallet_movimientos (
                        tienda_id, tipo, monto, motivo, descripcion,
                        saldo_anterior, saldo_nuevo
                    ) VALUES ($1, 'salida', $2, $3, $4, $5, $6)`,
                    [
                        pedido.tienda_id,
                        valorDomicilio,
                        'Cobro Domicilio',
                        `GUIA: ${guia} - Cobro por servicio de envío`,
                        saldoAnterior,
                        saldoNuevo
                    ]
                );
                console.log(`✅ SALIDA registrada: Guía ${guia}, Domicilio $${valorDomicilio}`);
            }
        }
        
        console.log('✅ Todos los movimientos detallados registrados');

        // ===== DISPERSION DROPSHIPPING =====
        // Transferir pago dropshipping de tienda vendedora a tienda dueña
        const dropshippingItemsResult = await client.query(
            `SELECT 
                pp.pedido_id,
                pp.producto_id,
                pp.cantidad,
                pp.precio_dropshipping,
                pp.tienda_origen_id as tienda_duena_id,
                p.nombre as producto_nombre,
                ped.tienda_id as tienda_vendedora_id
             FROM pedido_productos pp
             JOIN productos p ON pp.producto_id = p.id
             JOIN pedidos ped ON pp.pedido_id = ped.id
             JOIN liquidacion_pedidos lp ON lp.pedido_id = ped.id
             WHERE lp.liquidacion_id = $1
               AND pp.es_dropshipping = TRUE`,
            [id]
        );

        for (const item of dropshippingItemsResult.rows) {
            const cantidad = parseInt(item.cantidad) || 0;
            const precioDrop = parseFloat(item.precio_dropshipping) || 0;
            const totalDrop = cantidad * precioDrop;

            if (!item.tienda_vendedora_id || !item.tienda_duena_id || totalDrop <= 0) {
                continue;
            }

            const descripcion = `GUIA: ${item.pedido_id} - ${item.producto_nombre} x${cantidad}`;

            // Salida en tienda vendedora (tienda B)
            const saldoAnteriorVendedora = await obtenerSaldoTienda(item.tienda_vendedora_id);
            const saldoNuevoVendedora = saldoAnteriorVendedora - totalDrop;
            await client.query(
                `INSERT INTO wallet_movimientos (
                    tienda_id, tipo, monto, motivo, descripcion,
                    saldo_anterior, saldo_nuevo, pedido_id
                ) VALUES ($1, 'salida', $2, $3, $4, $5, $6, $7)`,
                [
                    item.tienda_vendedora_id,
                    totalDrop,
                    'Pago Dropshipping',
                    descripcion,
                    saldoAnteriorVendedora,
                    saldoNuevoVendedora,
                    item.pedido_id
                ]
            );

            // Ingreso en tienda dueña (tienda A)
            const saldoAnteriorDuena = await obtenerSaldoTienda(item.tienda_duena_id);
            const saldoNuevoDuena = saldoAnteriorDuena + totalDrop;
            await client.query(
                `INSERT INTO wallet_movimientos (
                    tienda_id, tipo, monto, motivo, descripcion,
                    saldo_anterior, saldo_nuevo, pedido_id
                ) VALUES ($1, 'ingreso', $2, $3, $4, $5, $6, $7)`,
                [
                    item.tienda_duena_id,
                    totalDrop,
                    'Ingreso Dropshipping',
                    descripcion,
                    saldoAnteriorDuena,
                    saldoNuevoDuena,
                    item.pedido_id
                ]
            );

            // Registrar en liquidacion_dropshipping
            await client.query(
                `INSERT INTO liquidacion_dropshipping (
                    liquidacion_id, pedido_id, producto_id,
                    tienda_vendedora_id, tienda_dueña_id,
                    cantidad, precio_dropshipping, total, pagado
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)`,
                [
                    id,
                    item.pedido_id,
                    item.producto_id,
                    item.tienda_vendedora_id,
                    item.tienda_duena_id,
                    cantidad,
                    precioDrop,
                    totalDrop
                ]
            );
        }

        // Movimiento wallet admin
        if (gananciaTotal !== 0) {
            const saldoAnteriorAdmin = await obtenerSaldoAdmin(client);
            const saldoNuevoAdmin = saldoAnteriorAdmin + gananciaTotal;
            await client.query(
                `INSERT INTO admin_wallet_movimientos (
                    tipo, monto, motivo, descripcion, saldo_anterior, saldo_nuevo
                ) VALUES ('ingreso', $1, $2, $3, $4, $5)`,
                [
                    gananciaTotal,
                    'Ganancia liquidación aprobada',
                    'Ganancia por liquidación aprobada',
                    saldoAnteriorAdmin,
                    saldoNuevoAdmin
                ]
            );
        }

        // Marcar liquidación como aprobada
        await client.query(
            `UPDATE liquidaciones SET estado = 'aprobada', aprobado_por = $1, fecha_aprobacion = CURRENT_TIMESTAMP WHERE id = $2`,
            [req.usuario?.email || 'Admin', id]
        );

        await client.query('COMMIT');

        res.json({ mensaje: 'Liquidación aprobada y dispersión realizada' });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error aprobando liquidación:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    } finally {
        client.release();
    }
});

// ❌ Rechazar liquidación pendiente
router.post('/aprobaciones/:id/rechazar', verificarToken, verificarAdmin, async (req, res) => {
    const client = await db.pool.connect();
    try {
        const { id } = req.params;
        await client.query('BEGIN');
        await ensureLiquidacionesTables();

        const liquidacionResult = await client.query(
            'SELECT * FROM liquidaciones WHERE id = $1 FOR UPDATE',
            [id]
        );
        if (liquidacionResult.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Liquidación no encontrada' });
        }
        const liquidacion = liquidacionResult.rows[0];
        if (liquidacion.estado !== 'pendiente') {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'La liquidación no está pendiente' });
        }

        await client.query(
            `UPDATE liquidaciones
             SET estado = 'rechazada', aprobado_por = $1, fecha_aprobacion = CURRENT_TIMESTAMP
             WHERE id = $2`,
            [req.usuario?.email || 'Admin', id]
        );

        await client.query('COMMIT');
        res.json({ mensaje: 'Liquidación rechazada' });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error rechazando liquidación:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    } finally {
        client.release();
    }
});

// 📎 Obtener soporte de liquidación
router.get('/aprobaciones/:id/soporte', verificarToken, verificarAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        await ensureLiquidacionesTables();
        const result = await db.query(
            `SELECT soporte_nombre, soporte_mime, soporte_base64
             FROM liquidaciones WHERE id = $1`,
            [id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Liquidación no encontrada' });
        }
        const soporte = result.rows[0];
        let mime = soporte.soporte_mime || null;
        if (!mime && soporte.soporte_nombre) {
            const ext = soporte.soporte_nombre.toLowerCase().split('.').pop();
            if (ext === 'png') mime = 'image/png';
            if (ext === 'jpg' || ext === 'jpeg') mime = 'image/jpeg';
            if (ext === 'webp') mime = 'image/webp';
        }
        res.json({
            nombre: soporte.soporte_nombre,
            mime,
            base64: soporte.soporte_base64 ? soporte.soporte_base64.replace(/\s/g, '') : null
        });
    } catch (error) {
        console.error('Error obteniendo soporte:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// 🗑️ Eliminar liquidación rechazada
router.delete('/aprobaciones/:id', verificarToken, verificarAdmin, async (req, res) => {
    const client = await db.pool.connect();
    try {
        const { id } = req.params;
        await client.query('BEGIN');
        await ensureLiquidacionesTables();

        const liquidacionResult = await client.query(
            'SELECT estado FROM liquidaciones WHERE id = $1 FOR UPDATE',
            [id]
        );
        if (liquidacionResult.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Liquidación no encontrada' });
        }
        const estado = liquidacionResult.rows[0].estado;
        if (estado !== 'rechazada' && estado !== 'pendiente') {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'Solo se pueden eliminar liquidaciones pendientes o rechazadas' });
        }

        await client.query('DELETE FROM liquidacion_pedidos WHERE liquidacion_id = $1', [id]);
        await client.query('DELETE FROM liquidaciones WHERE id = $1', [id]);

        await client.query('COMMIT');
        res.json({ mensaje: 'Liquidación eliminada' });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error eliminando liquidación:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    } finally {
        client.release();
    }
});

module.exports = router;
