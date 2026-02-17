// Sistema de autenticación con backend - Logística Última Milla
class AuthManager {
    constructor() {
        this.initLoginForm();
        this.checkExistingSession();
    }
    
    initLoginForm() {
        const loginForm = document.getElementById('loginForm');
        const ciudadInput = document.getElementById('ciudad');
        
        if (loginForm) {
            loginForm.addEventListener('submit', (e) => this.handleLogin(e));
        }
        
        // Foco automático en el campo de email al cargar
        if (ciudadInput) {
            ciudadInput.focus();
        }
    }
    
    checkExistingSession() {
        const sesionActual = localStorage.getItem('sesionActual');
        
        if (sesionActual) {
            try {
                const sesion = JSON.parse(sesionActual);
                
                // Verificar si la sesión no ha expirado (24 horas)
                const ahora = new Date().getTime();
                const tiempoSesion = sesion.timestamp || 0;
                const unaHora = 24 * 60 * 60 * 1000; // 24 horas en milisegundos
                
                if ((ahora - tiempoSesion) < unaHora) {
                    // Sesión válida, redireccionar
                    window.location.href = 'dashboard.html';
                    return;
                }
            } catch (error) {
                console.log('Error al verificar sesión existente:', error);
            }
        }
        
        // Limpiar cualquier sesión inválida
        this.clearSession();
    }

    async handleLogin(event) {
        event.preventDefault();
        
        const email = document.getElementById('ciudad').value.toLowerCase().trim();
        const password = document.getElementById('password').value;
        
        // Limpiar error anterior
        this.hideError();
        
        if (!email || !password) {
            this.showError('Por favor completa todos los campos');
            return;
        }

        console.log('🚀 Intentando login con backend:', { email });
        
        try {
            // Intentar login con backend
            const response = await fetch('http://localhost:3000/api/auth/login', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ email, password })
            });

            if (response.ok) {
                const data = await response.json();
                console.log('✅ Login exitoso con backend:', data);
                
                if (data.success && data.token) {
                    // Guardar token y datos de usuario
                    localStorage.setItem('token', data.token);
                    
                    // Guardar sesión en formato compatible con el dashboard
                    const sesion = {
                        email: data.user.email,
                        ciudad: data.user.ciudad || 'admin',
                        nombre: data.user.nombre,
                        esAdmin: data.user.esAdmin || false,
                        timestamp: new Date().getTime(),
                        usuario: data.user
                    };
                    
                    localStorage.setItem('sesionActual', JSON.stringify(sesion));
                    console.log('💾 Sesión guardada:', sesion);
                    
                    // Redireccionar al dashboard
                    window.location.href = 'dashboard.html';
                    return;
                }
            }
            
            // Si el backend falla, mostrar error específico
            const errorData = await response.json();
            console.error('❌ Error del backend:', errorData);
            this.showError(errorData.error || 'Error de autenticación');
            
        } catch (error) {
            console.warn('⚠️ Backend no disponible, usando login local:', error);
            
            // Fallback: login local solo para admin
            if (email === 'admin' && password === 'admin123') {
                const sesion = {
                    email: 'admin@logistica.com',
                    ciudad: 'admin',
                    nombre: 'Administrador',
                    esAdmin: true,
                    timestamp: new Date().getTime()
                };
                
                localStorage.setItem('sesionActual', JSON.stringify(sesion));
                localStorage.setItem('token', 'local_admin_token');
                window.location.href = 'dashboard.html';
                return;
            }
            
            this.showError('Email o contraseña incorrectos');
        }
    }
    
    showError(mensaje) {
        const errorDiv = document.getElementById('error-message') || this.createErrorDiv();
        errorDiv.textContent = mensaje;
        errorDiv.style.display = 'block';
        
        // Auto-ocultar después de 5 segundos
        setTimeout(() => this.hideError(), 5000);
    }
    
    hideError() {
        const errorDiv = document.getElementById('error-message');
        if (errorDiv) {
            errorDiv.style.display = 'none';
            errorDiv.textContent = '';
        }
    }
    
    createErrorDiv() {
        const errorDiv = document.createElement('div');
        errorDiv.id = 'error-message';
        errorDiv.className = 'error-message';
        errorDiv.style.cssText = `
            color: #e74c3c;
            background: rgba(231, 76, 60, 0.1);
            border: 1px solid #e74c3c;
            padding: 10px;
            margin: 10px 0;
            border-radius: 4px;
            display: none;
        `;
        
        const loginForm = document.getElementById('loginForm');
        if (loginForm) {
            loginForm.insertBefore(errorDiv, loginForm.firstChild);
        }
        
        return errorDiv;
    }
    
    clearSession() {
        localStorage.removeItem('sesionActual');
        localStorage.removeItem('token');
    }
    
    logout() {
        this.clearSession();
        window.location.href = 'index.html';
    }
}

// Inicializar cuando el DOM esté listo
document.addEventListener('DOMContentLoaded', function() {
    new AuthManager();
});

// Función global para logout (opcional)
function logout() {
    const authManager = new AuthManager();
    authManager.logout();
}