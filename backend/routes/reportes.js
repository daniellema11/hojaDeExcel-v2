const express = require('express');
const router = express.Router();
const { sql } = require('../config/database');

// GET /api/reportes/resumen - Resumen general de pedidos
router.get('/resumen', async (req, res) => {
  try {
    const { ciudad, fecha_inicio, fecha_fin } = req.query;
    
    const request = new sql.Request();
    
    let whereClause = 'WHERE 1=1';
    
    if (ciudad && ciudad !== 'admin') {
      whereClause += ' AND ciudad = @ciudad';
      request.input('ciudad', sql.VarChar, ciudad);
    }
    
    if (fecha_inicio) {
      whereClause += ' AND fecha_subida >= @fecha_inicio';
      request.input('fecha_inicio', sql.Date, fecha_inicio);
    }
    
    if (fecha_fin) {
      whereClause += ' AND fecha_subida <= @fecha_fin';
      request.input('fecha_fin', sql.Date, fecha_fin);
    }

    const query = `
      SELECT 
        COUNT(*) as total_pedidos,
        COUNT(CASE WHEN estado = 'pendiente' THEN 1 END) as pendientes,
        COUNT(CASE WHEN estado = 'en_reparto' THEN 1 END) as en_reparto,
        COUNT(CASE WHEN estado = 'entregado' THEN 1 END) as entregados,
        COUNT(CASE WHEN estado = 'no_entregado' THEN 1 END) as no_entregados,
        COUNT(CASE WHEN estado = 'reagendado' THEN 1 END) as reagendados,
        SUM(recaudo) as total_recaudo,
        SUM(valor_domicilio) as total_domicilios,
        SUM(total_pagar) as total_facturado,
        AVG(CASE WHEN estado = 'entregado' THEN recaudo END) as promedio_recaudo_entregado
      FROM pedidos 
      ${whereClause}
    `;

    const result = await request.query(query);
    res.json(result.recordset[0]);
  } catch (error) {
    console.error('Error al generar resumen:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/reportes/por-ciudad - Estadísticas por ciudad
router.get('/por-ciudad', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin } = req.query;
    
    const request = new sql.Request();
    
    let whereClause = 'WHERE 1=1';
    
    if (fecha_inicio) {
      whereClause += ' AND fecha_subida >= @fecha_inicio';
      request.input('fecha_inicio', sql.Date, fecha_inicio);
    }
    
    if (fecha_fin) {
      whereClause += ' AND fecha_subida <= @fecha_fin';
      request.input('fecha_fin', sql.Date, fecha_fin);
    }

    const query = `
      SELECT 
        ciudad,
        COUNT(*) as total_pedidos,
        COUNT(CASE WHEN estado = 'entregado' THEN 1 END) as entregados,
        COUNT(CASE WHEN estado = 'no_entregado' THEN 1 END) as no_entregados,
        SUM(recaudo) as total_recaudo,
        SUM(valor_domicilio) as total_domicilios,
        ROUND(COUNT(CASE WHEN estado = 'entregado' THEN 1 END) * 100.0 / COUNT(*), 2) as efectividad
      FROM pedidos 
      ${whereClause}
      GROUP BY ciudad 
      ORDER BY total_pedidos DESC
    `;

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (error) {
    console.error('Error al generar reporte por ciudad:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/reportes/por-fecha - Estadísticas por fecha
router.get('/por-fecha', async (req, res) => {
  try {
    const { ciudad, dias = 30 } = req.query;
    
    const request = new sql.Request();
    request.input('dias', sql.Int, parseInt(dias));
    
    let whereClause = 'WHERE p.fecha_subida >= DATEADD(day, -@dias, GETDATE())';
    
    if (ciudad && ciudad !== 'admin') {
      whereClause += ' AND p.ciudad = @ciudad';
      request.input('ciudad', sql.VarChar, ciudad);
    }

    const query = `
      SELECT 
        CAST(p.fecha_subida AS DATE) as fecha,
        COUNT(*) as total_pedidos,
        COUNT(CASE WHEN p.estado = 'entregado' THEN 1 END) as entregados,
        SUM(p.recaudo) as total_recaudo
      FROM pedidos p 
      ${whereClause}
      GROUP BY CAST(p.fecha_subida AS DATE)
      ORDER BY fecha DESC
    `;

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (error) {
    console.error('Error al generar reporte por fecha:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/reportes/historial/:pedidoId - Historial de un pedido
router.get('/historial/:pedidoId', async (req, res) => {
  try {
    const { pedidoId } = req.params;
    
    const request = new sql.Request();
    request.input('pedido_id', sql.VarChar, pedidoId);
    
    const query = `
      SELECT *
      FROM historial_estados 
      WHERE pedido_id = @pedido_id
      ORDER BY fecha DESC
    `;

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (error) {
    console.error('Error al obtener historial:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/reportes/export - Exportar datos para Excel
router.get('/export', async (req, res) => {
  try {
    const { ciudad, estado, fecha_inicio, fecha_fin } = req.query;
    
    const request = new sql.Request();
    
    let whereClause = 'WHERE 1=1';
    
    if (ciudad && ciudad !== 'admin') {
      whereClause += ' AND p.ciudad = @ciudad';
      request.input('ciudad', sql.VarChar, ciudad);
    }
    
    if (estado) {
      whereClause += ' AND p.estado = @estado';
      request.input('estado', sql.VarChar, estado);
    }
    
    if (fecha_inicio) {
      whereClause += ' AND p.fecha_subida >= @fecha_inicio';
      request.input('fecha_inicio', sql.Date, fecha_inicio);
    }
    
    if (fecha_fin) {
      whereClause += ' AND p.fecha_subida <= @fecha_fin';
      request.input('fecha_fin', sql.Date, fecha_fin);
    }

    const query = `
      SELECT 
        p.id,
        p.guia,
        p.cliente,
        p.celular,
        p.direccion,
        p.producto,
        p.ciudad,
        p.recaudo,
        p.valor_domicilio,
        p.total_pagar,
        p.estado,
        FORMAT(p.programacion, 'yyyy-MM-dd') as programacion,
        p.color_tag,
        FORMAT(p.fecha_subida, 'yyyy-MM-dd HH:mm:ss') as fecha_subida,
        FORMAT(p.fecha_reparto, 'yyyy-MM-dd HH:mm:ss') as fecha_reparto,
        FORMAT(p.fecha_entrega, 'yyyy-MM-dd HH:mm:ss') as fecha_entrega,
        u.nombre as usuario_responsable
      FROM pedidos p 
      LEFT JOIN usuarios u ON p.usuario_id = u.id
      ${whereClause}
      ORDER BY p.fecha_subida DESC
    `;

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (error) {
    console.error('Error al exportar datos:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;