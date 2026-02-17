const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { verificarToken } = require('../middleware/auth');

// Configurar multer para subir fotos de productos
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = path.join(__dirname, '../uploads/productos');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, 'prod-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|gif|webp/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        if (extname && mimetype) {
            return cb(null, true);
        }
        cb(new Error('Solo se permiten imágenes (jpeg, jpg, png, gif, webp)'));
    }
});

// =====================================================
// RUTAS CON AUTENTICACIÓN (usan tienda_id del token)
// =====================================================

// Obtener mis productos (tienda actual desde token)
router.get('/', verificarToken, async (req, res) => {
    try {
        // Para tiendas, el id del token ES el tienda_id
        const tiendaId = req.usuario.tipo === 'tienda' ? req.usuario.id : req.usuario.tienda_id;
        if (!tiendaId) {
            return res.status(400).json({ error: 'Usuario no tiene tienda asociada' });
        }
        
        const result = await pool.query(`
            SELECT 
                p.id,
                p.tienda_id,
                p.nombre,
                p.caracteristicas,
                p.costo,
                p.precio_cliente,
                p.permite_dropshipping,
                p.precio_dropshipping,
                p.foto_url,
                p.activo,
                p.fecha_creacion,
                p.fecha_actualizacion,
                COALESCE((
                    SELECT SUM(pi2.stock) 
                    FROM producto_inventario pi2 
                    WHERE pi2.producto_id = p.id
                ), 0) as stock_total,
                COALESCE(
                    (SELECT json_agg(json_build_object(
                        'bodega_id', pi.bodega_id,
                        'bodega_nombre', ub.nombre,
                        'cantidad', pi.stock
                    ) ORDER BY ub.nombre)
                    FROM producto_inventario pi
                    JOIN usuariosbodega ub ON pi.bodega_id = ub.id
                    WHERE pi.producto_id = p.id AND pi.stock > 0),
                    '[]'::json
                ) as stock_bodegas,
                'propio' as tipo_producto,
                NULL::int as dropshipping_id
            FROM productos p
            WHERE p.tienda_id = $1 AND p.activo = TRUE

            UNION ALL

            SELECT 
                p.id,
                p.tienda_id,
                p.nombre,
                p.caracteristicas,
                p.precio_dropshipping as costo,
                pd.precio_venta as precio_cliente,
                p.permite_dropshipping,
                p.precio_dropshipping,
                p.foto_url,
                pd.activo as activo,
                p.fecha_creacion,
                p.fecha_actualizacion,
                COALESCE((
                    SELECT SUM(pi2.stock) 
                    FROM producto_inventario pi2 
                    WHERE pi2.producto_id = p.id
                ), 0) as stock_total,
                COALESCE(
                    (SELECT json_agg(json_build_object(
                        'bodega_id', pi.bodega_id,
                        'bodega_nombre', ub.nombre,
                        'cantidad', pi.stock
                    ) ORDER BY ub.nombre)
                    FROM producto_inventario pi
                    JOIN usuariosbodega ub ON pi.bodega_id = ub.id
                    WHERE pi.producto_id = p.id AND pi.stock > 0),
                    '[]'::json
                ) as stock_bodegas,
                'dropshipping' as tipo_producto,
                pd.id as dropshipping_id
            FROM producto_dropshipping pd
            JOIN productos p ON pd.producto_id = p.id
            WHERE pd.tienda_id = $1 AND pd.activo = TRUE AND p.activo = TRUE
            ORDER BY nombre ASC
        `, [tiendaId]);
        
        res.json(result.rows);
    } catch (error) {
        console.error('Error obteniendo productos:', error);
        res.status(500).json({ error: 'Error obteniendo productos' });
    }
});

// Crear producto (tienda del token)
router.post('/', verificarToken, upload.single('foto'), async (req, res) => {
    try {
        const tiendaId = req.usuario.tipo === 'tienda' ? req.usuario.id : req.usuario.tienda_id;
        if (!tiendaId) {
            return res.status(400).json({ error: 'Usuario no tiene tienda asociada' });
        }
        
        const { 
            nombre, caracteristicas, costo, 
            precio_cliente, permite_dropshipping, precio_dropshipping 
        } = req.body;
        
        const permiteDropshipping =
            permite_dropshipping === true ||
            permite_dropshipping === 'true' ||
            permite_dropshipping === 'on' ||
            permite_dropshipping === '1' ||
            permite_dropshipping === 1;
        
        const foto_url = req.file ? `/uploads/productos/${req.file.filename}` : null;
        
        const result = await pool.query(`
            INSERT INTO productos (
                tienda_id, nombre, caracteristicas, costo, 
                precio_cliente, permite_dropshipping, precio_dropshipping, foto_url
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING *
        `, [
            tiendaId, nombre, caracteristicas || null, 
            parseFloat(costo) || 0, parseFloat(precio_cliente) || 0,
            permiteDropshipping,
            parseFloat(precio_dropshipping) || 0, foto_url
        ]);
        
        res.json({ success: true, producto: result.rows[0] });
    } catch (error) {
        console.error('Error creando producto:', error);
        res.status(500).json({ error: 'Error creando producto' });
    }
});

// Obtener productos dropshipping disponibles
router.get('/dropshipping/disponibles', verificarToken, async (req, res) => {
    try {
        const tiendaId = req.usuario.tipo === 'tienda' ? req.usuario.id : req.usuario.tienda_id;
        if (!tiendaId) {
            return res.status(400).json({ error: 'Usuario no tiene tienda asociada' });
        }
        
        const result = await pool.query(`
            SELECT 
                p.id, p.nombre, p.caracteristicas, p.foto_url,
                p.precio_dropshipping, p.tienda_id as tienda_origen_id,
                t.nombre_comercial as tienda_nombre,
                COALESCE(SUM(pi.stock), 0) as stock_total,
                CASE WHEN pd.id IS NOT NULL THEN TRUE ELSE FALSE END as ya_agregado,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'bodega_id', pi.bodega_id,
                            'bodega_nombre', b.nombre,
                            'cantidad', pi.stock
                        ) ORDER BY b.nombre
                    ) FILTER (WHERE pi.id IS NOT NULL),
                    '[]'
                ) as stock_bodegas
            FROM productos p
            JOIN usuario_tienda t ON p.tienda_id = t.id
            LEFT JOIN producto_inventario pi ON p.id = pi.producto_id
            LEFT JOIN usuariosbodega b ON pi.bodega_id = b.id
            LEFT JOIN producto_dropshipping pd ON p.id = pd.producto_id AND pd.tienda_id = $1
            WHERE p.permite_dropshipping = TRUE 
              AND p.activo = TRUE 
              AND p.tienda_id != $1
            GROUP BY p.id, t.nombre_comercial, pd.id
            ORDER BY p.nombre
        `, [tiendaId]);
        
        res.json(result.rows);
    } catch (error) {
        console.error('Error obteniendo productos dropshipping:', error);
        res.status(500).json({ error: 'Error obteniendo productos' });
    }
});

// Agregar producto dropshipping
router.post('/dropshipping/agregar', verificarToken, async (req, res) => {
    try {
        const tiendaId = req.usuario.tipo === 'tienda' ? req.usuario.id : req.usuario.tienda_id;
        if (!tiendaId) {
            return res.status(400).json({ error: 'Usuario no tiene tienda asociada' });
        }
        
        const { producto_id, precio_venta } = req.body;
        
        // Verificar que el producto permite dropshipping y no es de la misma tienda
        const producto = await pool.query(`
            SELECT * FROM productos 
            WHERE id = $1 AND permite_dropshipping = TRUE AND activo = TRUE AND tienda_id != $2
        `, [producto_id, tiendaId]);
        
        if (producto.rows.length === 0) {
            return res.status(400).json({ error: 'Producto no disponible para dropshipping' });
        }
        
        const result = await pool.query(`
            INSERT INTO producto_dropshipping (producto_id, tienda_id, precio_venta)
            VALUES ($1, $2, $3)
            ON CONFLICT (producto_id, tienda_id) 
            DO UPDATE SET precio_venta = $3, activo = TRUE
            RETURNING *
        `, [producto_id, tiendaId, parseFloat(precio_venta) || producto.rows[0].precio_dropshipping]);
        
        res.json({ success: true, dropshipping: result.rows[0] });
    } catch (error) {
        console.error('Error agregando producto dropshipping:', error);
        res.status(500).json({ error: 'Error agregando producto' });
    }
});

// Movimientos de inventario
router.get('/inventario/movimientos', verificarToken, async (req, res) => {
    try {
        const tiendaId = req.usuario.tipo === 'tienda' ? req.usuario.id : req.usuario.tienda_id;
        if (!tiendaId) {
            return res.status(400).json({ error: 'Usuario no tiene tienda asociada' });
        }
        
        const { producto_id, bodega_id, limite = 100 } = req.query;
        
        let query = `
            SELECT 
                im.*,
                p.nombre as producto_nombre,
                b.nombre as bodega_nombre
            FROM inventario_movimientos im
            JOIN productos p ON im.producto_id = p.id
            JOIN usuariosbodega b ON im.bodega_id = b.id
            WHERE p.tienda_id = $1
        `;
        const params = [tiendaId];
        let paramIndex = 2;
        
        if (producto_id) {
            query += ` AND im.producto_id = $${paramIndex}`;
            params.push(producto_id);
            paramIndex++;
        }
        if (bodega_id) {
            query += ` AND im.bodega_id = $${paramIndex}`;
            params.push(bodega_id);
            paramIndex++;
        }
        
        query += ` ORDER BY im.fecha DESC LIMIT $${paramIndex}`;
        params.push(parseInt(limite));
        
        const result = await pool.query(query, params);
        
        res.json(result.rows);
    } catch (error) {
        console.error('Error obteniendo movimientos:', error);
        res.status(500).json({ error: 'Error obteniendo movimientos' });
    }
});

// Registrar movimiento de inventario
router.post('/inventario/movimiento', verificarToken, async (req, res) => {
    try {
        const tiendaId = req.usuario.tipo === 'tienda' ? req.usuario.id : req.usuario.tienda_id;
        const usuarioId = req.usuario.id;
        
        const { producto_id, bodega_id, tipo_movimiento, cantidad, observacion } = req.body;
        
        if (!['ingreso', 'salida'].includes(tipo_movimiento)) {
            return res.status(400).json({ error: 'Tipo debe ser ingreso o salida' });
        }
        
        if (!cantidad || cantidad <= 0) {
            return res.status(400).json({ error: 'Cantidad debe ser mayor a 0' });
        }
        
        // Verificar que el producto pertenece a la tienda
        const producto = await pool.query(
            'SELECT id FROM productos WHERE id = $1 AND tienda_id = $2',
            [producto_id, tiendaId]
        );
        
        if (producto.rows.length === 0) {
            return res.status(403).json({ error: 'No tienes permiso para modificar este producto' });
        }
        
        const result = await pool.query(`
            SELECT actualizar_stock_producto($1, $2, $3, $4, NULL, $5, $6) as nuevo_stock
        `, [producto_id, bodega_id, cantidad, tipo_movimiento, observacion || null, usuarioId || null]);
        
        res.json({ 
            success: true, 
            nuevo_stock: result.rows[0].nuevo_stock,
            mensaje: `${tipo_movimiento === 'ingreso' ? 'Ingreso' : 'Salida'} de ${cantidad} unidades registrado`
        });
    } catch (error) {
        console.error('Error registrando movimiento:', error);
        res.status(500).json({ error: error.message || 'Error registrando movimiento' });
    }
});

// =====================================================
// PRODUCTOS CRUD (rutas con tiendaId en URL - compatibilidad)
// =====================================================

// Obtener productos de una tienda (propios + dropshipping agregados)
router.get('/tienda/:tiendaId', async (req, res) => {
    try {
        const { tiendaId } = req.params;
        
        // Productos propios con stock por bodega
        const propios = await pool.query(`
            SELECT 
                p.*,
                COALESCE((
                    SELECT SUM(pi2.stock) 
                    FROM producto_inventario pi2 
                    WHERE pi2.producto_id = p.id
                ), 0) as stock_total,
                'propio' as tipo_producto,
                COALESCE(
                    (SELECT json_agg(json_build_object(
                        'bodega_id', pi.bodega_id,
                        'bodega_nombre', ub.nombre,
                        'cantidad', pi.stock
                    ) ORDER BY ub.nombre)
                    FROM producto_inventario pi
                    JOIN usuariosbodega ub ON pi.bodega_id = ub.id
                    WHERE pi.producto_id = p.id AND pi.stock > 0),
                    '[]'::json
                ) as stock_bodegas
            FROM productos p
            WHERE p.tienda_id = $1 AND p.activo = TRUE
            ORDER BY p.fecha_creacion DESC
        `, [tiendaId]);
        
        // Productos dropshipping agregados con stock por bodega
        const dropshipping = await pool.query(`
            SELECT 
                p.id, p.nombre, p.caracteristicas, p.foto_url,
                p.precio_dropshipping as costo,
                pd.precio_venta as precio_cliente,
                p.tienda_id as tienda_origen_id,
                t.nombre_comercial as tienda_origen_nombre,
                COALESCE((
                    SELECT SUM(pi2.stock) 
                    FROM producto_inventario pi2 
                    WHERE pi2.producto_id = p.id
                ), 0) as stock_total,
                'dropshipping' as tipo_producto,
                pd.id as dropshipping_id,
                pd.activo,
                COALESCE(
                    (SELECT json_agg(json_build_object(
                        'bodega_id', pi.bodega_id,
                        'bodega_nombre', ub.nombre,
                        'cantidad', pi.stock
                    ) ORDER BY ub.nombre)
                    FROM producto_inventario pi
                    JOIN usuariosbodega ub ON pi.bodega_id = ub.id
                    WHERE pi.producto_id = p.id AND pi.stock > 0),
                    '[]'::json
                ) as stock_bodegas
            FROM producto_dropshipping pd
            JOIN productos p ON pd.producto_id = p.id
            JOIN usuario_tienda t ON p.tienda_id = t.id
            WHERE pd.tienda_id = $1 AND pd.activo = TRUE AND p.activo = TRUE
            ORDER BY pd.fecha_agregado DESC
        `, [tiendaId]);
        
        res.json({
            propios: propios.rows,
            dropshipping: dropshipping.rows,
            total: propios.rows.length + dropshipping.rows.length
        });
    } catch (error) {
        console.error('Error obteniendo productos:', error);
        res.status(500).json({ error: 'Error obteniendo productos' });
    }
});

// Crear producto
router.post('/', upload.single('foto'), async (req, res) => {
    try {
        const { 
            tienda_id, nombre, caracteristicas, costo, 
            precio_cliente, permite_dropshipping, precio_dropshipping 
        } = req.body;
        
        const permiteDropshipping =
            permite_dropshipping === true ||
            permite_dropshipping === 'true' ||
            permite_dropshipping === 'on' ||
            permite_dropshipping === '1' ||
            permite_dropshipping === 1;
        
        const foto_url = req.file ? `/uploads/productos/${req.file.filename}` : null;
        
        const result = await pool.query(`
            INSERT INTO productos (
                tienda_id, nombre, caracteristicas, costo, 
                precio_cliente, permite_dropshipping, precio_dropshipping, foto_url
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING *
        `, [
            tienda_id, nombre, caracteristicas || null, 
            parseFloat(costo) || 0, parseFloat(precio_cliente) || 0,
            permiteDropshipping,
            parseFloat(precio_dropshipping) || 0, foto_url
        ]);
        
        res.json({ success: true, producto: result.rows[0] });
    } catch (error) {
        console.error('Error creando producto:', error);
        res.status(500).json({ error: 'Error creando producto' });
    }
});

// RUTA DESHABILITADA - La edición solo es para admin
// Las tiendas deben contactar al admin para editar productos
router.put('/:id', (req, res) => {
    return res.status(403).json({ 
        error: 'Solo el administrador puede editar productos. Contacte al admin.' 
    });
});

// Editar producto (SOLO ADMIN)
router.put('/admin/:id', verificarToken, upload.single('foto'), async (req, res) => {
    try {
        // Verificar que es admin
        if (req.usuario.tipo !== 'admin' && !req.usuario.es_admin) {
            return res.status(403).json({ error: 'Solo administradores pueden editar productos' });
        }
        
        const { id } = req.params;
        const { 
            nombre, caracteristicas, costo, 
            precio_cliente, permite_dropshipping, precio_dropshipping,
            activo
        } = req.body;
        
        let query = `
            UPDATE productos SET
                nombre = COALESCE($1, nombre),
                caracteristicas = COALESCE($2, caracteristicas),
                costo = COALESCE($3, costo),
                precio_cliente = COALESCE($4, precio_cliente),
                permite_dropshipping = COALESCE($5, permite_dropshipping),
                precio_dropshipping = COALESCE($6, precio_dropshipping),
                activo = COALESCE($7, activo),
                fecha_actualizacion = CURRENT_TIMESTAMP
        `;
        
        const permiteDropshipping = permite_dropshipping !== undefined
            ? (permite_dropshipping === true ||
               permite_dropshipping === 'true' ||
               permite_dropshipping === 'on' ||
               permite_dropshipping === '1' ||
               permite_dropshipping === 1)
            : null;
        const activoBool = activo !== undefined
            ? (activo === true || activo === 'true' || activo === 'on' || activo === '1' || activo === 1)
            : null;

        let params = [
            nombre, caracteristicas, 
            costo ? parseFloat(costo) : null,
            precio_cliente ? parseFloat(precio_cliente) : null,
            permiteDropshipping,
            precio_dropshipping ? parseFloat(precio_dropshipping) : null,
            activoBool
        ];
        
        if (req.file) {
            query += `, foto_url = $8 WHERE id = $9 RETURNING *`;
            params.push(`/uploads/productos/${req.file.filename}`, id);
        } else {
            query += ` WHERE id = $8 RETURNING *`;
            params.push(id);
        }
        
        const result = await pool.query(query, params);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Producto no encontrado' });
        }
        
        res.json({ success: true, producto: result.rows[0] });
    } catch (error) {
        console.error('Error actualizando producto:', error);
        res.status(500).json({ error: 'Error actualizando producto' });
    }
});

// Obtener foto de producto
router.get('/foto/:filename', (req, res) => {
    const { filename } = req.params;
    const filePath = path.join(__dirname, '../uploads/productos', filename);
    
    if (fs.existsSync(filePath)) {
        res.sendFile(filePath);
    } else {
        res.status(404).json({ error: 'Imagen no encontrada' });
    }
});

// =====================================================
// INVENTARIO
// =====================================================

// Obtener inventario de productos de una tienda por bodega
router.get('/inventario/:tiendaId', async (req, res) => {
    try {
        const { tiendaId } = req.params;
        
        const result = await pool.query(`
            SELECT 
                pi.id, pi.producto_id, pi.bodega_id, pi.stock,
                p.nombre as producto_nombre, p.foto_url,
                b.nombre as bodega_nombre
            FROM producto_inventario pi
            JOIN productos p ON pi.producto_id = p.id
            JOIN usuariosbodega b ON pi.bodega_id = b.id
            WHERE p.tienda_id = $1 AND p.activo = TRUE
            ORDER BY p.nombre, b.nombre
        `, [tiendaId]);
        
        res.json({ inventario: result.rows });
    } catch (error) {
        console.error('Error obteniendo inventario:', error);
        res.status(500).json({ error: 'Error obteniendo inventario' });
    }
});

// Obtener movimientos de inventario de una tienda
router.get('/inventario/:tiendaId/movimientos', async (req, res) => {
    try {
        const { tiendaId } = req.params;
        const { limite = 100 } = req.query;
        
        const result = await pool.query(`
            SELECT 
                im.*,
                p.nombre as producto_nombre,
                b.nombre as bodega_nombre
            FROM inventario_movimientos im
            JOIN productos p ON im.producto_id = p.id
            JOIN usuariosbodega b ON im.bodega_id = b.id
            WHERE p.tienda_id = $1
            ORDER BY im.fecha DESC
            LIMIT $2
        `, [tiendaId, parseInt(limite)]);
        
        res.json({ movimientos: result.rows });
    } catch (error) {
        console.error('Error obteniendo movimientos:', error);
        res.status(500).json({ error: 'Error obteniendo movimientos' });
    }
});

// =====================================================
// DROPSHIPPING
// =====================================================

// Obtener productos disponibles para dropshipping (de otras tiendas)
router.get('/dropshipping/disponibles/:tiendaId', async (req, res) => {
    try {
        const { tiendaId } = req.params;
        
        const result = await pool.query(`
            SELECT 
                p.id, p.nombre, p.caracteristicas, p.foto_url,
                p.precio_dropshipping, p.tienda_id as tienda_origen_id,
                t.nombre_comercial as tienda_origen_nombre,
                COALESCE(SUM(pi.stock), 0) as stock_total,
                CASE WHEN pd.id IS NOT NULL THEN TRUE ELSE FALSE END as ya_agregado
            FROM productos p
            JOIN usuario_tienda t ON p.tienda_id = t.id
            LEFT JOIN producto_inventario pi ON p.id = pi.producto_id
            LEFT JOIN producto_dropshipping pd ON p.id = pd.producto_id AND pd.tienda_id = $1
            WHERE p.permite_dropshipping = TRUE 
              AND p.activo = TRUE 
              AND p.tienda_id != $1
            GROUP BY p.id, t.nombre_comercial, pd.id
            ORDER BY p.nombre
        `, [tiendaId]);
        
        res.json({ productos: result.rows });
    } catch (error) {
        console.error('Error obteniendo productos dropshipping:', error);
        res.status(500).json({ error: 'Error obteniendo productos' });
    }
});

// Agregar producto como dropshipping
router.post('/dropshipping/agregar', async (req, res) => {
    try {
        const { producto_id, tienda_id, precio_venta } = req.body;
        
        // Verificar que el producto permite dropshipping y no es de la misma tienda
        const producto = await pool.query(`
            SELECT * FROM productos 
            WHERE id = $1 AND permite_dropshipping = TRUE AND activo = TRUE AND tienda_id != $2
        `, [producto_id, tienda_id]);
        
        if (producto.rows.length === 0) {
            return res.status(400).json({ error: 'Producto no disponible para dropshipping' });
        }
        
        const result = await pool.query(`
            INSERT INTO producto_dropshipping (producto_id, tienda_id, precio_venta)
            VALUES ($1, $2, $3)
            ON CONFLICT (producto_id, tienda_id) 
            DO UPDATE SET precio_venta = $3, activo = TRUE
            RETURNING *
        `, [producto_id, tienda_id, parseFloat(precio_venta) || producto.rows[0].precio_dropshipping]);
        
        res.json({ success: true, dropshipping: result.rows[0] });
    } catch (error) {
        console.error('Error agregando producto dropshipping:', error);
        res.status(500).json({ error: 'Error agregando producto' });
    }
});

// Quitar producto de dropshipping
router.delete('/dropshipping/:tiendaId/:productoId', async (req, res) => {
    try {
        const { tiendaId, productoId } = req.params;
        
        await pool.query(`
            UPDATE producto_dropshipping 
            SET activo = FALSE 
            WHERE tienda_id = $1 AND producto_id = $2
        `, [tiendaId, productoId]);
        
        res.json({ success: true });
    } catch (error) {
        console.error('Error quitando producto dropshipping:', error);
        res.status(500).json({ error: 'Error quitando producto' });
    }
});

// Actualizar precio de venta dropshipping
router.put('/dropshipping/:tiendaId/:productoId', async (req, res) => {
    try {
        const { tiendaId, productoId } = req.params;
        const { precio_venta } = req.body;
        
        const result = await pool.query(`
            UPDATE producto_dropshipping 
            SET precio_venta = $1 
            WHERE tienda_id = $2 AND producto_id = $3
            RETURNING *
        `, [parseFloat(precio_venta), tiendaId, productoId]);
        
        res.json({ success: true, dropshipping: result.rows[0] });
    } catch (error) {
        console.error('Error actualizando precio dropshipping:', error);
        res.status(500).json({ error: 'Error actualizando precio' });
    }
});

// =====================================================
// ADMIN - TODOS LOS PRODUCTOS
// =====================================================

// Obtener todos los productos (SOLO ADMIN)
router.get('/admin/todos', verificarToken, async (req, res) => {
    try {
        // Verificar que es admin
        if (req.usuario.tipo !== 'admin' && !req.usuario.es_admin) {
            return res.status(403).json({ error: 'Solo administradores pueden ver todos los productos' });
        }
        
        const result = await pool.query(`
            SELECT 
                p.*,
                t.nombre_comercial as tienda_nombre,
                t.correo as tienda_correo,
                COALESCE((
                    SELECT SUM(pi2.stock) 
                    FROM producto_inventario pi2 
                    WHERE pi2.producto_id = p.id
                ), 0) as stock_total,
                COALESCE(
                    (SELECT json_agg(json_build_object(
                        'bodega_id', pi.bodega_id,
                        'bodega_nombre', ub.nombre,
                        'cantidad', pi.stock
                    ) ORDER BY ub.nombre)
                    FROM producto_inventario pi
                    JOIN usuariosbodega ub ON pi.bodega_id = ub.id
                    WHERE pi.producto_id = p.id AND pi.stock > 0),
                    '[]'::json
                ) as stock_bodegas
            FROM productos p
            JOIN usuario_tienda t ON p.tienda_id = t.id
            ORDER BY t.nombre_comercial, p.nombre
        `);
        
        res.json(result.rows);
    } catch (error) {
        console.error('Error obteniendo productos admin:', error);
        res.status(500).json({ error: 'Error obteniendo productos' });
    }
});

// =====================================================
// PARA PEDIDOS - Obtener productos de tienda para selector
// =====================================================

router.get('/selector/:tiendaId', async (req, res) => {
    try {
        const { tiendaId } = req.params;
        const { bodegaId } = req.query;
        
        let query = `
            SELECT 
                p.id, p.nombre, p.precio_cliente, p.foto_url,
                p.tienda_id, 'propio' as tipo,
                NULL as precio_dropshipping_costo,
                COALESCE(pi.stock, 0) as stock
            FROM productos p
            LEFT JOIN producto_inventario pi ON p.id = pi.producto_id ${bodegaId ? 'AND pi.bodega_id = $2' : ''}
            WHERE p.tienda_id = $1 AND p.activo = TRUE
            
            UNION ALL
            
            SELECT 
                p.id, p.nombre, pd.precio_venta as precio_cliente, p.foto_url,
                p.tienda_id, 'dropshipping' as tipo,
                p.precio_dropshipping as precio_dropshipping_costo,
                COALESCE(pi.stock, 0) as stock
            FROM producto_dropshipping pd
            JOIN productos p ON pd.producto_id = p.id
            LEFT JOIN producto_inventario pi ON p.id = pi.producto_id ${bodegaId ? 'AND pi.bodega_id = $2' : ''}
            WHERE pd.tienda_id = $1 AND pd.activo = TRUE AND p.activo = TRUE
            
            ORDER BY nombre
        `;
        
        const params = bodegaId ? [tiendaId, bodegaId] : [tiendaId];
        const result = await pool.query(query, params);
        
        res.json({ productos: result.rows });
    } catch (error) {
        console.error('Error obteniendo productos para selector:', error);
        res.status(500).json({ error: 'Error obteniendo productos' });
    }
});

module.exports = router;
