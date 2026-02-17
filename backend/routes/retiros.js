const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const { verificarToken, verificarAdmin } = require('../middleware/auth');

// =====================================================
// CONSTANTES DE COMISIONES
// =====================================================
const RETIRO_MINIMO_SIN_COMISION = 150000; // $150.000
const COMISION_RETIRO_BAJO = 3000;          // $3.000 si retira menos de 150k
const COMISION_RETIRO_EXTRA = 3000;         // $3.000 segundo retiro del día
const PORCENTAJE_4X1000 = 0.004;            // 4x1000 = 0.4%

// =====================================================
// HELPER: Verificar si el usuario tiene acceso a la tienda
// =====================================================
function verificarAccesoTienda(usuario, tiendaId) {
    // Admin tiene acceso a todo
    if (usuario.es_admin || usuario.esAdmin) return true;
    // Para tiendas, el ID del usuario ES el ID de la tienda
    if (usuario.tipo === 'tienda' && usuario.id === parseInt(tiendaId)) return true;
    return false;
}

// Helper: Obtener saldo de la tienda desde wallet_movimientos (último saldo_nuevo)
async function obtenerSaldoTienda(tiendaId) {
    const result = await pool.query(`
        SELECT saldo_nuevo as saldo_actual
        FROM wallet_movimientos 
        WHERE tienda_id = $1 
        ORDER BY fecha DESC, id DESC 
        LIMIT 1
    `, [tiendaId]);
    return result.rows.length > 0 ? parseFloat(result.rows[0].saldo_actual) : 0;
}

// Helper: Contar retiros aprobados de hoy
async function contarRetirosHoy(tiendaId) {
    const result = await pool.query(`
        SELECT COUNT(*) as cantidad
        FROM retiros 
        WHERE tienda_id = $1 
        AND DATE(fecha_solicitud) = CURRENT_DATE
        AND estado IN ('pendiente', 'aprobado')
    `, [tiendaId]);
    return parseInt(result.rows[0].cantidad) || 0;
}

// Helper: Obtener info de tienda (aplica_4x1000)
async function obtenerInfoTienda(tiendaId) {
    const result = await pool.query(`
        SELECT id, nombre_comercial, aplica_4x1000
        FROM usuario_tienda 
        WHERE id = $1
    `, [tiendaId]);
    return result.rows[0] || null;
}

// Helper: Calcular comisiones de un retiro
function calcularComisiones(valor, aplica4x1000, retirosHoy) {
    let comisionBajoMonto = 0;
    let comision4x1000 = 0;
    let comisionRetiroExtra = 0;
    
    // 1. Comisión por retiro menor a $150.000
    if (valor < RETIRO_MINIMO_SIN_COMISION) {
        comisionBajoMonto = COMISION_RETIRO_BAJO;
    }
    
    // 2. Comisión 4x1000 si aplica
    if (aplica4x1000) {
        comision4x1000 = Math.round(valor * PORCENTAJE_4X1000);
    }
    
    // 3. Comisión por segundo retiro del día (el primero es gratis)
    if (retirosHoy >= 1) {
        comisionRetiroExtra = COMISION_RETIRO_EXTRA;
    }
    
    const totalComisiones = comisionBajoMonto + comision4x1000 + comisionRetiroExtra;
    const valorNeto = valor - totalComisiones;
    
    return {
        valor_solicitado: valor,
        comision_bajo_monto: comisionBajoMonto,
        comision_4x1000: comision4x1000,
        comision_retiro_extra: comisionRetiroExtra,
        total_comisiones: totalComisiones,
        valor_a_recibir: valorNeto,
        es_retiro_gratis: retirosHoy === 0,
        retiros_hoy: retirosHoy
    };
}

// =====================================================
// CUENTAS BANCARIAS
// =====================================================

// Obtener cuentas bancarias de una tienda
router.get('/cuentas/:tiendaId', verificarToken, async (req, res) => {
    try {
        const { tiendaId } = req.params;
        
        // Verificar que el usuario tenga acceso a esta tienda
        if (!verificarAccesoTienda(req.usuario, tiendaId)) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        const result = await pool.query(
            `SELECT id, numero_cuenta, tipo_cuenta, banco, titular, cedula_titular, activa, fecha_creacion
             FROM cuentas_bancarias 
             WHERE tienda_id = $1 AND activa = true
             ORDER BY fecha_creacion DESC`,
            [tiendaId]
        );
        
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener cuentas bancarias:', error);
        res.status(500).json({ error: 'Error al obtener cuentas bancarias' });
    }
});

// Crear cuenta bancaria
router.post('/cuentas', verificarToken, async (req, res) => {
    try {
        const { tienda_id, numero_cuenta, tipo_cuenta, banco, titular, cedula_titular } = req.body;
        
        // Verificar que el usuario tenga acceso a esta tienda
        if (!verificarAccesoTienda(req.usuario, tienda_id)) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        // Validar campos requeridos
        if (!numero_cuenta || !tipo_cuenta || !banco || !titular || !cedula_titular) {
            return res.status(400).json({ error: 'Todos los campos son requeridos' });
        }
        
        // Verificar que no exista una cuenta igual
        const existe = await pool.query(
            `SELECT id FROM cuentas_bancarias 
             WHERE tienda_id = $1 AND numero_cuenta = $2 AND banco = $3 AND activa = true`,
            [tienda_id, numero_cuenta, banco]
        );
        
        if (existe.rows.length > 0) {
            return res.status(400).json({ error: 'Esta cuenta bancaria ya está registrada' });
        }
        
        const result = await pool.query(
            `INSERT INTO cuentas_bancarias (tienda_id, numero_cuenta, tipo_cuenta, banco, titular, cedula_titular)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING *`,
            [tienda_id, numero_cuenta, tipo_cuenta, banco, titular, cedula_titular]
        );
        
        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error('Error al crear cuenta bancaria:', error);
        res.status(500).json({ error: 'Error al crear cuenta bancaria' });
    }
});

// Eliminar cuenta bancaria (soft delete)
router.delete('/cuentas/:id', verificarToken, async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar propiedad de la cuenta
        const cuenta = await pool.query(
            'SELECT tienda_id FROM cuentas_bancarias WHERE id = $1',
            [id]
        );
        
        if (cuenta.rows.length === 0) {
            return res.status(404).json({ error: 'Cuenta no encontrada' });
        }
        
        if (!verificarAccesoTienda(req.usuario, cuenta.rows[0].tienda_id)) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        // Verificar que no haya retiros pendientes con esta cuenta
        const retirosPendientes = await pool.query(
            `SELECT id FROM retiros WHERE cuenta_bancaria_id = $1 AND estado = 'pendiente'`,
            [id]
        );
        
        if (retirosPendientes.rows.length > 0) {
            return res.status(400).json({ error: 'No se puede eliminar una cuenta con retiros pendientes' });
        }
        
        await pool.query(
            'UPDATE cuentas_bancarias SET activa = false WHERE id = $1',
            [id]
        );
        
        res.json({ mensaje: 'Cuenta eliminada correctamente' });
    } catch (error) {
        console.error('Error al eliminar cuenta bancaria:', error);
        res.status(500).json({ error: 'Error al eliminar cuenta bancaria' });
    }
});

// =====================================================
// RETIROS
// =====================================================

// Helper: Obtener flete retenido por pedidos sin recaudo
async function obtenerFleteRetenido(tiendaId) {
    const result = await pool.query(`
        SELECT COALESCE(SUM(monto_flete_retenido), 0) as total_retenido,
               COUNT(*) as pedidos_count
        FROM pedidos 
        WHERE tienda_id = $1 
        AND flete_retenido = true 
        AND estado NOT IN ('cancelado', 'devolucion', 'devuelta', 'pagado')
    `, [tiendaId]);
    return {
        total: parseFloat(result.rows[0].total_retenido) || 0,
        pedidos: parseInt(result.rows[0].pedidos_count) || 0
    };
}

// Obtener saldo disponible para retiro (descontando retiros pendientes Y flete retenido)
router.get('/saldo-disponible/:tiendaId', verificarToken, async (req, res) => {
    try {
        const { tiendaId } = req.params;
        
        // Verificar acceso
        if (!verificarAccesoTienda(req.usuario, tiendaId)) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        // Obtener info de tienda
        const tienda = await obtenerInfoTienda(tiendaId);
        if (!tienda) {
            return res.status(404).json({ error: 'Tienda no encontrada' });
        }
        
        // Obtener saldo actual de la tienda desde wallet_movimientos
        const saldoActual = await obtenerSaldoTienda(tiendaId);
        
        // Obtener suma de retiros pendientes
        const retirosPendientes = await pool.query(
            `SELECT COALESCE(SUM(valor), 0) as total_pendiente
             FROM retiros 
             WHERE tienda_id = $1 AND estado = 'pendiente'`,
            [tiendaId]
        );
        
        const totalPendiente = parseFloat(retirosPendientes.rows[0].total_pendiente) || 0;
        
        // 🔒 Obtener flete retenido por pedidos sin recaudo
        const fleteRetenido = await obtenerFleteRetenido(tiendaId);
        
        // Saldo disponible = Saldo actual - Retiros pendientes - Flete retenido
        const saldoDisponible = saldoActual - totalPendiente - fleteRetenido.total;
        
        // Contar retiros de hoy
        const retirosHoy = await contarRetirosHoy(tiendaId);
        
        res.json({
            saldo_actual: saldoActual,
            retiros_pendientes: totalPendiente,
            flete_retenido: fleteRetenido.total,
            pedidos_con_flete_retenido: fleteRetenido.pedidos,
            saldo_disponible: Math.max(0, saldoDisponible),
            aplica_4x1000: tienda.aplica_4x1000 || false,
            retiros_hoy: retirosHoy,
            retiro_gratis_disponible: retirosHoy === 0,
            minimo_sin_comision: RETIRO_MINIMO_SIN_COMISION
        });
    } catch (error) {
        console.error('Error al obtener saldo disponible:', error);
        res.status(500).json({ error: 'Error al obtener saldo disponible' });
    }
});

// Calcular comisiones antes de solicitar (para mostrar preview)
router.post('/calcular-comisiones', verificarToken, async (req, res) => {
    try {
        const { tienda_id, valor } = req.body;
        
        // Verificar acceso
        if (!verificarAccesoTienda(req.usuario, tienda_id)) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        // Obtener info de tienda
        const tienda = await obtenerInfoTienda(tienda_id);
        if (!tienda) {
            return res.status(404).json({ error: 'Tienda no encontrada' });
        }
        
        // Contar retiros de hoy
        const retirosHoy = await contarRetirosHoy(tienda_id);
        
        // Calcular comisiones
        const comisiones = calcularComisiones(valor, tienda.aplica_4x1000, retirosHoy);
        
        res.json(comisiones);
    } catch (error) {
        console.error('Error al calcular comisiones:', error);
        res.status(500).json({ error: 'Error al calcular comisiones' });
    }
});

// Solicitar retiro
router.post('/solicitar', verificarToken, async (req, res) => {
    try {
        const { tienda_id, cuenta_bancaria_id, valor } = req.body;
        
        // Verificar acceso
        if (!verificarAccesoTienda(req.usuario, tienda_id)) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        // Validar valor
        if (!valor || valor <= 0) {
            return res.status(400).json({ error: 'El valor debe ser mayor a 0' });
        }
        
        // Obtener info de tienda
        const tienda = await obtenerInfoTienda(tienda_id);
        if (!tienda) {
            return res.status(404).json({ error: 'Tienda no encontrada' });
        }
        
        // Verificar que la cuenta bancaria pertenezca a la tienda
        const cuenta = await pool.query(
            'SELECT id FROM cuentas_bancarias WHERE id = $1 AND tienda_id = $2 AND activa = true',
            [cuenta_bancaria_id, tienda_id]
        );
        
        if (cuenta.rows.length === 0) {
            return res.status(400).json({ error: 'Cuenta bancaria no válida' });
        }
        
        // Verificar saldo disponible (incluyendo retiros pendientes Y flete retenido)
        const saldoActual = await obtenerSaldoTienda(tienda_id);
        
        const retirosPendientesResult = await pool.query(
            `SELECT COALESCE(SUM(valor), 0) as total_pendiente
             FROM retiros 
             WHERE tienda_id = $1 AND estado = 'pendiente'`,
            [tienda_id]
        );
        
        const totalPendiente = parseFloat(retirosPendientesResult.rows[0].total_pendiente) || 0;
        
        // 🔒 Obtener flete retenido por pedidos sin recaudo
        const fleteRetenido = await obtenerFleteRetenido(tienda_id);
        
        // Saldo disponible = Saldo actual - Retiros pendientes - Flete retenido
        const saldoDisponible = saldoActual - totalPendiente - fleteRetenido.total;
        
        if (valor > saldoDisponible) {
            return res.status(400).json({ 
                error: `Saldo insuficiente. Disponible: $${Math.max(0, saldoDisponible).toLocaleString('es-CO')}${fleteRetenido.total > 0 ? ` (Tienes $${fleteRetenido.total.toLocaleString('es-CO')} retenido por ${fleteRetenido.pedidos} pedido(s) sin recaudo)` : ''}` 
            });
        }
        
        // Calcular comisiones
        const retirosHoy = await contarRetirosHoy(tienda_id);
        const comisiones = calcularComisiones(valor, tienda.aplica_4x1000, retirosHoy);
        
        // Verificar que el valor neto sea positivo
        if (comisiones.valor_a_recibir <= 0) {
            return res.status(400).json({ 
                error: 'El valor a recibir después de comisiones debe ser mayor a 0' 
            });
        }
        
        // Crear solicitud de retiro con info de comisiones
        const result = await pool.query(
            `INSERT INTO retiros (tienda_id, cuenta_bancaria_id, valor, comision_bajo_monto, comision_4x1000, comision_retiro_extra, total_comisiones, valor_neto)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             RETURNING *`,
            [
                tienda_id, 
                cuenta_bancaria_id, 
                valor,
                comisiones.comision_bajo_monto,
                comisiones.comision_4x1000,
                comisiones.comision_retiro_extra,
                comisiones.total_comisiones,
                comisiones.valor_a_recibir
            ]
        );
        
        res.status(201).json({
            mensaje: 'Solicitud de retiro creada exitosamente',
            retiro: result.rows[0],
            desglose: comisiones
        });
    } catch (error) {
        console.error('Error al solicitar retiro:', error);
        res.status(500).json({ error: 'Error al solicitar retiro' });
    }
});

// Obtener retiros (admin: todos, tienda: solo los suyos)
router.get('/', verificarToken, async (req, res) => {
    try {
        let query;
        let params = [];
        
        if (req.usuario.es_admin || req.usuario.esAdmin) {
            // Admin ve todos los retiros
            query = `
                SELECT r.*, 
                       t.nombre_comercial as tienda_nombre,
                       cb.numero_cuenta, cb.tipo_cuenta, cb.banco, cb.titular, cb.cedula_titular,
                       (SELECT COUNT(*) FROM soportes_retiro WHERE retiro_id = r.id) as soportes_count
                FROM retiros r
                JOIN usuario_tienda t ON r.tienda_id = t.id
                JOIN cuentas_bancarias cb ON r.cuenta_bancaria_id = cb.id
                ORDER BY 
                    CASE WHEN r.estado = 'pendiente' THEN 0 ELSE 1 END,
                    r.fecha_solicitud DESC
            `;
        } else {
            // Tienda ve solo sus retiros (con conteo de soportes)
            query = `
                SELECT r.*, 
                       cb.numero_cuenta, cb.tipo_cuenta, cb.banco, cb.titular, cb.cedula_titular,
                       (SELECT COUNT(*) FROM soportes_retiro WHERE retiro_id = r.id) as soportes_count
                FROM retiros r
                JOIN cuentas_bancarias cb ON r.cuenta_bancaria_id = cb.id
                WHERE r.tienda_id = $1
                ORDER BY r.fecha_solicitud DESC
            `;
            params = [req.usuario.id];
        }
        
        const result = await pool.query(query, params);
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener retiros:', error);
        res.status(500).json({ error: 'Error al obtener retiros' });
    }
});

// Obtener retiros pendientes (solo admin)
router.get('/pendientes', verificarToken, async (req, res) => {
    try {
        if (!req.usuario.es_admin && !req.usuario.esAdmin) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        const result = await pool.query(`
            SELECT r.*, 
                   t.nombre_comercial as tienda_nombre,
                   cb.numero_cuenta, cb.tipo_cuenta, cb.banco, cb.titular, cb.cedula_titular
            FROM retiros r
            JOIN usuario_tienda t ON r.tienda_id = t.id
            JOIN cuentas_bancarias cb ON r.cuenta_bancaria_id = cb.id
            WHERE r.estado = 'pendiente'
            ORDER BY r.fecha_solicitud ASC
        `);
        
        res.json(result.rows);
    } catch (error) {
        console.error('Error al obtener retiros pendientes:', error);
        res.status(500).json({ error: 'Error al obtener retiros pendientes' });
    }
});

// Aprobar retiro (solo admin) - Ahora acepta soportes de pago
router.put('/:id/aprobar', verificarToken, async (req, res) => {
    // Verificar permisos primero
    if (!req.usuario.es_admin && !req.usuario.esAdmin) {
        return res.status(403).json({ error: 'No autorizado' });
    }
    
    const { id } = req.params;
    const { observaciones, soportes } = req.body;
    
    let client;
    try {
        client = await pool.getClient();
    } catch (connError) {
        console.error('Error conectando a DB:', connError);
        return res.status(500).json({ error: 'Error de conexión a base de datos' });
    }
    
    try {
        await client.query('BEGIN');
        
        // Obtener datos del retiro
        const retiro = await client.query(
            `SELECT * FROM retiros WHERE id = $1 AND estado = 'pendiente' FOR UPDATE`,
            [id]
        );
        
        if (retiro.rows.length === 0) {
            await client.query('ROLLBACK');
            client.release();
            return res.status(404).json({ error: 'Retiro no encontrado o ya procesado' });
        }
        
        const { tienda_id, valor } = retiro.rows[0];
        
        // Verificar saldo suficiente
        const saldoActual = await obtenerSaldoTienda(tienda_id);
        
        if (saldoActual < parseFloat(valor)) {
            await client.query('ROLLBACK');
            client.release();
            return res.status(400).json({ error: 'La tienda no tiene saldo suficiente' });
        }
        
        // Obtener saldo anterior para el movimiento
        const saldoAnterior = saldoActual;
        const saldoNuevo = saldoActual - parseFloat(valor);
        
        // Registrar salida en wallet_movimientos
        await client.query(
            `INSERT INTO wallet_movimientos (tienda_id, tipo, monto, motivo, descripcion, saldo_anterior, saldo_nuevo)
             VALUES ($1, 'salida', $2, 'Retiro aprobado', $3, $4, $5)`,
            [tienda_id, valor, `Retiro #${id} - ${observaciones || 'Aprobado'}`, saldoAnterior, saldoNuevo]
        );
        
        // Actualizar estado del retiro
        await client.query(
            `UPDATE retiros 
             SET estado = 'aprobado', 
                 fecha_respuesta = CURRENT_TIMESTAMP,
                 respondido_por = $1,
                 observaciones = $2
             WHERE id = $3`,
            [req.usuario.id, observaciones, id]
        );
        
        // Guardar soportes de pago si existen
        if (soportes && Array.isArray(soportes) && soportes.length > 0) {
            for (const soporte of soportes) {
                await client.query(
                    `INSERT INTO soportes_retiro (retiro_id, nombre_archivo, url_archivo, tipo_archivo)
                     VALUES ($1, $2, $3, $4)`,
                    [id, soporte.nombre || 'Soporte', soporte.url, soporte.tipo || 'image/jpeg']
                );
            }
        }
        
        await client.query('COMMIT');
        client.release();
        
        res.json({ mensaje: 'Retiro aprobado exitosamente' });
    } catch (error) {
        if (client) {
            try { await client.query('ROLLBACK'); } catch(e) {}
            try { client.release(); } catch(e) {}
        }
        console.error('Error al aprobar retiro:', error);
        res.status(500).json({ error: 'Error al aprobar retiro: ' + error.message });
    }
});

// Rechazar retiro (solo admin)
router.put('/:id/rechazar', verificarToken, async (req, res) => {
    try {
        if (!req.usuario.es_admin && !req.usuario.esAdmin) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        const { id } = req.params;
        const { observaciones } = req.body;
        
        const result = await pool.query(
            `UPDATE retiros 
             SET estado = 'rechazado', 
                 fecha_respuesta = CURRENT_TIMESTAMP,
                 respondido_por = $1,
                 observaciones = $2
             WHERE id = $3 AND estado = 'pendiente'
             RETURNING *`,
            [req.usuario.id, observaciones || 'Rechazado por administrador', id]
        );
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Retiro no encontrado o ya procesado' });
        }
        
        res.json({ mensaje: 'Retiro rechazado' });
    } catch (error) {
        console.error('Error al rechazar retiro:', error);
        res.status(500).json({ error: 'Error al rechazar retiro' });
    }
});

// Estadísticas de retiros (admin)
router.get('/estadisticas', verificarToken, async (req, res) => {
    try {
        if (!req.usuario.es_admin && !req.usuario.esAdmin) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        const stats = await pool.query(`
            SELECT 
                COUNT(*) FILTER (WHERE estado = 'pendiente') as pendientes,
                COUNT(*) FILTER (WHERE estado = 'aprobado') as aprobados,
                COUNT(*) FILTER (WHERE estado = 'rechazado') as rechazados,
                COALESCE(SUM(valor) FILTER (WHERE estado = 'pendiente'), 0) as monto_pendiente,
                COALESCE(SUM(valor) FILTER (WHERE estado = 'aprobado'), 0) as monto_aprobado
            FROM retiros
        `);
        
        res.json(stats.rows[0]);
    } catch (error) {
        console.error('Error al obtener estadísticas:', error);
        res.status(500).json({ error: 'Error al obtener estadísticas' });
    }
});

// Obtener soportes de un retiro
router.get('/:id/soportes', verificarToken, async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar que el usuario tenga acceso al retiro
        const retiro = await pool.query('SELECT tienda_id FROM retiros WHERE id = $1', [id]);
        if (retiro.rows.length === 0) {
            return res.status(404).json({ error: 'Retiro no encontrado' });
        }
        
        // Si no es admin, verificar que sea su retiro
        if (!req.usuario.es_admin && !req.usuario.esAdmin) {
            if (req.usuario.id !== retiro.rows[0].tienda_id) {
                return res.status(403).json({ error: 'No autorizado' });
            }
        }
        
        const soportes = await pool.query(
            `SELECT id, nombre_archivo, url_archivo, tipo_archivo, fecha_subida
             FROM soportes_retiro WHERE retiro_id = $1 ORDER BY fecha_subida`,
            [id]
        );
        
        res.json(soportes.rows);
    } catch (error) {
        console.error('Error al obtener soportes:', error);
        res.status(500).json({ error: 'Error al obtener soportes' });
    }
});

// Agregar soporte a un retiro (admin)
router.post('/:id/soportes', verificarToken, async (req, res) => {
    try {
        if (!req.usuario.es_admin && !req.usuario.esAdmin) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        const { id } = req.params;
        const { nombre, url, tipo } = req.body;
        
        if (!url) {
            return res.status(400).json({ error: 'URL del soporte requerida' });
        }
        
        const result = await pool.query(
            `INSERT INTO soportes_retiro (retiro_id, nombre_archivo, url_archivo, tipo_archivo)
             VALUES ($1, $2, $3, $4) RETURNING *`,
            [id, nombre || 'Soporte de pago', url, tipo || 'image/jpeg']
        );
        
        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error('Error al agregar soporte:', error);
        res.status(500).json({ error: 'Error al agregar soporte' });
    }
});

// Eliminar soporte (admin)
router.delete('/soportes/:soporteId', verificarToken, async (req, res) => {
    try {
        if (!req.usuario.es_admin && !req.usuario.esAdmin) {
            return res.status(403).json({ error: 'No autorizado' });
        }
        
        const { soporteId } = req.params;
        await pool.query('DELETE FROM soportes_retiro WHERE id = $1', [soporteId]);
        
        res.json({ mensaje: 'Soporte eliminado' });
    } catch (error) {
        console.error('Error al eliminar soporte:', error);
        res.status(500).json({ error: 'Error al eliminar soporte' });
    }
});

module.exports = router;
