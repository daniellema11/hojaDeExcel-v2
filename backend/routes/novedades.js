const express = require('express');
const router = express.Router();
const pool = require('../config/database');

// GET /api/novedades/tienda/:tiendaId - Obtener pedidos con novedad para una tienda
router.get('/tienda/:tiendaId', async (req, res) => {
  try {
    const { tiendaId } = req.params;
    
    // Obtener todos los pedidos con estado 'novedad' o 'aplazada' de esta tienda
    // El estado 'aplazada' también se comporta como novedad
    const pedidosQuery = `
      SELECT 
        p.id,
        p.guia,
        p.cliente,
        p.celular,
        p.direccion,
        p.producto,
        p.recaudo,
        p.valor_domicilio,
        p.estado,
        p.fecha_subida,
        p.observaciones,
        c.nombre as ciudad_nombre
      FROM pedidos p
      JOIN ciudades_flete c ON p.id_ciudad = c.id_ciudad
      WHERE p.tienda_id = $1 
        AND p.estado IN ('novedad', 'aplazada')
      ORDER BY p.fecha_subida DESC
    `;
    
    const pedidosResult = await pool.query(pedidosQuery, [tiendaId]);
    
    // Para cada pedido, obtener sus novedades sin solución
    const pedidosConNovedades = [];
    
    for (const pedido of pedidosResult.rows) {
      // Obtener novedades pendientes (sin solución) para este pedido
      const novedadesQuery = `
        SELECT 
          id as novedad_id,
          novedad as novedad_descripcion,
          solucion as novedad_solucion,
          fecha as novedad_fecha,
          numero_novedad
        FROM novedades 
        WHERE pedido_id = $1 AND (solucion IS NULL OR solucion = '')
        ORDER BY numero_novedad ASC
      `;
      
      const novedadesResult = await pool.query(novedadesQuery, [pedido.id]);
      
      // Si tiene novedades pendientes, agregar el pedido con la info de novedades
      if (novedadesResult.rows.length > 0) {
        // Concatenar todas las novedades pendientes para mostrar
        const descripcionesNovedades = novedadesResult.rows
          .map(n => `[Novedad ${n.numero_novedad || 1}]: ${n.novedad_descripcion}`)
          .join(' | ');
        
        pedidosConNovedades.push({
          ...pedido,
          novedad_id: novedadesResult.rows[0].novedad_id,
          novedad_descripcion: descripcionesNovedades,
          novedad_fecha: novedadesResult.rows[0].novedad_fecha,
          novedades_pendientes: novedadesResult.rows
        });
      }
    }
    
    res.json(pedidosConNovedades);
  } catch (error) {
    console.error('Error al obtener novedades de tienda:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/novedades/pedido/:pedidoId - Obtener novedades de un pedido específico
router.get('/pedido/:pedidoId', async (req, res) => {
  try {
    const { pedidoId } = req.params;
    
    const query = `
      SELECT 
        n.*,
        u.nombre as usuario_nombre
      FROM novedades n 
      LEFT JOIN usuariosbodega u ON n.usuario_id = u.id 
      WHERE n.pedido_id = $1 
      ORDER BY n.numero_novedad ASC, n.fecha ASC
    `;
    
    const result = await pool.query(query, [pedidoId]);
    res.json(result.rows);
  } catch (error) {
    console.error('Error al obtener novedades:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /api/novedades - Crear una nueva novedad (usado por admin/bodega)
router.post('/', async (req, res) => {
  try {
    const { pedido_id, novedad, usuario_id, numero_novedad } = req.body;

    if (!pedido_id || !novedad) {
      return res.status(400).json({ error: 'Pedido ID y novedad son requeridos' });
    }

    // Determinar el número de novedad
    let numNovedad = numero_novedad;
    if (!numNovedad) {
      // Obtener el siguiente número de novedad para este pedido
      const maxResult = await pool.query(
        'SELECT COALESCE(MAX(numero_novedad), 0) + 1 as siguiente FROM novedades WHERE pedido_id = $1',
        [pedido_id]
      );
      numNovedad = maxResult.rows[0].siguiente;
    }

    // Verificar si ya existe una novedad con este número para este pedido
    const existeResult = await pool.query(
      'SELECT id FROM novedades WHERE pedido_id = $1 AND numero_novedad = $2',
      [pedido_id, numNovedad]
    );

    let result;
    if (existeResult.rows.length > 0) {
      // Actualizar novedad existente
      result = await pool.query(
        `UPDATE novedades SET novedad = $1, fecha = CURRENT_TIMESTAMP WHERE pedido_id = $2 AND numero_novedad = $3 RETURNING *`,
        [novedad, pedido_id, numNovedad]
      );
    } else {
      // Crear nueva novedad
      const query = `
        INSERT INTO novedades (pedido_id, novedad, usuario_id, numero_novedad)
        VALUES ($1, $2, $3, $4)
        RETURNING *
      `;
      result = await pool.query(query, [pedido_id, novedad, usuario_id || null, numNovedad]);
    }
    
    // Actualizar el estado del pedido a 'novedad' SOLO si no está en 'aplazada'
    // (aplazada funciona como novedad pero debe mantener su estado visual)
    const estadoAnteriorResult = await pool.query(
      'SELECT estado FROM pedidos WHERE id = $1',
      [pedido_id]
    );
    const estadoAnterior = estadoAnteriorResult.rows[0]?.estado || null;

    const updateResult = await pool.query(
      `UPDATE pedidos SET estado = 'novedad', fecha_cambio_estado = CURRENT_TIMESTAMP 
       WHERE id = $1 AND estado != 'aplazada' AND estado NOT IN ('entregada', 'pagado')`,
      [pedido_id]
    );

    // Registrar en historial si hubo cambio real y no existe ya el último estado igual
    if (estadoAnterior && estadoAnterior !== 'novedad' && estadoAnterior !== 'aplazada') {
      const ultimoHist = await pool.query(
        `SELECT estado_nuevo
         FROM historial_estados
         WHERE pedido_id = $1
         ORDER BY fecha DESC, id DESC
         LIMIT 1`,
        [pedido_id]
      );
      const ultimoEstado = ultimoHist.rows[0]?.estado_nuevo || null;

      if (ultimoEstado !== 'novedad') {
        await pool.query(
          `INSERT INTO historial_estados (pedido_id, estado_anterior, estado_nuevo, usuario)
           VALUES ($1, $2, $3, $4)`,
          [
            pedido_id,
            estadoAnterior,
            'novedad',
            usuario_id ? `Usuario ID: ${usuario_id}` : 'Sistema'
          ]
        );
      }
    }
    
    res.status(201).json({ 
      message: 'Novedad creada/actualizada exitosamente',
      novedad: result.rows[0]
    });
  } catch (error) {
    console.error('Error al crear novedad:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /api/novedades/sincronizar - Sincronizar múltiples novedades de un pedido (usado por el admin)
router.post('/sincronizar', async (req, res) => {
  try {
    const { pedido_id, novedades, usuario_id } = req.body;

    if (!pedido_id || !novedades || !Array.isArray(novedades)) {
      return res.status(400).json({ error: 'Pedido ID y array de novedades son requeridos' });
    }

    let novedadesCreadas = 0;
    let novedadesActualizadas = 0;
    let hayNovedadPendiente = false;

    for (const novedadData of novedades) {
      const { numero, novedad, solucion, fechaNovedad, fechaSolucion } = novedadData;
      
      // Solo procesar si hay contenido de novedad
      if (novedad && novedad.trim() !== '') {
        // Verificar si ya existe esta novedad
        const existeResult = await pool.query(
          'SELECT id, solucion FROM novedades WHERE pedido_id = $1 AND numero_novedad = $2',
          [pedido_id, numero]
        );

        if (existeResult.rows.length > 0) {
          // Actualizar novedad existente
          await pool.query(
            `UPDATE novedades SET 
              novedad = $1, 
              solucion = $2,
              fecha = COALESCE($3, fecha)
            WHERE pedido_id = $4 AND numero_novedad = $5`,
            [novedad, solucion || null, fechaNovedad ? new Date(fechaNovedad) : null, pedido_id, numero]
          );
          novedadesActualizadas++;
          
          // Verificar si tiene solución
          if (!solucion || solucion.trim() === '') {
            hayNovedadPendiente = true;
          }
        } else {
          // Crear nueva novedad
          await pool.query(
            `INSERT INTO novedades (pedido_id, novedad, solucion, numero_novedad, usuario_id, fecha)
             VALUES ($1, $2, $3, $4, $5, COALESCE($6, CURRENT_TIMESTAMP))`,
            [pedido_id, novedad, solucion || null, numero, usuario_id || null, fechaNovedad ? new Date(fechaNovedad) : null]
          );
          novedadesCreadas++;
          
          // Si no tiene solución, hay novedad pendiente
          if (!solucion || solucion.trim() === '') {
            hayNovedadPendiente = true;
          }
        }
      }
    }

    // Actualizar estado del pedido según si hay novedades pendientes
    // NO cambiar a 'novedad' si ya está en 'aplazada' (aplazada funciona como novedad visualmente diferente)
    if (hayNovedadPendiente) {
      const estadoAnteriorResult = await pool.query(
        'SELECT estado FROM pedidos WHERE id = $1',
        [pedido_id]
      );
      const estadoAnterior = estadoAnteriorResult.rows[0]?.estado || null;

      await pool.query(
        `UPDATE pedidos SET estado = 'novedad', fecha_cambio_estado = CURRENT_TIMESTAMP 
         WHERE id = $1 AND estado != 'aplazada' AND estado NOT IN ('entregada', 'pagado')`,
        [pedido_id]
      );

      // Registrar en historial si hubo cambio real y no existe ya el último estado igual
      if (estadoAnterior && estadoAnterior !== 'novedad' && estadoAnterior !== 'aplazada') {
        const ultimoHist = await pool.query(
          `SELECT estado_nuevo
           FROM historial_estados
           WHERE pedido_id = $1
           ORDER BY fecha DESC, id DESC
           LIMIT 1`,
          [pedido_id]
        );
        const ultimoEstado = ultimoHist.rows[0]?.estado_nuevo || null;

        if (ultimoEstado !== 'novedad') {
          await pool.query(
            `INSERT INTO historial_estados (pedido_id, estado_anterior, estado_nuevo, usuario)
             VALUES ($1, $2, $3, $4)`,
            [
              pedido_id,
              estadoAnterior,
              'novedad',
              usuario_id ? `Usuario ID: ${usuario_id}` : 'Sistema'
            ]
          );
        }
      }
    }
    
    res.json({ 
      message: 'Novedades sincronizadas exitosamente',
      creadas: novedadesCreadas,
      actualizadas: novedadesActualizadas,
      estado_pedido: hayNovedadPendiente ? 'novedad' : 'sin_cambio'
    });
  } catch (error) {
    console.error('Error al sincronizar novedades:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// PUT /api/novedades/solucionar/:pedidoId - Solucionar novedad (usado por tienda)
router.put('/solucionar/:pedidoId', async (req, res) => {
  try {
    const { pedidoId } = req.params;
    const { solucion, tienda_id, numero_novedad } = req.body;

    if (!solucion) {
      return res.status(400).json({ error: 'La solución es requerida' });
    }

    // Verificar que el pedido pertenece a la tienda y tiene estado novedad
    const verificacion = await pool.query(
      `SELECT id, estado, tienda_id FROM pedidos WHERE id = $1`,
      [pedidoId]
    );

    if (verificacion.rows.length === 0) {
      return res.status(404).json({ error: 'Pedido no encontrado' });
    }

    const pedido = verificacion.rows[0];
    
    if (pedido.tienda_id !== parseInt(tienda_id)) {
      return res.status(403).json({ error: 'Este pedido no pertenece a tu tienda' });
    }

    // El estado 'aplazada' también se comporta como novedad
    if (pedido.estado !== 'novedad' && pedido.estado !== 'aplazada') {
      return res.status(400).json({ error: 'Este pedido no tiene estado de novedad o aplazada' });
    }

    // Guardar el estado anterior para el historial
    const estadoAnterior = pedido.estado;

    // Si se especifica número de novedad, actualizar solo esa
    if (numero_novedad) {
      await pool.query(
        `UPDATE novedades SET solucion = $1, fecha_solucion = CURRENT_TIMESTAMP WHERE pedido_id = $2 AND numero_novedad = $3`,
        [solucion, pedidoId, numero_novedad]
      );
    } else {
      // Actualizar todas las novedades pendientes con la misma solución
      await pool.query(
        `UPDATE novedades SET solucion = $1, fecha_solucion = CURRENT_TIMESTAMP WHERE pedido_id = $2 AND (solucion IS NULL OR solucion = '')`,
        [solucion, pedidoId]
      );
    }

    // Verificar si quedan novedades sin solución
    const novedadesPendientes = await pool.query(
      `SELECT COUNT(*) as pendientes FROM novedades WHERE pedido_id = $1 AND (solucion IS NULL OR solucion = '')`,
      [pedidoId]
    );

    // Cambiar el estado del pedido según si hay novedades pendientes
    const nuevoEstado = parseInt(novedadesPendientes.rows[0].pendientes) === 0 ? 'solucionado' : 'novedad';
    
    await pool.query(
      `UPDATE pedidos SET estado = $1, fecha_cambio_estado = CURRENT_TIMESTAMP WHERE id = $2`,
      [nuevoEstado, pedidoId]
    );

    // Registrar en historial (usar el estado anterior guardado)
    await pool.query(
      `INSERT INTO historial_estados (pedido_id, estado_anterior, estado_nuevo, usuario)
       VALUES ($1, $2, $3, $4)`,
      [pedidoId, estadoAnterior, nuevoEstado, `Tienda ID: ${tienda_id}`]
    );

    res.json({ 
      message: nuevoEstado === 'solucionado' ? 'Novedad solucionada exitosamente' : 'Solución registrada, quedan novedades pendientes',
      nuevo_estado: nuevoEstado
    });
  } catch (error) {
    console.error('Error al solucionar novedad:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/novedades/solucionadas/:ciudadId - Ver novedades solucionadas para admin (por ciudad)
router.get('/solucionadas/:ciudadId', async (req, res) => {
  try {
    const { ciudadId } = req.params;
    
    const query = `
      SELECT 
        p.id,
        p.guia,
        p.cliente,
        p.celular,
        p.producto,
        p.recaudo,
        p.estado,
        p.fecha_subida,
        c.nombre as ciudad_nombre,
        t.nombre_comercial as tienda_nombre,
        n.novedad as novedad_descripcion,
        n.solucion as novedad_solucion,
        n.fecha as novedad_fecha
      FROM pedidos p
      JOIN ciudades_flete c ON p.id_ciudad = c.id_ciudad
      LEFT JOIN usuario_tienda t ON p.tienda_id = t.id
      LEFT JOIN novedades n ON p.id = n.pedido_id
      WHERE p.id_ciudad = $1 
        AND p.estado = 'solucionado'
        AND n.solucion IS NOT NULL
      ORDER BY p.fecha_cambio_estado DESC
    `;
    
    const result = await pool.query(query, [ciudadId]);
    res.json(result.rows);
  } catch (error) {
    console.error('Error al obtener novedades solucionadas:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// DELETE /api/novedades/:id - Eliminar una novedad
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query('DELETE FROM novedades WHERE id = $1 RETURNING *', [id]);

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Novedad no encontrada' });
    }

    res.json({ message: 'Novedad eliminada exitosamente' });
  } catch (error) {
    console.error('Error al eliminar novedad:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;