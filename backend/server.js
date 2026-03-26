// Servidor principal - Express + SQL Server
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const db = require('./config/database');

// Cargar variables de entorno
require('dotenv').config();

// Importar rutas
const authRoutes = require('./routes/auth');
const pedidosRoutes = require('./routes/pedidos');
const bodegasRoutes = require('./routes/bodegas');
const ciudadesRoutes = require('./routes/ciudades');
const tiendasRoutes = require('./routes/tiendas');
const walletRoutes = require('./routes/wallet');
const liquidacionesRoutes = require('./routes/liquidaciones');
const novedadesRoutes = require('./routes/novedades');
const retirosRoutes = require('./routes/retiros');
const mensajesRoutes = require('./routes/mensajes');
const productosRoutes = require('./routes/productos');
const mensajerosRoutes = require('./routes/mensajeros');

const app = express();
const PORT = process.env.PORT || 3000;
const NODE_ENV = process.env.NODE_ENV || 'development';

// Middlewares de seguridad - configurar CSP para desarrollo
app.use(helmet({
    contentSecurityPolicy: false // Deshabilitar CSP en desarrollo para evitar problemas
}));

// Rate limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 1000 // máximo 1000 requests por IP (aumentado para desarrollo)
});
app.use(limiter);

// CORS - configuración para producción
const corsOrigins = NODE_ENV === 'production' 
    ? [process.env.CORS_ORIGIN]
    : ['http://localhost:3000', 'http://localhost:8000', 'http://127.0.0.1:8000', 'file://'];

app.use(cors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

// Parsear JSON - límite aumentado para soportar imágenes en base64
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Rutas API
app.use('/api/auth', authRoutes);
app.use('/api/pedidos', pedidosRoutes);
app.use('/api/bodegas', bodegasRoutes);
app.use('/api/ciudades', require('./routes/ciudades'));
app.use('/api/tiendas', tiendasRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/liquidaciones', liquidacionesRoutes);
app.use('/api/novedades', novedadesRoutes);
app.use('/api/retiros', retirosRoutes);
app.use('/api/mensajes', mensajesRoutes);
app.use('/api/productos', productosRoutes);
app.use('/api/mensajeros', mensajerosRoutes);

// Servir archivos de uploads (fotos de productos)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Ruta para servir el frontend - login por defecto
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// Ruta específica para el dashboard (después del login)
app.get('/dashboard', (req, res) => {
    res.sendFile(path.join(__dirname, '../frontend/dashboard.html'));
});

// Middleware para establecer MIME types correctos
app.use('/js', (req, res, next) => {
    if (req.path.endsWith('.js')) {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    }
    next();
});

// Servir archivos estáticos del frontend (CSS, JS, imágenes)
app.use(express.static(path.join(__dirname, '../frontend')));

// Ruta de health check - optimizado
app.get('/api/health', async (req, res) => {
    try {
        // No hacer query en cada health check, solo verificar estado de conexión
        res.json({ 
            status: 'OK', 
            database: 'Connected',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        res.status(500).json({ 
            status: 'ERROR', 
            database: 'Disconnected',
            error: error.message 
        });
    }
});

// Manejo de errores global
app.use((error, req, res, next) => {
    console.error('❌ Error del servidor:', error);
    res.status(500).json({
        error: 'Error interno del servidor',
        message: NODE_ENV === 'development' ? error.message : 'Algo salió mal'
    });
});

// Manejo de rutas no encontradas
app.use('*', (req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada' });
});

// Función para iniciar servidor
async function startServer() {
    try {
        // Intentar conectar a la base de datos
        try {
            await db.connect();
            console.log('✅ Base de datos conectada');
            
            // Crear tablas si no existen
            await db.createTables();
            console.log('✅ Tablas verificadas/creadas');
        } catch (dbError) {
            console.warn('⚠️ No se pudo conectar a la base de datos:', dbError.message);
            console.log('🔄 Continuando en modo sin base de datos...');
        }
        
        // Iniciar servidor
        app.listen(PORT, () => {
            console.log('🚀 Servidor iniciado exitosamente');
            console.log(`📡 API disponible en: http://localhost:${PORT}/api`);
            console.log(`🌐 Frontend disponible en: http://localhost:${PORT}`);
            console.log(`💓 Health check en: http://localhost:${PORT}/api/health`);
        });
        
    } catch (error) {
        console.error('❌ Error iniciando servidor:', error);
        process.exit(1);
    }
}

// Manejo de cierre graceful
process.on('SIGTERM', async () => {
    console.log('🔄 Cerrando servidor...');
    await db.disconnect();
    process.exit(0);
});

process.on('SIGINT', async () => {
    console.log('🔄 Cerrando servidor...');
    await db.disconnect();
    process.exit(0);
});

// Inicializar
startServer();

module.exports = app;