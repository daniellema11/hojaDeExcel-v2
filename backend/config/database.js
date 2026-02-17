const Pool = require('pg').Pool;
const types = require('pg').types;
require('dotenv').config();

// Desactivar la conversión automática de TIMESTAMP a Date
// Tipo 1114 = TIMESTAMP WITHOUT TIME ZONE
// Tipo 1184 = TIMESTAMP WITH TIME ZONE
types.setTypeParser(1114, (val) => val); // Devolver como string sin convertir
types.setTypeParser(1184, (val) => val); // Devolver como string sin convertir

const config = {
    host: process.env.DB_HOST || 'localhost',
    database: process.env.DB_NAME || 'pedidoslogis',
    user: process.env.DB_USER || 'postgres', // Forzar postgres explícitamente
    password: process.env.DB_PASSWORD || 'postgres123', // Forzar password explícito
    port: parseInt(process.env.DB_PORT) || 5433,
    max: 10, // Pool más amplio
    idleTimeoutMillis: 30000, // 30 segundos de idle timeout
    connectionTimeoutMillis: 5000
};

class DatabaseConnection {
    constructor() {
        this.pool = new Pool(config);
        this.pool.on('error', (err) => {
            console.error('❌ Error inesperado en el pool:', err);
        });
    }

    async connect() {
        try {
            const client = await this.pool.connect();
            client.release(); // Liberar inmediatamente después de verificar
            console.log('✅ Conexión exitosa a PostgreSQL');
        } catch (error) {
            console.error('❌ Error conectando a PostgreSQL:', error.message);
            throw error;
        }
    }

    async disconnect() {
        try {
            await this.pool.end();
            console.log('✅ Desconectado de PostgreSQL');
        } catch (error) {
            console.error('❌ Error desconectando:', error.message);
        }
    }

    async query(queryText, params = []) {
        try {
            const result = await this.pool.query(queryText, params);
            return result;
        } catch (error) {
            console.error('❌ Error ejecutando query:', error.message);
            throw error;
        }
    }

    // Obtener un cliente del pool para transacciones
    async getClient() {
        return await this.pool.connect();
    }

    async createTables() {
        // Las tablas ya están creadas en pgAdmin4
        // Solo verificamos que existan
        try {
            const result = await this.pool.query(`
                SELECT table_name 
                FROM information_schema.tables 
                WHERE table_schema = 'public' 
                AND table_name IN ('ciudades_flete', 'usuariosbodega', 'pedidos', 'novedades', 'historial_estados')
            `);
            
            const expectedTables = ['ciudades_flete', 'usuariosbodega', 'pedidos', 'novedades', 'historial_estados'];
            const existingTables = result.rows.map(row => row.table_name);
            
            console.log('✅ Tablas encontradas:', existingTables.join(', '));
            
            if (existingTables.length >= expectedTables.length) {
                console.log('✅ Todas las tablas principales están presentes');
            } else {
                console.warn('⚠️ Algunas tablas pueden faltar. Ejecuta el archivo 01-schema.sql en pgAdmin4');
            }
            
            return true;
        } catch (error) {
            console.error('❌ Error verificando tablas:', error.message);
            throw error;
        }
    }
}

module.exports = new DatabaseConnection();