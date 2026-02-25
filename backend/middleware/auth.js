const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'logistica_ultima_milla_secret_2024';

// Middleware de autenticación para rutas protegidas
function verificarToken(req, res, next) {
    const token = req.headers.authorization?.split(' ')[1];
    
    if (!token) {
        return res.status(401).json({ error: 'Token no proporcionado' });
    }

    // Verificar si es un token local (fallback)
    if (token.startsWith('local_')) {
        // Para tokens locales, asumimos que es admin
        req.usuario = {
            email: 'admin@logistica.com',
            es_admin: true,
            esAdmin: true,
            ciudad: 'admin'
        };
        return next();
    }

    try {
        // Verificar token JWT real
        const decoded = jwt.verify(token, JWT_SECRET);
        req.usuario = decoded;
        next();
    } catch (error) {
        console.log('❌ Auth: Token inválido -', error.message);
        return res.status(401).json({ error: 'Token inválido' });
    }
}

// Middleware para verificar que el usuario sea admin
function verificarAdmin(req, res, next) {
    if (!req.usuario || !req.usuario.es_admin) {
        return res.status(403).json({ error: 'Solo los administradores pueden acceder a esta función' });
    }
    next();
}

module.exports = { verificarToken, verificarAdmin };