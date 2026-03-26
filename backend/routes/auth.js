// Rutas de autenticación
const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../config/database');
const { sendEmail } = require('../utils/email');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'logistica_ultima_milla_secret_2024';

function generarPasswordTemporal() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    let pwd = '';
    for (let i = 0; i < 10; i++) {
        pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return pwd;
}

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
            SELECT id, email, password_hash, nombre, id_ciudad, es_admin, activo, password_temporal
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
                       cedula_nit, telefono, estado as activo, password_temporal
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
            const resultMensajero = await db.query(`
                SELECT m.id, m.email, m.password_hash, m.nombre, m.cedula, m.telefono,
                       m.bodega_id, m.activo, m.password_temporal, b.nombre as bodega_nombre
                FROM mensajeros m
                LEFT JOIN usuariosbodega b ON m.bodega_id = b.id
                WHERE m.email = $1 AND m.activo = true
            `, [email]);

            if (resultMensajero.rows.length > 0) {
                usuario = resultMensajero.rows[0];
                tipoUsuario = 'mensajero';
                console.log('🛵 Usuario mensajero encontrado');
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
        } else if (tipoUsuario === 'mensajero') {
            await db.query(`
                UPDATE mensajeros
                SET ultimo_login = NOW()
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
            es_admin: usuario.es_admin === true,
            tipo: tipoUsuario,
            cedula_nit: usuario.cedula_nit || null,
            requiere_cambio_password: usuario.password_temporal === true,
            bodega_id: usuario.bodega_id || null,
            bodega_nombre: usuario.bodega_nombre || null,
            telefono: usuario.telefono || null,
            cedula: usuario.cedula || null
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
                es_admin: usuario.es_admin === true,
                tipo: tipoUsuario,
                cedula_nit: usuario.cedula_nit || null,
                requiere_cambio_password: usuario.password_temporal === true,
                bodega_id: usuario.bodega_id || null,
                bodega_nombre: usuario.bodega_nombre || null,
                telefono: usuario.telefono || null,
                cedula: usuario.cedula || null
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

// POST /api/auth/forgot-password - Recuperar contraseña por correo
router.post('/forgot-password', async (req, res) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json({ error: 'Email requerido' });
        }

        let usuario = null;
        let tabla = null;
        let campoEmail = null;

        const resultBodega = await db.query(`
            SELECT id, email, nombre
            FROM usuariosbodega
            WHERE email = $1 AND activo = true
        `, [email]);

        if (resultBodega.rows.length > 0) {
            usuario = resultBodega.rows[0];
            tabla = 'usuariosbodega';
            campoEmail = 'email';
        } else {
            const resultTienda = await db.query(`
                SELECT id, correo as email, nombre_comercial as nombre
                FROM usuario_tienda
                WHERE correo = $1 AND estado = true
            `, [email]);

            if (resultTienda.rows.length > 0) {
                usuario = resultTienda.rows[0];
                tabla = 'usuario_tienda';
                campoEmail = 'correo';
            }
        }

        if (!usuario) {
            const resultMensajero = await db.query(`
                SELECT id, email, nombre
                FROM mensajeros
                WHERE email = $1 AND activo = true
            `, [email]);

            if (resultMensajero.rows.length > 0) {
                usuario = resultMensajero.rows[0];
                tabla = 'mensajeros';
                campoEmail = 'email';
            }
        }

        if (usuario) {
            const tempPassword = generarPasswordTemporal();
            const passwordHash = await bcrypt.hash(tempPassword, 10);

            await db.query(`
                UPDATE ${tabla}
                SET password_hash = $1,
                    password_temporal = true,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = $2
            `, [passwordHash, usuario.id]);

            const subject = 'Recuperacion de contrasena - Logistica';
            const text = `Hola ${usuario.nombre || 'usuario'},\n\nTu nueva contrasena temporal es: ${tempPassword}\n\nTe recomendamos cambiarla al ingresar.`;
            const html = `<p>Hola ${usuario.nombre || 'usuario'},</p><p>Tu nueva contrasena temporal es: <strong>${tempPassword}</strong></p><p>Te recomendamos cambiarla al ingresar.</p>`;

            await sendEmail({ to: email, subject, text, html });
        }

        res.json({ success: true, message: 'Si el correo existe, enviaremos una contrasena temporal.' });
    } catch (error) {
        console.error('Error en forgot-password:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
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