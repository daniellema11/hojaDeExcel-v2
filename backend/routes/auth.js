// Rutas de autenticación
const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../config/database');

const router = express.Router();
const JWT_SECRET = 'logistica_ultima_milla_secret_2024'; // En producción usar variable de entorno

// Middleware para verificar JWT
const verifyToken = (req, res, next) => {
    const token = req.headers.authorization?.split(' ')[1];
    
    if (!token) {
        return res.status(401).json({ error: 'Token requerido' });
    }
    
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (error) {
        res.status(401).json({ error: 'Token inválido' });
    }
};

// POST /api/auth/login - Iniciar sesión
router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        
        if (!email || !password) {
            return res.status(400).json({ error: 'Email y contraseña requeridos' });
        }
        
        let usuario = null;
        let tipoUsuario = null;
        
        // 1. Primero buscar en usuariosBodega (admin/bodegas)
        const resultBodega = await db.query(`
            SELECT id, email, password_hash, nombre, id_ciudad, es_admin, activo
            FROM usuariosbodega 
            WHERE email = $1 AND activo = true
        `, [email]);
        
        if (resultBodega.rows.length > 0) {
            usuario = resultBodega.rows[0];
            tipoUsuario = usuario.es_admin ? 'admin' : 'bodega';
            console.log('🔍 Usuario bodega encontrado:', tipoUsuario);
        } else {
            // 2. Si no existe, buscar en usuario_tienda
            const resultTienda = await db.query(`
                SELECT id, correo as email, password_hash, nombre_comercial as nombre, 
                       cedula_nit, telefono, estado as activo
                FROM usuario_tienda 
                WHERE correo = $1 AND estado = true
            `, [email]);
            
            if (resultTienda.rows.length > 0) {
                usuario = resultTienda.rows[0];
                tipoUsuario = 'tienda';
                console.log('🏪 Usuario tienda encontrado');
            }
        }
        
        if (!usuario) {
            return res.status(401).json({ error: 'Credenciales inválidas' });
        }
        
        console.log('👤 Usuario datos:', { 
            id: usuario.id, 
            email: usuario.email, 
            nombre: usuario.nombre,
            tipo: tipoUsuario
        });
        
        // Verificar contraseña
        const passwordValid = await bcrypt.compare(password, usuario.password_hash);
        
        console.log('🔐 Contraseña válida:', passwordValid);
        
        if (!passwordValid) {
            return res.status(401).json({ error: 'Credenciales inválidas' });
        }
        
        // Actualizar último login según tipo
        if (tipoUsuario === 'tienda') {
            await db.query(`
                UPDATE usuario_tienda 
                SET ultimo_acceso = NOW() 
                WHERE id = $1
            `, [usuario.id]);
        } else {
            await db.query(`
                UPDATE usuariosbodega 
                SET ultimo_login = NOW() 
                WHERE id = $1
            `, [usuario.id]);
        }
        
        // Obtener nombre de ciudad si es usuario de bodega
        let ciudadNombre = null;
        if (tipoUsuario === 'bodega' && usuario.id_ciudad) {
            console.log('🏙️ Buscando ciudad para ID:', usuario.id_ciudad);
            const ciudadResult = await db.query(`
                SELECT nombre FROM ciudades_flete WHERE id_ciudad = $1
            `, [usuario.id_ciudad]);
            ciudadNombre = ciudadResult.rows[0]?.nombre || null;
            console.log('🏙️ Ciudad encontrada:', ciudadNombre);
        }
        
        console.log('📋 Datos finales usuario:', { 
            ciudad: ciudadNombre, 
            tipo: tipoUsuario,
            esAdmin: tipoUsuario === 'admin'
        });
        
        // Crear JWT token
        const token = jwt.sign({
            id: usuario.id,
            email: usuario.email,
            nombre: usuario.nombre,
            ciudad: ciudadNombre,
            esAdmin: tipoUsuario === 'admin',
            tipo: tipoUsuario,
            cedula_nit: usuario.cedula_nit || null // Solo para tiendas
        }, JWT_SECRET, { expiresIn: '24h' });
        
        res.json({
            success: true,
            token,
            tipo: tipoUsuario, // Enviar tipo para redirección
            user: {
                id: usuario.id,
                email: usuario.email,
                nombre: usuario.nombre,
                ciudad: ciudadNombre,
                esAdmin: tipoUsuario === 'admin',
                tipo: tipoUsuario,
                cedula_nit: usuario.cedula_nit || null
            }
        });
        
    } catch (error) {
        console.error('Error en login:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// POST /api/auth/verify - Verificar token
router.post('/verify', verifyToken, (req, res) => {
    res.json({
        success: true,
        user: req.user
    });
});

// POST /api/auth/logout - Cerrar sesión (opcional, el JWT expira automáticamente)
router.post('/logout', verifyToken, (req, res) => {
    res.json({ success: true, message: 'Sesión cerrada' });
});

// GET /api/auth/profile - Obtener perfil del usuario
router.get('/profile', verifyToken, async (req, res) => {
    try {
        const result = await db.query(`
            SELECT id, email, nombre, ciudad, es_admin, fecha_creacion, ultimo_login
            FROM usuarios 
            WHERE id = @id
        `, { id: req.user.id });
        
        if (result.recordset.length === 0) {
            return res.status(404).json({ error: 'Usuario no encontrado' });
        }
        
        res.json({ success: true, user: result.recordset[0] });
        
    } catch (error) {
        console.error('Error obteniendo perfil:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

module.exports = router;