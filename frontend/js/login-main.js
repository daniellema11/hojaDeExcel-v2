document.addEventListener('DOMContentLoaded', function() {
    // Elementos del DOM
    const loginForm = document.getElementById('loginForm');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const showPasswordCheckbox = document.getElementById('showPassword');
    const loginBtn = document.getElementById('loginBtn');
    const errorMessage = document.getElementById('errorMessage');
    const successMessage = document.getElementById('successMessage');
    const forgotPasswordLink = document.getElementById('forgotPasswordLink');
    const forgotModal = document.getElementById('forgotPasswordModal');
    const forgotClose = document.getElementById('forgotPasswordClose');
    const forgotCancel = document.getElementById('forgotCancel');
    const forgotSubmit = document.getElementById('forgotSubmit');
    const forgotEmail = document.getElementById('forgotEmail');
    const forgotError = document.getElementById('forgotError');
    const forgotSuccess = document.getElementById('forgotSuccess');

    // Verificar sesión existente - DESACTIVADO para ir siempre al login primero
    // checkExistingSession();

    // Verificar elementos existen
    console.log('Elements found:', {
        loginForm: !!loginForm,
        emailInput: !!emailInput,
        passwordInput: !!passwordInput,
        showPasswordCheckbox: !!showPasswordCheckbox,
        loginBtn: !!loginBtn
    });

    // Event listeners
    loginForm.addEventListener('submit', handleLogin);
    
    if (showPasswordCheckbox && passwordInput) {
        console.log('Adding event listener to showPassword checkbox');
        showPasswordCheckbox.addEventListener('change', function() {
            console.log('Checkbox changed:', showPasswordCheckbox.checked);
            if (showPasswordCheckbox.checked) {
                passwordInput.type = 'text';
                console.log('Password shown');
            } else {
                passwordInput.type = 'password';
                console.log('Password hidden');
            }
        });
    } else {
        console.error('Missing elements:', {
            showPasswordCheckbox: !!showPasswordCheckbox,
            passwordInput: !!passwordInput
        });
    }

    // Verificar si ya hay sesión activa
    function checkExistingSession() {
        const sesion = localStorage.getItem('sesionUsuario') || localStorage.getItem('sesionActual');
        if (sesion) {
            try {
                const userData = JSON.parse(sesion);
                if (userData.usuario || userData.ciudad) {
                    console.log('Sesión encontrada, redirigiendo...');
                    // Redireccionar según tipo de usuario
                    if (userData.tipo === 'tienda') {
                        window.location.href = 'tienda.html';
                    } else if (userData.tipo === 'mensajero') {
                        window.location.href = 'mensajero.html';
                    } else {
                        window.location.href = 'dashboard.html';
                    }
                    return;
                }
            } catch (error) {
                console.log('Error al verificar sesión:', error);
                localStorage.removeItem('sesionUsuario');
                localStorage.removeItem('sesionActual');
            }
        }
    }

    // Manejar envío del formulario
    async function handleLogin(event) {
        event.preventDefault();
        
        const email = emailInput.value.trim();
        const password = passwordInput.value.trim();

        if (!email || !password) {
            showError('Por favor completa todos los campos');
            return;
        }

        setLoading(true);
        hideMessages();

        try {
            // Intentar login con backend
            const response = await fetch('http://localhost:3000/api/auth/login', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ email, password })
            });

            const data = await response.json();

            if (response.ok && data.success) {
                console.log('✅ Login exitoso:', data);
                console.log('👤 Tipo de usuario:', data.tipo);
                
                const userData = {
                    email: data.user.email,
                    usuario: data.user,
                    token: data.token,
                    ciudad: data.user.ciudad,
                    esAdmin: data.user.esAdmin,
                    nombre: data.user.nombre,
                    tipo: data.tipo || data.user.tipo || 'admin',
                    requiere_cambio_password: data.user.requiere_cambio_password === true,
                    timestamp: Date.now()
                };

                // Guardar token y sesión
                localStorage.setItem('token', data.token);
                localStorage.setItem('sesionActual', JSON.stringify(userData));
                showSuccess('¡Login exitoso! Redirigiendo...');
                
                // Redireccionar según tipo de usuario
                setTimeout(() => {
                    if (data.tipo === 'tienda') {
                        console.log('🏪 Redirigiendo a interfaz de tienda');
                        window.location.href = 'tienda.html';
                    } else if (data.tipo === 'mensajero') {
                        console.log('🛵 Redirigiendo a interfaz de mensajero');
                        window.location.href = 'mensajero.html';
                    } else {
                        console.log('🏢 Redirigiendo a interfaz admin/bodega');
                        window.location.href = 'dashboard.html';
                    }
                }, 1000);
            } else {
                throw new Error(data.error || 'Credenciales inválidas');
            }

        } catch (error) {
            console.warn('Backend no disponible, usando login local:', error.message);
            
            // Fallback a login local
            const loginSuccess = attemptLocalLogin(email, password);
            if (loginSuccess) {
                showSuccess('¡Login exitoso! Redirigiendo...');
                setTimeout(() => {
                    window.location.href = 'dashboard.html';
                }, 1000);
            } else {
                showError('Email o contraseña incorrectos');
            }

        } finally {
            setLoading(false);
        }
    }

    // Login local (fallback)
    function attemptLocalLogin(email, password) {
        const usuarios = {
            'admin@logistica.com': { password: 'admin123', ciudad: 'admin', nombre: 'Administrador', esAdmin: true },
            'cali@logistica.com': { password: 'cali2024', ciudad: 'cali', nombre: 'Usuario Cali', esAdmin: false },
            'barranquilla@logistica.com': { password: 'baq2024', ciudad: 'barranquilla', nombre: 'Usuario Barranquilla', esAdmin: false },
            'bogota@logistica.com': { password: 'bog2024', ciudad: 'bogota', nombre: 'Usuario Bogotá', esAdmin: false },
            'pereira@logistica.com': { password: 'per2024', ciudad: 'pereira', nombre: 'Usuario Pereira', esAdmin: false },
            'bucaramanga@logistica.com': { password: 'buc2024', ciudad: 'bucaramanga', nombre: 'Usuario Bucaramanga', esAdmin: false },
            'ibague@logistica.com': { password: 'iba2024', ciudad: 'ibague', nombre: 'Usuario Ibagué', esAdmin: false },
            'neiva@logistica.com': { password: 'nei2024', ciudad: 'neiva', nombre: 'Usuario Neiva', esAdmin: false },
            'cartagena@logistica.com': { password: 'ctg2024', ciudad: 'cartagena', nombre: 'Usuario Cartagena', esAdmin: false },
            'santamarta@logistica.com': { password: 'smt2024', ciudad: 'santa-marta', nombre: 'Usuario Santa Marta', esAdmin: false },
            'cucuta@logistica.com': { password: 'cuc2024', ciudad: 'cucuta', nombre: 'Usuario Cúcuta', esAdmin: false },
            'valledupar@logistica.com': { password: 'val2024', ciudad: 'valledupar', nombre: 'Usuario Valledupar', esAdmin: false },
            'manizales@logistica.com': { password: 'man2024', ciudad: 'manizales', nombre: 'Usuario Manizales', esAdmin: false },
            'medellin@logistica.com': { password: 'med2024', ciudad: 'medellin', nombre: 'Usuario Medellín', esAdmin: false },
            'monteria@logistica.com': { password: 'mon2024', ciudad: 'monteria', nombre: 'Usuario Montería', esAdmin: false },
            'pasto@logistica.com': { password: 'pas2024', ciudad: 'pasto', nombre: 'Usuario Pasto', esAdmin: false },
            'popayan@logistica.com': { password: 'pop2024', ciudad: 'popayan', nombre: 'Usuario Popayán', esAdmin: false },
            'sincelejo@logistica.com': { password: 'sin2024', ciudad: 'sincelejo', nombre: 'Usuario Sincelejo', esAdmin: false },
            'tunja@logistica.com': { password: 'tun2024', ciudad: 'tunja', nombre: 'Usuario Tunja', esAdmin: false }
        };

        const usuario = usuarios[email];
        if (usuario && usuario.password === password) {
            // Verificar si el usuario está activo (por defecto todos están activos)
            if (usuario.activo === false) {
                showError('Usuario inactivo. Contacte al administrador.');
                return false;
            }
            
            const userData = {
                usuario: {
                    email: email,
                    nombre: usuario.nombre,
                    ciudad: usuario.ciudad,
                    es_admin: usuario.esAdmin
                },
                ciudad: usuario.ciudad,
                esAdmin: usuario.esAdmin,
                timestamp: Date.now(),
                token: 'local_' + Date.now()
            };

            // Guardar token y sesión
            localStorage.setItem('token', userData.token);
            localStorage.setItem('sesionUsuario', JSON.stringify(userData));
            localStorage.setItem('sesionActual', JSON.stringify(userData));
            return true;
        }
        return false;
    }

    // Estados de carga y mensajes
    function setLoading(loading) {
        if (loading) {
            loginBtn.disabled = true;
            loginBtn.textContent = 'Ingresando...';
            loginBtn.classList.add('loading');
            loginForm.classList.add('loading');
        } else {
            loginBtn.disabled = false;
            loginBtn.textContent = 'Ingresar';
            loginBtn.classList.remove('loading');
            loginForm.classList.remove('loading');
        }
    }

    function showError(message) {
        errorMessage.textContent = message;
        errorMessage.style.display = 'block';
        successMessage.style.display = 'none';
    }

    function showSuccess(message) {
        successMessage.textContent = message;
        successMessage.style.display = 'block';
        errorMessage.style.display = 'none';
    }

    function hideMessages() {
        errorMessage.style.display = 'none';
        successMessage.style.display = 'none';
    }

    function mostrarForgotModal() {
        if (!forgotModal) return;
        forgotModal.style.display = 'flex';
        if (forgotEmail) {
            forgotEmail.value = '';
            forgotEmail.focus();
        }
        if (forgotError) forgotError.style.display = 'none';
        if (forgotSuccess) forgotSuccess.style.display = 'none';
    }

    function cerrarForgotModal() {
        if (forgotModal) forgotModal.style.display = 'none';
    }

    async function enviarForgotPassword() {
        if (!forgotEmail) return;
        const email = forgotEmail.value.trim();

        if (!email) {
            if (forgotError) {
                forgotError.textContent = 'Ingresa tu correo';
                forgotError.style.display = 'block';
            }
            return;
        }

        if (forgotError) forgotError.style.display = 'none';
        if (forgotSuccess) forgotSuccess.style.display = 'none';

        try {
            const response = await fetch('http://localhost:3000/api/auth/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email })
            });

            const data = await response.json();
            if (response.ok) {
                if (forgotSuccess) {
                    forgotSuccess.textContent = data.message || 'Si el correo existe, enviaremos una contrasena temporal.';
                    forgotSuccess.style.display = 'block';
                }
            } else if (forgotError) {
                forgotError.textContent = data.error || 'No se pudo enviar el correo';
                forgotError.style.display = 'block';
            }
        } catch (error) {
            if (forgotError) {
                forgotError.textContent = 'Error de conexion';
                forgotError.style.display = 'block';
            }
        }
    }

    if (forgotPasswordLink) {
        forgotPasswordLink.addEventListener('click', mostrarForgotModal);
    }

    if (forgotClose) {
        forgotClose.addEventListener('click', cerrarForgotModal);
    }

    if (forgotCancel) {
        forgotCancel.addEventListener('click', cerrarForgotModal);
    }

    if (forgotModal) {
        forgotModal.addEventListener('click', (event) => {
            if (event.target === forgotModal) cerrarForgotModal();
        });
    }

    if (forgotSubmit) {
        forgotSubmit.addEventListener('click', enviarForgotPassword);
    }
});