// Configuración de la API
const API_CONFIG = {
    // Para desarrollo local
    BASE_URL: 'http://localhost:3000/api',
    
    // Para producción en hosting
    // BASE_URL: '/sistemapedidos/api',
    
    ENDPOINTS: {
        BODEGAS: '/bodegas',
        CIUDADES: '/ciudades',
        PEDIDOS: '/pedidos',
        AUTH: '/auth',
        REPORTES: '/reportes'
    },
    
    // Función helper para construir URLs
    getURL: function(endpoint) {
        return this.BASE_URL + this.ENDPOINTS[endpoint];
    },
    
    // Función helper para construir URLs con ID
    getURLWithId: function(endpoint, id) {
        return this.BASE_URL + this.ENDPOINTS[endpoint] + '/' + id;
    }
};

// Función global para hacer fetch con la configuración correcta
window.apiRequest = async function(url, options = {}) {
    // Si la URL empieza con http, usarla tal como está
    // Si no, agregar el BASE_URL
    const fullUrl = url.startsWith('http') ? url : API_CONFIG.BASE_URL + url;
    
    return fetch(fullUrl, {
        headers: {
            'Content-Type': 'application/json',
            ...options.headers
        },
        ...options
    });
};