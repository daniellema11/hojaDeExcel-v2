const express = require('express');
const router = express.Router();
const db = require('../config/database');

// GET /api/pedidos - Obtener todos los pedidos (con filtros opcionales)
router.get('/', async (req, res) => {
  try {
    const { ciudad, estado, fecha_inicio, fecha_fin, tienda_id } = req.query;
    
    let query = `
      SELECT 
        p.*, 
        u.nombre as usuario_nombre, 
        c.nombre as ciudad_nombre, 
        c.id_Ciudad as ciudad_id,
        c.bodega_id,
        b.nombre as bodega_nombre,
        b.prefijo_guia as bodega_prefijo,
        t.nombre_comercial as tienda_nombre,
        t.cedula_nit as tienda_cedula,
        m.id as mensajero_id,
        m.nombre as mensajero_nombre,
        an.anulacion_id,
        an.anulacion_estado,
        an.anulacion_motivo,
        an.anulacion_fecha_solicitud
      FROM pedidos p 
      LEFT JOIN usuariosBodega u ON p.usuario_id = u.id 
      LEFT JOIN ciudades_flete c ON p.id_Ciudad = c.id_Ciudad
      LEFT JOIN usuariosBodega b ON c.bodega_id = b.id
      LEFT JOIN usuario_tienda t ON p.tienda_id = t.id
      LEFT JOIN mensajeros m ON p.mensajero_id = m.id
      LEFT JOIN LATERAL (
        SELECT 
          pa.id AS anulacion_id,
          pa.estado AS anulacion_estado,
          pa.motivo AS anulacion_motivo,
          pa.fecha_solicitud AS anulacion_fecha_solicitud
        FROM pedido_anulaciones pa
        WHERE pa.pedido_id = p.id
        ORDER BY pa.fecha_solicitud DESC
        LIMIT 1
      ) an ON true
      WHERE 1=1
    `;
    
    const params = [];
    let paramCount = 0;
    
    // Filtro por tienda (para el portal de tienda)
    if (tienda_id) {
      paramCount++;
      query += ` AND p.tienda_id = $${paramCount}`;
      params.push(tienda_id);
    }
    
    if (ciudad && ciudad !== 'admin') {
      paramCount++;
      query += ` AND c.nombre ILIKE $${paramCount}`;
      params.push(ciudad);
    }
    
    if (estado) {
      paramCount++;
      query += ` AND p.estado = $${paramCount}`;
      params.push(estado);
    }
    
    if (fecha_inicio) {
      paramCount++;
      query += ` AND p.fecha_subida >= $${paramCount}`;
      params.push(fecha_inicio);
    }
    
    if (fecha_fin) {
      paramCount++;
      query += ` AND p.fecha_subida <= $${paramCount}`;
      params.push(fecha_fin);
    }
    
    query += ` ORDER BY p.fecha_subida DESC`;
    
    const result = await db.query(query, params);
    
    // Obtener novedades para cada pedido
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
    console.error('Error al obtener pedidos:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/pedidos/dashboard/stats - Estadísticas completas para el dashboard admin
router.get('/dashboard/stats', async (req, res) => {
  try {
    // Usar zona horaria de Colombia para todas las consultas
    await db.query(`SET timezone TO 'America/Bogota'`);
    
    // Estadísticas principales del dashboard
    const statsQuery = `
      WITH fechas AS (
        SELECT 
          CURRENT_DATE as hoy,
          CURRENT_DATE - INTERVAL '1 day' as ayer,
          DATE_TRUNC('month', CURRENT_DATE) as inicio_mes
      )
      SELECT
        -- Pedidos de hoy (creados hoy)
        (SELECT COUNT(*) FROM pedidos WHERE DATE(fecha_subida) = CURRENT_DATE) as total_hoy,
        
        -- Entregados hoy (fecha entrega o cambio estado es hoy)
        (SELECT COUNT(*) FROM pedidos WHERE LOWER(estado) = 'entregada' 
         AND DATE(COALESCE(fecha_entrega, fecha_cambio_estado)) = CURRENT_DATE) as entregados_hoy,
        
        -- Pendientes (gestionada + reparto)
        (SELECT COUNT(*) FROM pedidos WHERE LOWER(estado) IN ('gestionada', 'reparto')) as pendientes,
        
        -- Novedades
        (SELECT COUNT(*) FROM pedidos WHERE LOWER(estado) = 'novedad') as novedades,
        
        -- Devolución
        (SELECT COUNT(*) FROM pedidos WHERE LOWER(estado) = 'devolucion') as devolucion,
        
        -- Devuelta
        (SELECT COUNT(*) FROM pedidos WHERE LOWER(estado) = 'devuelta') as devuelta,
        
        -- Cancelados
        (SELECT COUNT(*) FROM pedidos WHERE LOWER(estado) = 'cancelado') as cancelados,
        
        -- Envíos de ayer (creados ayer)
        (SELECT COUNT(*) FROM pedidos WHERE DATE(fecha_subida) = CURRENT_DATE - INTERVAL '1 day') as envios_ayer,
        
        -- Recaudo del mes (entregados + pagados del mes actual)
        (SELECT COALESCE(SUM(recaudo), 0) FROM pedidos 
         WHERE LOWER(estado) IN ('entregada', 'pagado') 
         AND DATE(COALESCE(fecha_entrega, fecha_subida)) >= DATE_TRUNC('month', CURRENT_DATE)) as recaudo_mes,
        
        -- Estadísticas por estado
        (SELECT COUNT(*) FROM pedidos WHERE LOWER(estado) = 'gestionada') as est_gestionada,
        (SELECT COUNT(*) FROM pedidos WHERE LOWER(estado) = 'reparto') as est_reparto,
        (SELECT COUNT(*) FROM pedidos WHERE LOWER(estado) = 'entregada') as est_entregada,
        (SELECT COUNT(*) FROM pedidos WHERE LOWER(estado) = 'aplazada') as est_aplazada,
        (SELECT COUNT(*) FROM pedidos WHERE LOWER(estado) = 'devuelta') as est_devuelta,
        (SELECT COUNT(*) FROM pedidos WHERE LOWER(estado) = 'pagado') as est_pagado,
        (SELECT COUNT(*) FROM pedidos WHERE LOWER(estado) = 'solucionado') as est_solucionado,
        (SELECT COUNT(*) FROM pedidos) as total_pedidos,
        
        -- Promedio de pedidos por día (últimos 30 días)
        (SELECT COALESCE(ROUND(AVG(cnt)::numeric, 0), 0)
         FROM (SELECT COUNT(*) as cnt FROM pedidos 
               WHERE DATE(fecha_subida) >= CURRENT_DATE - INTERVAL '30 days'
               GROUP BY DATE(fecha_subida)) sub) as promedio_dia,
        
        -- Pedidos del mes actual
        (SELECT COUNT(*) FROM pedidos WHERE DATE(fecha_subida) >= DATE_TRUNC('month', CURRENT_DATE)) as pedidos_mes_actual,
        
        -- Promedio mensual (últimos 6 meses completos)
        (SELECT COALESCE(ROUND(AVG(cnt)::numeric, 0), 0)
         FROM (SELECT COUNT(*) as cnt FROM pedidos 
               WHERE DATE(fecha_subida) >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '6 months'
               AND DATE(fecha_subida) < DATE_TRUNC('month', CURRENT_DATE)
               GROUP BY DATE_TRUNC('month', fecha_subida)) sub) as promedio_mes,
        
        -- Fecha actual Colombia para debug
        TO_CHAR(NOW(), 'YYYY-MM-DD HH24:MI:SS') as fecha_colombia
    `;
    
    const statsResult = await db.query(statsQuery);
    const stats = statsResult.rows[0];
    
    // Anulaciones pendientes
    let anulacionesPendientes = 0;
    try {
      const anulacionesResult = await db.query(`
        SELECT COUNT(*) as pendientes FROM pedido_anulaciones WHERE estado = 'pendiente'
      `);
      anulacionesPendientes = parseInt(anulacionesResult.rows[0]?.pendientes || 0);
    } catch (e) { /* tabla puede no existir */ }
    
    // Retiros pendientes
    let retirosPendientes = 0;
    let retirosValor = 0;
    try {
      const retirosResult = await db.query(`
        SELECT COUNT(*) as cantidad, COALESCE(SUM(valor), 0) as valor
        FROM retiros WHERE estado = 'pendiente'
      `);
      retirosPendientes = parseInt(retirosResult.rows[0]?.cantidad || 0);
      retirosValor = parseFloat(retirosResult.rows[0]?.valor || 0);
    } catch (e) { /* tabla puede no existir */ }
    
    // Liquidaciones pendientes
    let liquidacionesPendientes = 0;
    try {
      const liqResult = await db.query(`
        SELECT COUNT(*) as cantidad FROM liquidaciones WHERE estado = 'pendiente'
      `);
      liquidacionesPendientes = parseInt(liqResult.rows[0]?.cantidad || 0);
    } catch (e) { /* tabla puede no existir */ }
    
    // Tiendas activas y saldo total
    let tiendasActivas = 0;
    let saldoTiendas = 0;
    try {
      const tiendasResult = await db.query(`
        SELECT COUNT(*) as cantidad, COALESCE(SUM(w.saldo_actual), 0) as saldo
        FROM usuario_tienda t
        LEFT JOIN (
          SELECT DISTINCT ON (tienda_id)
            tienda_id,
            saldo_nuevo as saldo_actual
          FROM wallet_movimientos
          ORDER BY tienda_id, fecha DESC, id DESC
        ) w ON t.id = w.tienda_id
        WHERE t.estado = true
      `);
      tiendasActivas = parseInt(tiendasResult.rows[0]?.cantidad || 0);
      saldoTiendas = parseFloat(tiendasResult.rows[0]?.saldo || 0);
    } catch (e) { /* tabla puede no existir */ }
    
    // Wallet admin
    let walletAdmin = 0;
    try {
      const walletResult = await db.query(`
        SELECT saldo_nuevo as saldo_actual
        FROM admin_wallet_movimientos
        ORDER BY fecha DESC, id DESC
        LIMIT 1
      `);
      walletAdmin = parseFloat(walletResult.rows[0]?.saldo_actual || 0);
    } catch (e) { /* tabla puede no existir */ }
    
    // Usar pedidos del mes actual para promedio si no hay historial
    const promedioMesReal = parseInt(stats.promedio_mes) || parseInt(stats.pedidos_mes_actual) || 0;
    
    res.json({
      // Primera fila - Estadísticas principales
      total_hoy: parseInt(stats.total_hoy || 0),
      entregados_hoy: parseInt(stats.entregados_hoy || 0),
      pendientes: parseInt(stats.pendientes || 0),
      novedades: parseInt(stats.novedades || 0),
      devolucion: parseInt(stats.devolucion || 0),
      cancelados: parseInt(stats.cancelados || 0),
      
      // Segunda fila - Financiero
      recaudo_mes: parseFloat(stats.recaudo_mes || 0),
      saldo_tiendas: saldoTiendas,
      liquidaciones_pendientes: liquidacionesPendientes,
      tiendas_activas: tiendasActivas,
      
      // Tercera fila - Adicionales
      retiros_pendientes: retirosPendientes,
      retiros_valor: retirosValor,
      anulaciones_pendientes: anulacionesPendientes,
      wallet_admin: walletAdmin,
      envios_ayer: parseInt(stats.envios_ayer || 0),
      
      // Cuarta fila - Promedios
      promedio_dia: parseInt(stats.promedio_dia || 0),
      promedio_mes: promedioMesReal,
      
      // Panel de estados de pedidos (todos)
      estadisticas: {
        gestionada: parseInt(stats.est_gestionada || 0),
        reparto: parseInt(stats.est_reparto || 0),
        entregada: parseInt(stats.est_entregada || 0),
        novedad: parseInt(stats.novedades || 0),
        aplazada: parseInt(stats.est_aplazada || 0),
        devuelta: parseInt(stats.devuelta || 0),
        devolucion: parseInt(stats.devolucion || 0),
        cancelado: parseInt(stats.cancelados || 0),
        pagado: parseInt(stats.est_pagado || 0),
        solucionado: parseInt(stats.est_solucionado || 0),
        total: parseInt(stats.total_pedidos || 0)
      },
      
      // Debug
      fecha_colombia: stats.fecha_colombia
    });
  } catch (error) {
    console.error('Error al obtener stats dashboard:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/pedidos/dashboard/grafica-mensual - Gráfica de estados por mes
router.get('/dashboard/grafica-mensual', async (req, res) => {
  try {
    // Obtener datos de los últimos 6 meses
    const result = await db.query(`
      SELECT 
        TO_CHAR(fecha_subida, 'YYYY-MM') as mes,
        estado,
        COUNT(*) as cantidad
      FROM pedidos
      WHERE fecha_subida >= NOW() - INTERVAL '6 months'
      GROUP BY TO_CHAR(fecha_subida, 'YYYY-MM'), estado
      ORDER BY mes ASC, estado
    `);
    
    // Organizar los datos por mes
    const meses = {};
    const estados = ['gestionada', 'reparto', 'entregada', 'novedad', 'aplazada', 'devuelta', 'devolucion', 'cancelado', 'pagado', 'solucionado'];
    
    result.rows.forEach(row => {
      if (!meses[row.mes]) {
        meses[row.mes] = {};
        estados.forEach(e => meses[row.mes][e] = 0);
      }
      meses[row.mes][row.estado] = parseInt(row.cantidad);
    });
    
    // Convertir a array ordenado
    const labels = Object.keys(meses).sort();
    const datasets = estados.map(estado => ({
      label: estado.charAt(0).toUpperCase() + estado.slice(1),
      data: labels.map(mes => meses[mes][estado] || 0)
    }));
    
    res.json({ labels, datasets });
  } catch (error) {
    console.error('Error al obtener gráfica mensual:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /api/pedidos/:id/anulacion - Solicitar anulación (tienda)
router.post('/:id/anulacion', async (req, res) => {
  try {
    const { id } = req.params;
    const motivo = (req.body.motivo || '').trim();

    if (!motivo) {
      return res.status(400).json({ error: 'Debes indicar el motivo de la anulación' });
    }

    const pedidoResult = await db.query(
      'SELECT id, tienda_id, estado FROM pedidos WHERE id = $1',
      [id]
    );

    if (pedidoResult.rows.length === 0) {
      return res.status(404).json({ error: 'Pedido no encontrado' });
    }

    const pedido = pedidoResult.rows[0];
    const estado = (pedido.estado || '').toLowerCase();
    const estadosNoAnulables = ['cancelado', 'devuelta', 'devolucion', 'entregada', 'pagado'];

    if (estadosNoAnulables.includes(estado)) {
      return res.status(400).json({ error: 'El pedido no se puede anular en su estado actual' });
    }

    const existente = await db.query(
      'SELECT id FROM pedido_anulaciones WHERE pedido_id = $1 AND estado = $2',
      [id, 'pendiente']
    );

    if (existente.rows.length > 0) {
      return res.status(409).json({ error: 'Ya existe una solicitud de anulación pendiente' });
    }

    const nueva = await db.query(
      `INSERT INTO pedido_anulaciones (pedido_id, tienda_id, motivo)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [id, pedido.tienda_id || null, motivo]
    );

    res.status(201).json(nueva.rows[0]);
  } catch (error) {
    console.error('Error solicitando anulación:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/pedidos/anulaciones/pendientes - Listar solicitudes pendientes (admin)
router.get('/anulaciones/pendientes', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        pa.id,
        pa.pedido_id,
        pa.motivo,
        pa.fecha_solicitud,
        p.guia,
        p.cliente,
        p.celular,
        p.estado,
        p.recaudo,
        p.valor_domicilio,
        p.total_pagar,
        c.nombre as ciudad_nombre,
        t.nombre_comercial as tienda_nombre
      FROM pedido_anulaciones pa
      JOIN pedidos p ON p.id = pa.pedido_id
      LEFT JOIN ciudades_flete c ON p.id_ciudad = c.id_ciudad
      LEFT JOIN usuario_tienda t ON p.tienda_id = t.id
      WHERE pa.estado = 'pendiente'
      ORDER BY pa.fecha_solicitud DESC
    `);

    res.json({ anulaciones: result.rows });
  } catch (error) {
    console.error('Error obteniendo anulaciones pendientes:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PUT /api/pedidos/anulaciones/:id/aprobar - Aprobar anulación (admin)
router.put('/anulaciones/:id/aprobar', async (req, res) => {
  try {
    const { id } = req.params;
    const observaciones = (req.body.observaciones || '').trim() || null;

    console.log(`🧾 Aprobar anulación: solicitud ${id}`);
    await db.query('BEGIN');

    const solicitudResult = await db.query(`
      SELECT 
        pa.*, 
        p.id as pedido_id,
        p.estado as pedido_estado,
        p.tienda_id,
        p.id_ciudad,
        p.guia,
        p.flete_retenido,
        p.monto_flete_retenido,
        c.bodega_id
      FROM pedido_anulaciones pa
      JOIN pedidos p ON p.id = pa.pedido_id
      LEFT JOIN ciudades_flete c ON p.id_ciudad = c.id_ciudad
      WHERE pa.id = $1
      FOR UPDATE OF pa, p
    `, [id]);

    if (solicitudResult.rows.length === 0) {
      await db.query('ROLLBACK');
      return res.status(404).json({ error: 'Solicitud de anulación no encontrada' });
    }

    const solicitud = solicitudResult.rows[0];
    console.log('🧾 Datos solicitud:', JSON.stringify({
      pedido_id: solicitud.pedido_id,
      pedido_estado: solicitud.pedido_estado,
      id_ciudad: solicitud.id_ciudad,
      bodega_id: solicitud.bodega_id,
      tienda_id: solicitud.tienda_id,
      flete_retenido: solicitud.flete_retenido,
      monto_flete_retenido: solicitud.monto_flete_retenido,
      guia: solicitud.guia
    }, null, 2));

    if (solicitud.estado !== 'pendiente') {
      await db.query('ROLLBACK');
      return res.status(409).json({ error: 'La solicitud ya fue gestionada' });
    }

    const estadoPedido = (solicitud.pedido_estado || '').toLowerCase();
    const estadosNoAnulables = ['cancelado', 'devuelta', 'devolucion', 'entregada', 'pagado'];
    if (estadosNoAnulables.includes(estadoPedido)) {
      await db.query('ROLLBACK');
      return res.status(400).json({ error: 'El pedido no se puede anular en su estado actual' });
    }

    // Obtener productos del pedido
    const productosResult = await db.query(
      'SELECT producto_id, cantidad FROM pedido_productos WHERE pedido_id = $1',
      [solicitud.pedido_id]
    );
    console.log(`📦 Productos en pedido ${solicitud.pedido_id}: ${productosResult.rows.length}`);

    // Si el pedido tiene productos, OBLIGATORIO devolver a inventario
    if (productosResult.rows.length > 0) {
      // Verificar que exista bodega para devolver el inventario
      if (!solicitud.bodega_id) {
        await db.query('ROLLBACK');
        return res.status(400).json({ 
          error: 'No se puede anular: el pedido tiene productos pero no tiene bodega asignada. Verifique que la ciudad del pedido tenga una bodega configurada.' 
        });
      }

      console.log(`📦 Devolviendo ${productosResult.rows.length} productos a bodega ${solicitud.bodega_id}`);
      for (const item of productosResult.rows) {
        const productoId = parseInt(item.producto_id, 10);
        const cantidad = parseInt(item.cantidad, 10) || 0;

        await db.query(
          `INSERT INTO producto_inventario (producto_id, bodega_id, stock)
           VALUES ($1, $2, 0)
           ON CONFLICT (producto_id, bodega_id) DO NOTHING`,
          [productoId, solicitud.bodega_id]
        );

        const stockResult = await db.query(
          `SELECT stock FROM producto_inventario
           WHERE producto_id = $1 AND bodega_id = $2
           FOR UPDATE`,
          [productoId, solicitud.bodega_id]
        );

        const stockAnterior = stockResult.rows[0]?.stock ?? 0;
        const stockNuevo = stockAnterior + cantidad;

        await db.query(
          `UPDATE producto_inventario
           SET stock = $1, fecha_actualizacion = CURRENT_TIMESTAMP
           WHERE producto_id = $2 AND bodega_id = $3`,
          [stockNuevo, productoId, solicitud.bodega_id]
        );

        await db.query(
          `INSERT INTO inventario_movimientos (
            producto_id, bodega_id, tipo, cantidad,
            stock_anterior, stock_nuevo, pedido_id, observacion, usuario_id
          ) VALUES ($1, $2, 'cancelacion', $3, $4, $5, $6, $7, $8)`,
          [
            productoId,
            solicitud.bodega_id,
            cantidad,
            stockAnterior,
            stockNuevo,
            solicitud.pedido_id,
            `Anulación aprobada ${solicitud.guia || solicitud.pedido_id}`,
            null
          ]
        );
      }
      console.log(`✅ Inventario devuelto correctamente`);
    } else {
      console.log(`📦 Pedido sin productos registrados (pedido antiguo), se anula sin devolver inventario`);
    }

    const pedidoActualizado = await db.query(
      `UPDATE pedidos SET
        estado = 'cancelado',
        fecha_cambio_estado = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [solicitud.pedido_id]
    );
    console.log(`✅ Pedido ${solicitud.pedido_id} actualizado a cancelado`);

    await db.query(
      `INSERT INTO historial_estados (pedido_id, estado_anterior, estado_nuevo, usuario)
       VALUES ($1, $2, $3, $4)`,
      [solicitud.pedido_id, solicitud.pedido_estado, 'cancelado', 'Admin']
    );

    if (solicitud.flete_retenido && solicitud.monto_flete_retenido > 0 && solicitud.tienda_id) {
      const saldoResult = await db.query(
        `SELECT saldo_nuevo FROM wallet_movimientos WHERE tienda_id = $1 ORDER BY fecha DESC, id DESC LIMIT 1`,
        [solicitud.tienda_id]
      );
      const saldoAnterior = parseFloat(saldoResult.rows[0]?.saldo_nuevo) || 0;
      const saldoNuevo = saldoAnterior + parseFloat(solicitud.monto_flete_retenido);
      console.log(`💰 Liberando flete: ${solicitud.monto_flete_retenido}, saldo ${saldoAnterior} -> ${saldoNuevo}`);

      await db.query(
        `INSERT INTO wallet_movimientos (tienda_id, tipo, monto, motivo, descripcion, saldo_anterior, saldo_nuevo, pedido_id)
         VALUES ($1, 'liberacion', $2, 'Flete liberado', $3, $4, $5, $6)`,
        [
          solicitud.tienda_id,
          solicitud.monto_flete_retenido,
          `Pedido ${solicitud.pedido_id} cancelado - Flete liberado`,
          saldoAnterior,
          saldoNuevo,
          solicitud.pedido_id
        ]
      );
    }

    const anulacionActualizada = await db.query(
      `UPDATE pedido_anulaciones
       SET estado = 'aprobada',
           fecha_respuesta = CURRENT_TIMESTAMP,
           respondido_por = $1,
           observaciones_admin = $2
       WHERE id = $3
       RETURNING *`,
      ['Admin', observaciones, id]
    );
    console.log(`✅ Anulación ${id} aprobada`);

    await db.query('COMMIT');

    res.json({
      anulacion: anulacionActualizada.rows[0],
      pedido: pedidoActualizado.rows[0]
    });
  } catch (error) {
    try {
      await db.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('Error al hacer ROLLBACK:', rollbackError);
    }
    console.error('Error aprobando anulación:', error);
    if (error && error.stack) {
      console.error('Stack:', error.stack);
    }
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PUT /api/pedidos/anulaciones/:id/rechazar - Rechazar anulación (admin)
router.put('/anulaciones/:id/rechazar', async (req, res) => {
  try {
    const { id } = req.params;
    const observaciones = (req.body.observaciones || '').trim();

    if (!observaciones) {
      return res.status(400).json({ error: 'Debes indicar el motivo del rechazo' });
    }

    const result = await db.query(
      `UPDATE pedido_anulaciones
       SET estado = 'rechazada',
           fecha_respuesta = CURRENT_TIMESTAMP,
           respondido_por = $1,
           observaciones_admin = $2
       WHERE id = $3 AND estado = 'pendiente'
       RETURNING *`,
      ['Admin', observaciones, id]
    );

    if (result.rows.length === 0) {
      return res.status(409).json({ error: 'La solicitud ya fue gestionada o no existe' });
    }

    res.json({ anulacion: result.rows[0] });
  } catch (error) {
    console.error('Error rechazando anulación:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/pedidos/anulaciones/historial - Historial de anulaciones gestionadas (admin)
router.get('/anulaciones/historial', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        pa.id,
        pa.pedido_id,
        pa.motivo,
        pa.estado,
        pa.fecha_solicitud,
        pa.fecha_respuesta,
        pa.respondido_por,
        pa.observaciones_admin,
        p.guia,
        p.cliente,
        p.celular,
        p.recaudo,
        c.nombre as ciudad_nombre,
        t.nombre_comercial as tienda_nombre
      FROM pedido_anulaciones pa
      JOIN pedidos p ON p.id = pa.pedido_id
      LEFT JOIN ciudades_flete c ON p.id_ciudad = c.id_ciudad
      LEFT JOIN usuario_tienda t ON p.tienda_id = t.id
      WHERE pa.estado IN ('aprobada', 'rechazada')
      ORDER BY pa.fecha_respuesta DESC
      LIMIT 100
    `);

    res.json({ historial: result.rows });
  } catch (error) {
    console.error('Error obteniendo historial anulaciones:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/pedidos/:id - Obtener un pedido específico
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const query = `
      SELECT p.*, u.nombre as usuario_nombre, c.nombre as ciudad_nombre, c.id_Ciudad as ciudad_id
      FROM pedidos p 
      LEFT JOIN usuariosBodega u ON p.usuario_id = u.id 
      LEFT JOIN ciudades_flete c ON p.id_Ciudad = c.id_Ciudad
      WHERE p.id = $1
    `;
    
    const result = await db.query(query, [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pedido no encontrado' });
    }

    const pedido = result.rows[0];

    // Obtener historial de estados
    let historialResult = await db.query(
      `SELECT estado_anterior, estado_nuevo, fecha, usuario 
       FROM historial_estados WHERE pedido_id = $1 ORDER BY fecha ASC`,
      [id]
    );

    // Si no hay historial, crear registro inicial con el estado actual
    if (historialResult.rows.length === 0) {
      await db.query(
        `INSERT INTO historial_estados (pedido_id, estado_anterior, estado_nuevo, usuario, fecha)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          id,
          null,
          pedido.estado,
          'Sistema',
          pedido.fecha_subida || new Date()
        ]
      );

      historialResult = await db.query(
        `SELECT estado_anterior, estado_nuevo, fecha, usuario 
         FROM historial_estados WHERE pedido_id = $1 ORDER BY fecha ASC`,
        [id]
      );
    }

    // Obtener novedades
    const novedadesResult = await db.query(
      `SELECT id, novedad, solucion, fecha as fecha_novedad, fecha_solucion, numero_novedad 
       FROM novedades WHERE pedido_id = $1 ORDER BY numero_novedad ASC`,
      [id]
    );

    res.json({
      ...pedido,
      historial_estados: historialResult.rows,
      novedades_bd: novedadesResult.rows
    });
  } catch (error) {
    console.error('Error al obtener pedido:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /api/pedidos - Crear un nuevo pedido (GUÍA AUTOMÁTICA basada en bodega)
router.post('/', async (req, res) => {
  try {
    const {
      cliente, celular, direccion, producto, ciudad,
      recaudo, valor_domicilio, total_pagar, programacion, color_tag, observaciones, tienda_id,
      productos
    } = req.body;

    // Validaciones básicas
    if (!cliente || !direccion || !ciudad) {
      return res.status(400).json({ error: 'Campos requeridos: cliente, direccion, ciudad' });
    }

    if (!Array.isArray(productos) || productos.length === 0) {
      return res.status(400).json({ error: 'Debes seleccionar al menos un producto' });
    }

    // Normalizar ciudad (quitar tildes para comparación)
    const ciudadNormalizada = ciudad.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

    // Obtener ciudad con su bodega asignada (búsqueda flexible sin tildes)
    const ciudadResult = await db.query(`
      SELECT c.id_ciudad, c.nombre, c.bodega_id, c.valor_domicilio,
             b.nombre as bodega_nombre, b.prefijo_guia
      FROM ciudades_flete c
      LEFT JOIN usuariosbodega b ON c.bodega_id = b.id
      WHERE LOWER(TRANSLATE(c.nombre, 'áéíóúÁÉÍÓÚñÑ', 'aeiouAEIOUnN')) = $1
         OR LOWER(c.nombre) ILIKE $2
    `, [ciudadNormalizada, ciudad]);

    if (ciudadResult.rows.length === 0) {
      return res.status(400).json({ error: `Ciudad '${ciudad}' no encontrada en el sistema` });
    }

    const ciudadData = ciudadResult.rows[0];

    // Validar que la ciudad tenga bodega asignada
    if (!ciudadData.bodega_id || !ciudadData.prefijo_guia) {
      return res.status(400).json({ 
        error: `La ciudad '${ciudadData.nombre}' no tiene bodega asignada. Contacte al administrador.` 
      });
    }

    const prefijo = ciudadData.prefijo_guia;

    // Obtener el siguiente número consecutivo para esta bodega
    const consecutivoResult = await db.query(`
      SELECT COALESCE(MAX(
        CASE 
          WHEN guia ~ ('^' || $1 || '-[0-9]+$') 
          THEN CAST(SUBSTRING(guia FROM '[0-9]+$') AS INTEGER)
          ELSE 0 
        END
      ), 0) + 1 as siguiente 
      FROM pedidos 
      WHERE guia LIKE $2
    `, [prefijo, prefijo + '-%']);
    
    const siguiente = parseInt(consecutivoResult.rows[0].siguiente);
    const guiaGenerada = `${prefijo}-${String(siguiente).padStart(3, '0')}`;
    const idGenerado = guiaGenerada;

    // SIEMPRE usar valor_domicilio de la configuración de la ciudad, no del frontend
    const valorDomicilioFinal = ciudadData.valor_domicilio || valor_domicilio || 0;
    // SIEMPRE recalcular total_pagar = Recaudo - Valor Domicilio (ignorar el valor del frontend)
    const totalPagarFinal = parseFloat(recaudo || 0) - parseFloat(valorDomicilioFinal);

    // 🔒 VALIDACIÓN DE SALDO PARA PEDIDOS SIN RECAUDO
    // Si el recaudo es 0 o menor que el valor del domicilio, el flete debe salir de la wallet de la tienda
    const recaudoNum = parseFloat(recaudo) || 0;
    const esPedidoSinRecaudo = recaudoNum === 0 || recaudoNum < valorDomicilioFinal;
    let fleteRetenido = false;
    let montoFleteRetenido = 0;

    if (esPedidoSinRecaudo && tienda_id) {
      // Calcular cuánto flete debe cubrir la tienda
      // Si recaudo = 0, la tienda paga todo el flete
      // Si recaudo < flete, la tienda paga la diferencia
      montoFleteRetenido = recaudoNum === 0 ? valorDomicilioFinal : (valorDomicilioFinal - recaudoNum);

      if (montoFleteRetenido > 0) {
        // Obtener saldo disponible de la tienda (saldo total - retenciones activas)
        const saldoResult = await db.query(`
          SELECT COALESCE(
            (SELECT saldo_nuevo FROM wallet_movimientos WHERE tienda_id = $1 ORDER BY fecha DESC, id DESC LIMIT 1), 
            0
          ) as saldo_total,
          COALESCE(
            (SELECT SUM(monto_flete_retenido) FROM pedidos 
             WHERE tienda_id = $1 AND flete_retenido = true 
             AND estado NOT IN ('cancelado', 'devolucion', 'devuelta', 'pagado')), 
            0
          ) as saldo_retenido
        `, [tienda_id]);

        const saldoTotal = parseFloat(saldoResult.rows[0].saldo_total) || 0;
        const saldoRetenido = parseFloat(saldoResult.rows[0].saldo_retenido) || 0;
        const saldoDisponible = saldoTotal - saldoRetenido;

        console.log(`💰 Tienda ${tienda_id}: Saldo total: ${saldoTotal}, Retenido: ${saldoRetenido}, Disponible: ${saldoDisponible}, Flete requerido: ${montoFleteRetenido}`);

        if (saldoDisponible < montoFleteRetenido) {
          return res.status(400).json({ 
            error: `Saldo insuficiente. Necesitas $${montoFleteRetenido.toLocaleString()} para el flete. Tu saldo disponible es $${saldoDisponible.toLocaleString()} (Saldo total: $${saldoTotal.toLocaleString()}, Retenido en otros pedidos: $${saldoRetenido.toLocaleString()})`,
            codigo: 'SALDO_INSUFICIENTE',
            saldo_disponible: saldoDisponible,
            saldo_total: saldoTotal,
            saldo_retenido: saldoRetenido,
            flete_requerido: montoFleteRetenido
          });
        }

        fleteRetenido = true;
        console.log(`🔒 Flete retenido: $${montoFleteRetenido} para pedido ${guiaGenerada} de tienda ${tienda_id}`);
      }
    }

    await db.query('BEGIN');

    const productoIds = productos
      .map((p) => parseInt(p.producto_id))
      .filter((id) => Number.isInteger(id));

    if (productoIds.length === 0) {
      await db.query('ROLLBACK');
      return res.status(400).json({ error: 'Productos inválidos en el pedido' });
    }

    const productosResult = await db.query(
      `SELECT id, tienda_id, precio_dropshipping, precio_cliente, nombre, activo
       FROM productos WHERE id = ANY($1)`,
      [productoIds]
    );

    const productosMap = new Map(productosResult.rows.map(p => [p.id, p]));

    if (productosMap.size !== productoIds.length) {
      await db.query('ROLLBACK');
      return res.status(400).json({ error: 'Uno o más productos no existen' });
    }

    const dropshippingResult = await db.query(
      `SELECT pd.producto_id, pd.precio_venta, pd.activo, p.tienda_id as tienda_origen_id, p.precio_dropshipping
       FROM producto_dropshipping pd
       JOIN productos p ON pd.producto_id = p.id
       WHERE pd.tienda_id = $1 AND pd.producto_id = ANY($2)`,
      [tienda_id || null, productoIds]
    );

    const dropshippingMap = new Map(
      dropshippingResult.rows.map(p => [p.producto_id, p])
    );

    // Validar stock por bodega antes de crear pedido
    const bodegaId = ciudadData.bodega_id;
    for (const item of productos) {
      const productoId = parseInt(item.producto_id);
      const cantidad = parseInt(item.cantidad) || 0;

      if (!Number.isInteger(productoId) || cantidad <= 0) {
        await db.query('ROLLBACK');
        return res.status(400).json({ error: 'Cantidad o producto inválido en el pedido' });
      }

      const productoInfo = productosMap.get(productoId);
      if (!productoInfo || productoInfo.activo === false) {
        await db.query('ROLLBACK');
        return res.status(400).json({ error: `Producto no disponible: ${productoInfo?.nombre || productoId}` });
      }

      const stockResult = await db.query(
        `SELECT stock FROM producto_inventario 
         WHERE producto_id = $1 AND bodega_id = $2
         FOR UPDATE`,
        [productoId, bodegaId]
      );

      const stockActual = stockResult.rows[0]?.stock ?? 0;
      if (stockActual < cantidad) {
        await db.query('ROLLBACK');
        return res.status(400).json({
          error: `Stock insuficiente en bodega ${ciudadData.bodega_nombre} para ${productoInfo.nombre}. Disponible: ${stockActual}`
        });
      }
    }

    const query = `
      INSERT INTO pedidos (
        id, guia, cliente, celular, direccion, producto, id_Ciudad,
        recaudo, valor_domicilio, total_pagar, programacion, color_tag, observaciones, tienda_id,
        flete_retenido, monto_flete_retenido
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16
      ) RETURNING *
    `;

    const result = await db.query(query, [
      idGenerado, guiaGenerada, cliente, celular || null, direccion, producto || null, ciudadData.id_ciudad,
      recaudo || 0, valorDomicilioFinal, totalPagarFinal, programacion || null,
      color_tag || 'ninguno', observaciones || null, tienda_id || null,
      fleteRetenido, montoFleteRetenido
    ]);

    const pedidoCreado = result.rows[0];

    // Descontar inventario y registrar movimientos
    for (const item of productos) {
      const productoId = parseInt(item.producto_id);
      const cantidad = parseInt(item.cantidad) || 0;
      const precioUnitario = parseFloat(item.precio_unitario) || 0;
      const productoInfo = productosMap.get(productoId);
      const dropInfo = dropshippingMap.get(productoId);

      const stockResult = await db.query(
        `SELECT stock FROM producto_inventario 
         WHERE producto_id = $1 AND bodega_id = $2
         FOR UPDATE`,
        [productoId, bodegaId]
      );

      const stockAnterior = stockResult.rows[0]?.stock ?? 0;
      const stockNuevo = stockAnterior - cantidad;

      await db.query(
        `UPDATE producto_inventario
         SET stock = $1, fecha_actualizacion = CURRENT_TIMESTAMP
         WHERE producto_id = $2 AND bodega_id = $3`,
        [stockNuevo, productoId, bodegaId]
      );

      await db.query(
        `INSERT INTO inventario_movimientos (
          producto_id, bodega_id, tipo, cantidad,
          stock_anterior, stock_nuevo, pedido_id, observacion, usuario_id
        ) VALUES ($1, $2, 'venta', $3, $4, $5, $6, $7, $8)`,
        [
          productoId,
          bodegaId,
          cantidad,
          stockAnterior,
          stockNuevo,
          pedidoCreado.id,
          `Pedido ${pedidoCreado.guia}`,
          null
        ]
      );

      await db.query(
        `INSERT INTO pedido_productos (
          pedido_id, producto_id, cantidad, precio_unitario,
          es_dropshipping, tienda_origen_id, precio_dropshipping
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          pedidoCreado.id,
          productoId,
          cantidad,
          precioUnitario,
          !!dropInfo,
          dropInfo ? dropInfo.tienda_origen_id : null,
          dropInfo ? dropInfo.precio_dropshipping : (productoInfo?.precio_dropshipping || 0)
        ]
      );
    }

    await db.query('COMMIT');

    // Registrar estado inicial en historial
    await db.query(
      `INSERT INTO historial_estados (pedido_id, estado_anterior, estado_nuevo, usuario)
       VALUES ($1, NULL, $2, $3)`,
      [pedidoCreado.id, pedidoCreado.estado, 'Sistema']
    );

    // Si se retuvo flete, registrar en wallet_movimientos como referencia (tipo retencion)
    if (fleteRetenido && tienda_id) {
      // Obtener saldo anterior
      const saldoAnteriorResult = await db.query(
        `SELECT saldo_nuevo FROM wallet_movimientos WHERE tienda_id = $1 ORDER BY fecha DESC, id DESC LIMIT 1`,
        [tienda_id]
      );
      const saldoAnterior = parseFloat(saldoAnteriorResult.rows[0]?.saldo_nuevo) || 0;

      await db.query(`
        INSERT INTO wallet_movimientos (tienda_id, tipo, monto, motivo, descripcion, saldo_anterior, saldo_nuevo, pedido_id)
        VALUES ($1, 'retencion', $2, 'Flete retenido', $3, $4, $4, $5)
      `, [tienda_id, montoFleteRetenido, `Pedido ${guiaGenerada} sin recaudo - Flete retenido`, saldoAnterior, pedidoCreado.id]);
    }

    console.log(`✅ Pedido creado: ${guiaGenerada} | Ciudad: ${ciudadData.nombre} | Bodega: ${ciudadData.bodega_nombre}${fleteRetenido ? ` | Flete retenido: $${montoFleteRetenido}` : ''}`);
    
    res.status(201).json({
      ...pedidoCreado,
      ciudad_nombre: ciudadData.nombre,
      bodega_nombre: ciudadData.bodega_nombre,
      flete_retenido: fleteRetenido,
      monto_flete_retenido: montoFleteRetenido
    });
  } catch (error) {
    try {
      await db.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('Error al hacer ROLLBACK:', rollbackError);
    }
    console.error('Error al crear pedido:', error);
    if (error.code === '23505') { // Duplicate key error
      return res.status(409).json({ error: 'Ya existe un pedido con este ID' });
    }
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PUT /api/pedidos/:id - Actualizar un pedido
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const {
      guia, cliente, celular, direccion, producto, recaudo,
      valor_domicilio, total_pagar, programacion, color_tag, observaciones, estado, mensajero_id
    } = req.body;

    // Obtener estado anterior y datos del flete retenido para el historial
    const pedidoAnteriorResult = await db.query(
      'SELECT estado, flete_retenido, monto_flete_retenido, tienda_id, mensajero_id FROM pedidos WHERE id = $1',
      [id]
    );

    if (pedidoAnteriorResult.rows.length === 0) {
      return res.status(404).json({ error: 'Pedido no encontrado' });
    }

    const pedidoAnterior = pedidoAnteriorResult.rows[0];
    const estadoAnterior = pedidoAnterior.estado;
    const mensajeroAnteriorId = pedidoAnterior.mensajero_id;

    const query = `
      UPDATE pedidos SET
        guia = $1, cliente = $2, celular = $3, direccion = $4, producto = $5,
        recaudo = $6, valor_domicilio = $7, total_pagar = $8, programacion = $9,
        color_tag = $10, observaciones = $11, estado = $12::varchar, 
        mensajero_id = $13,
        fecha_cambio_estado = CASE WHEN estado != $12::varchar THEN CURRENT_TIMESTAMP ELSE fecha_cambio_estado END,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $14
      RETURNING *
    `;

    const result = await db.query(query, [
      guia, cliente, celular, direccion, producto, recaudo, 
      valor_domicilio, total_pagar, programacion, color_tag, 
      observaciones, estado, mensajero_id || null, id
    ]);

    // Registrar cambio de estado en historial si cambió
    if (estadoAnterior !== estado) {
      await db.query(
        `INSERT INTO historial_estados (pedido_id, estado_anterior, estado_nuevo, usuario)
         VALUES ($1, $2, $3, $4)`,
        [id, estadoAnterior, estado, 'Usuario']
      );
      console.log(`📝 Registrado cambio de estado: ${estadoAnterior} → ${estado} para pedido ${id}`);

      // 🔓 LIBERAR FLETE RETENIDO si el pedido cambia a estado de cancelación
      const estadosLiberan = ['cancelado', 'devolucion', 'devuelta'];
      const estadoAnteriorNoLiberaba = !estadosLiberan.includes(estadoAnterior);
      const estadoNuevoLibera = estadosLiberan.includes(estado);

      if (pedidoAnterior.flete_retenido && pedidoAnterior.monto_flete_retenido > 0 && 
          pedidoAnterior.tienda_id && estadoAnteriorNoLiberaba && estadoNuevoLibera) {
        
        // Obtener saldo actual de la tienda
        const saldoResult = await db.query(
          `SELECT saldo_nuevo FROM wallet_movimientos WHERE tienda_id = $1 ORDER BY fecha DESC, id DESC LIMIT 1`,
          [pedidoAnterior.tienda_id]
        );
        const saldoAnterior = parseFloat(saldoResult.rows[0]?.saldo_nuevo) || 0;

        // Registrar liberación en wallet_movimientos (no afecta saldo, solo informativo)
        await db.query(`
          INSERT INTO wallet_movimientos (tienda_id, tipo, monto, motivo, descripcion, saldo_anterior, saldo_nuevo, pedido_id)
          VALUES ($1, 'liberacion', $2, 'Flete liberado', $3, $4, $4, $5)
        `, [
          pedidoAnterior.tienda_id, 
          pedidoAnterior.monto_flete_retenido, 
          `Pedido ${id} ${estado} - Flete liberado`,
          saldoAnterior,
          id
        ]);

        // Actualizar pedido para marcar flete como no retenido
        await db.query(
          `UPDATE pedidos SET flete_retenido = false WHERE id = $1`,
          [id]
        );

        console.log(`🔓 Flete liberado: $${pedidoAnterior.monto_flete_retenido} para pedido ${id} (estado: ${estado})`);
      }
    }

    // Registrar cambio de mensajero en historial si cambió
    if (String(mensajeroAnteriorId || '') !== String(mensajero_id || '')) {
      // Obtener nombres de mensajeros para el historial
      let mensajeroAnteriorNombre = 'Sin asignar';
      let mensajeroNuevoNombre = 'Sin asignar';
      
      if (mensajeroAnteriorId) {
        const anteriorResult = await db.query('SELECT nombre FROM mensajeros WHERE id = $1', [mensajeroAnteriorId]);
        if (anteriorResult.rows.length > 0) {
          mensajeroAnteriorNombre = anteriorResult.rows[0].nombre;
        }
      }
      
      if (mensajero_id) {
        const nuevoResult = await db.query('SELECT nombre FROM mensajeros WHERE id = $1', [mensajero_id]);
        if (nuevoResult.rows.length > 0) {
          mensajeroNuevoNombre = nuevoResult.rows[0].nombre;
        }
      }

      await db.query(
        `INSERT INTO historial_estados (pedido_id, estado_anterior, estado_nuevo, usuario)
         VALUES ($1, $2, $3, $4)`,
        [id, `Mensajero: ${mensajeroAnteriorNombre}`, `Mensajero: ${mensajeroNuevoNombre}`, 'Reasignación']
      );
      console.log(`🏍️ Cambio de mensajero: ${mensajeroAnteriorNombre} → ${mensajeroNuevoNombre} para pedido ${id}`);
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error al actualizar pedido:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// DELETE /api/pedidos/:id - Eliminar un pedido
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.query('DELETE FROM pedidos WHERE id = $1 RETURNING *', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pedido no encontrado' });
    }

    res.json({ message: 'Pedido eliminado exitosamente' });
  } catch (error) {
    console.error('Error al eliminar pedido:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PATCH /api/pedidos/bulk-update - Actualización masiva
router.patch('/bulk-update', async (req, res) => {
  try {
    const { pedido_ids, updates } = req.body;

    if (!pedido_ids || !Array.isArray(pedido_ids) || pedido_ids.length === 0) {
      return res.status(400).json({ error: 'Se requiere un array de IDs de pedidos' });
    }

    const setClauses = [];
    const params = [];
    let paramCount = 0;

    Object.entries(updates).forEach(([field, value]) => {
      paramCount++;
      setClauses.push(`${field} = $${paramCount}`);
      params.push(value);
    });

    const placeholders = pedido_ids.map((_, index) => `$${paramCount + index + 1}`).join(',');
    params.push(...pedido_ids);

    const query = `
      UPDATE pedidos SET 
        ${setClauses.join(', ')},
        updated_at = CURRENT_TIMESTAMP
      WHERE id IN (${placeholders})
      RETURNING id, estado
    `;

    const result = await db.query(query, params);
    res.json({ message: `${result.rows.length} pedidos actualizados`, updated: result.rows });
  } catch (error) {
    console.error('Error en actualización masiva:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /api/pedidos/sincronizar - Sincronizar múltiples pedidos
router.post('/sincronizar', async (req, res) => {
  try {
    const pedidos = req.body;
    
    if (!Array.isArray(pedidos) || pedidos.length === 0) {
      return res.status(400).json({ error: 'Se requiere un array de pedidos' });
    }

    let insertados = 0;
    let actualizados = 0;

    for (const pedido of pedidos) {
      try {
        // Buscar si el pedido ya existe por guía (que será el ID)
        const existeResult = await db.query(
          'SELECT id, estado FROM pedidos WHERE id = $1',
          [pedido.guia]
        );

        // Buscar la ciudad en la base de datos con su valor_domicilio configurado
        const ciudadResult = await db.query(
          'SELECT id_ciudad, valor_domicilio FROM ciudades_flete WHERE LOWER(nombre) = LOWER($1)',
          [pedido.ciudad]
        );

        const ciudadId = ciudadResult.rows.length > 0 ? ciudadResult.rows[0].id_ciudad : null;
        // Usar valor_domicilio de la configuración de la ciudad, no del frontend
        const valorDomicilioConfig = ciudadResult.rows.length > 0 ? parseFloat(ciudadResult.rows[0].valor_domicilio) || 0 : parseFloat(pedido.valor_domicilio) || 0;
        // Recalcular total_pagar correctamente
        const recaudoPedido = parseFloat(pedido.valor) || 0;
        const totalPagarCalculado = recaudoPedido - valorDomicilioConfig;
        
        const estadoAnterior = existeResult.rows.length > 0 ? existeResult.rows[0].estado : null;

        if (existeResult.rows.length > 0) {
          // Obtener datos actuales del pedido para no sobrescribir campos importantes
          const pedidoActual = await db.query('SELECT fecha_entrega FROM pedidos WHERE id = $1', [pedido.guia]);
          const fechaEntregaActual = pedidoActual.rows[0]?.fecha_entrega;
          
          // Solo usar la nueva fecha_entrega si viene del frontend, sino mantener la existente
          const fechaEntregaFinal = pedido.fecha_entrega || fechaEntregaActual || null;
          
          // Actualizar pedido existente
          await db.query(`
            UPDATE pedidos SET 
              cliente = $1, direccion = $2, celular = $3, 
              recaudo = $4, valor_domicilio = $5, total_pagar = $6,
              producto = $7, estado = $8, fecha_cambio_estado = $9,
              programacion = $10, fecha_reparto = $11, color_tag = $12, 
              fecha_entrega = $13, observaciones = $14, id_ciudad = $15, 
              usuario_id = $16, updated_at = CURRENT_TIMESTAMP
            WHERE id = $17
          `, [
            pedido.cliente, pedido.direccion, pedido.telefono,
            recaudoPedido, valorDomicilioConfig, totalPagarCalculado,
            pedido.producto || '', pedido.estado, 
            pedido.fecha_cambio_estado || null,
            pedido.programacion || null, pedido.fecha_reparto || null,
            pedido.color_tag || 'ninguno', fechaEntregaFinal,
            pedido.observaciones || null, ciudadId, pedido.usuario_id, 
            pedido.guia // Buscar por guía que es el ID
          ]);

          // Registrar historial si cambió el estado
          if (estadoAnterior !== pedido.estado) {
            await db.query(
              `INSERT INTO historial_estados (pedido_id, estado_anterior, estado_nuevo, usuario)
               VALUES ($1, $2, $3, $4)`,
              [
                pedido.guia,
                estadoAnterior,
                pedido.estado,
                pedido.usuario_id ? `Usuario ID: ${pedido.usuario_id}` : 'Sistema'
              ]
            );
          }
          
          // Si el estado cambió a 'novedad' y hay texto de novedad, crear registro
          if (pedido.estado === 'novedad' && pedido.novedad && estadoAnterior !== 'novedad') {
            // Verificar si ya existe una novedad para este pedido
            const novedadExiste = await db.query(
              'SELECT id FROM novedades WHERE pedido_id = $1',
              [pedido.guia]
            );
            
            if (novedadExiste.rows.length === 0) {
              await db.query(
                'INSERT INTO novedades (pedido_id, novedad, usuario_id) VALUES ($1, $2, $3)',
                [pedido.guia, pedido.novedad, pedido.usuario_id || null]
              );
            } else {
              // Actualizar la novedad existente
              await db.query(
                'UPDATE novedades SET novedad = $1 WHERE pedido_id = $2',
                [pedido.novedad, pedido.guia]
              );
            }
          }
          
          actualizados++;
        } else {
          // Insertar nuevo pedido - usar guía como ID
          await db.query(`
            INSERT INTO pedidos (
              id, guia, cliente, direccion, celular, recaudo, 
              valor_domicilio, total_pagar, producto, estado, 
              fecha_cambio_estado, programacion, fecha_reparto, 
              color_tag, fecha_entrega, observaciones, id_ciudad, 
              usuario_id, fecha_subida
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
          `, [
            pedido.guia, // Usar guía como ID
            pedido.guia, pedido.cliente, pedido.direccion,
            pedido.telefono, recaudoPedido, 
            valorDomicilioConfig, totalPagarCalculado,
            pedido.producto || '', pedido.estado,
            pedido.fecha_cambio_estado || null,
            pedido.programacion || null, pedido.fecha_reparto || null,
            pedido.color_tag || 'ninguno', pedido.fecha_entrega || null,
            pedido.observaciones || null, ciudadId, pedido.usuario_id, 
            new Date()
          ]);

          // Registrar estado inicial en historial
          await db.query(
            `INSERT INTO historial_estados (pedido_id, estado_anterior, estado_nuevo, usuario)
             VALUES ($1, $2, $3, $4)`,
            [
              pedido.guia,
              null,
              pedido.estado,
              pedido.usuario_id ? `Usuario ID: ${pedido.usuario_id}` : 'Sistema'
            ]
          );
          
          // Si el nuevo pedido tiene estado 'novedad' y hay texto, crear registro
          if (pedido.estado === 'novedad' && pedido.novedad) {
            await db.query(
              'INSERT INTO novedades (pedido_id, novedad, usuario_id) VALUES ($1, $2, $3)',
              [pedido.guia, pedido.novedad, pedido.usuario_id || null]
            );
          }
          
          insertados++;
        }
      } catch (error) {
        console.error(`Error procesando pedido ${pedido.guia}:`, error);
      }
    }

    res.json({ 
      message: `Sincronización completada: ${insertados} insertados, ${actualizados} actualizados`,
      insertados,
      actualizados 
    });

  } catch (error) {
    console.error('Error en sincronización:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;