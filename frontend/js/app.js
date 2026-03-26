//  VERSIN: 2025-02-05-v2 - Dashboard Fix
console.log(' APP.JS CARGADO - VERSIN: 2025-02-05-v2 ');

//  FUNCIN GLOBAL para editar tienda (disponible desde el HTML)
window.editarTienda = function(tiendaId) {
    console.log(' FUNCIN EDITAR LLAMADA - ID:', tiendaId);
    console.log(' window.tiendasData existe:', !!window.tiendasData);
    console.log(' Contenido window.tiendasData:', window.tiendasData);
    
    try {
        const tienda = window.tiendasData ? window.tiendasData[tiendaId] : null;
        
        console.log(' Tienda encontrada:', tienda);
        
        if (!tienda) {
            console.error(' No se encontr la tienda con ID:', tiendaId);
            console.error(' IDs disponibles:', window.tiendasData ? Object.keys(window.tiendasData) : 'ninguno');
            alert('Error: No se pudo cargar la informacin de la tienda');
            return;
        }
        
        console.log(' Datos de la tienda para editar:', tienda);
        mostrarModalTienda(tienda);
    } catch (error) {
        console.error(' Error en editarTienda:', error);
        alert('Error: ' + error.message);
    }
};

// Sistema de Gestin de Pedidos - Mltiples Bodegas
class PedidosManager {
    constructor() {
        // Verificar autenticacin antes de inicializar
        if (!this.verificarAutenticacion()) {
            return;
        }
        
        this.pedidosPorBodega = {};
        this.pedidoEditando = null;
        this.sesionActual = this.obtenerSesionActual();
        // Si es admin, empezar en dashboard
        const ciudadSesion = this.sesionActual.ciudad || this.sesionActual.usuario?.ciudad || '';
        this.bodegaActual = this.sesionActual.esAdmin ? 'dashboard' : this.normalizarIdBodega(ciudadSesion);
        this.dashboardActivo = this.sesionActual.esAdmin; // Flag para mantener dashboard activo
        this.bodegas = []; // Se cargar dinmicamente
        this.bodegasData = []; // Datos completos de bodegas
        this.ciudades = [];
        this.editandoCiudadId = null;
        this.guardandoCiudad = false;
        this.menuContextualActivo = null;
        this.pedidoSeleccionado = null;
        this.selectedPedidos = new Set(); // IDs de pedidos seleccionados
        this.cargandoPedidos = false;
        
        // Variables de paginacin
        this.paginaActual = 1;
        // Cargar preferencia de registros por pgina (mnimo 20, mximo 100, default 20)
        const savedPorPagina = parseInt(localStorage.getItem('adminPedidosPorPagina')) || 20;
        this.pedidosPorPagina = Math.max(20, Math.min(100, savedPorPagina));
        this.totalPaginas = 1;
        this.pedidosActuales = []; // Pedidos despus de filtrar
        this.liquidacionPendienteIds = [];
        this.liquidacionPedidos = [];
        this.liquidacionSeleccionados = new Set();
        this.liquidacionSoporte = null;
        this.pagosLiquidaciones = [];
        this.imagenMensajeBase64 = null;
        this.imagenMensajeNombre = null;
        this.imagenMensajeCargando = false;
        this.mensajeros = [];
        
        // Limpiar datos previos para empezar limpio
        this.limpiarDatosLocales();
        
        this.init();
    }

    // Obtener fecha actual en zona horaria de Colombia (UTC-5)
    obtenerFechaActualColombia() {
        // Crear fecha local de Colombia directamente (sin UTC)
        const ahora = new Date();
        const ao = ahora.getFullYear();
        const mes = (ahora.getMonth() + 1).toString().padStart(2, '0');
        const dia = ahora.getDate().toString().padStart(2, '0');
        const horas = ahora.getHours().toString().padStart(2, '0');
        const minutos = ahora.getMinutes().toString().padStart(2, '0');
        const segundos = ahora.getSeconds().toString().padStart(2, '0');
        const ms = ahora.getMilliseconds().toString().padStart(3, '0');
        
        // Formato ISO SIN la Z - as se guarda como hora local en PostgreSQL
        return `${ao}-${mes}-${dia}T${horas}:${minutos}:${segundos}.${ms}`;
    }

    // Formatear fecha para mostrar - SIN conversiones de zona horaria
    formatearFechaColombia(fechaISO) {
        if (!fechaISO) return '';
        
        try {
            // Convertir a string si es objeto Date
            let fechaStr = fechaISO instanceof Date ? fechaISO.toISOString() : String(fechaISO);
            
            // Quitar la Z y cualquier zona horaria
            fechaStr = fechaStr.replace('Z', '').replace(/[+-]\d{2}:\d{2}$/, '');
            
            // Parsear los componentes - soporta formato con T o con espacio
            // Formato: YYYY-MM-DD HH:mm:ss o YYYY-MM-DDTHH:mm:ss
            const partes = fechaStr.match(/(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})/);
            if (!partes) return '';
            
            const [, ao, mes, dia, horas, minutos] = partes;
            
            return `${dia}/${mes}/${ao}, ${horas}:${minutos}`;
        } catch (error) {
            return '';
        }
    }

    async init() {
        console.log(' INIT: Iniciando aplicacin...');
        
        // Verificar si es admin para mostrar dashboard al inicio
        const esAdmin = this.sesionActual.esAdmin;
        console.log(' INIT: esAdmin =', esAdmin, 'bodegaActual inicial =', this.bodegaActual);
        
        this.configurarInterfazUsuario();
        
        // Configurar pestaas segn tipo de usuario para evitar parpadeo
        this.ocultarPestaasOtrasCiudades();
        
        await this.cargarBodegas(); // Cargar bodegas dinmicamente primero
        console.log(' INIT: Despus de cargarBodegas, bodegaActual =', this.bodegaActual);
        
        await this.cargarPedidos(); // Esperar a que carguen los pedidos
        console.log(' INIT: Despus de cargarPedidos, bodegaActual =', this.bodegaActual);
        
        await this.cargarCiudades();
        this.actualizarOpcionesCiudades();
        
        // Cargar mensajeros para filtros y asignación
        await this.cargarMensajerosParaFiltro();
        this.configurarEventosAsignacionMensajero();
        
        this.configurarEventosPestanas();
        this.configurarEventos();
        this.configurarEventosConfiguracion();
        this.configurarEventosColores();
        this.configurarActualizacionAutomatica();
        
        console.log(' INIT: Configuracin completa, mostrando vista inicial...');
        
        // Mostrar vista segn tipo de usuario
        if (esAdmin) {
            console.log(' INIT: Es admin, mostrando Dashboard');
            // Forzar dashboard para admin
            this.bodegaActual = 'dashboard';
            this.dashboardActivo = true;
            this.mostrarDashboard();
        } else {
            // Para usuarios de bodega, ir directo a su bodega
            console.log(' INIT: No es admin, mostrando bodega:', this.bodegaActual);
            this.dashboardActivo = false;
            this.actualizarEstadisticas();
            this.renderizarTabla();
            this.actualizarBodegaActual();
        }
        
        console.log(' INIT: Finalizado, bodegaActual =', this.bodegaActual);
    }

    //  Funcin para limpiar todos los datos locales y empezar limpio
    limpiarDatosLocales() {
        // Mantener solo la sesin del usuario, limpiar todo lo dems
        const sesionActual = localStorage.getItem('sesionActual');
        
        // Limpiar localStorage relacionado con datos
        localStorage.removeItem('pedidosPorBodega');
        localStorage.removeItem('ciudades');
        localStorage.removeItem('bodegas');
        localStorage.removeItem('datosInicializados');
        
        // Restaurar sesin si exista
        if (sesionActual) {
            localStorage.setItem('sesionActual', sesionActual);
        }
        
        console.log(' Datos locales limpiados - App lista para empezar limpia');
    }

    // Funcin para cargar bodegas dinmicamente desde la base de datos
    async cargarBodegas() {
        try {
            const response = await fetch('http://localhost:3000/api/bodegas', {
                headers: {
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                }
            });

            if (response.ok) {
                const bodegas = await response.json();
                
                // Filtrar solo bodegas activas que no son admin y tienen cobertura
                const bodegasActivas = bodegas.filter(bodega => {
                    const esActiva = bodega.estado === 'activa' || bodega.activo === true || bodega.activo === 1;
                    const noEsAdmin = !bodega.es_admin || bodega.es_admin === false || bodega.es_admin === 0;
                    const tieneCobertura = bodega.ciudades_cobertura && bodega.ciudades_cobertura.length > 0;
                    return esActiva && noEsAdmin && tieneCobertura;
                });
                
                // Guardar datos completos de bodegas para referencia
                this.bodegasData = bodegasActivas;

                // Si es usuario de bodega y no tiene ciudad en sesion, inferirla por email
                if (!this.sesionActual.esAdmin) {
                    const ciudadSesion = this.sesionActual.ciudad || this.sesionActual.usuario?.ciudad || '';
                    if (!ciudadSesion) {
                        const emailSesion = (this.sesionActual.email || this.sesionActual.usuario?.email || '').toLowerCase();
                        const bodegaPorEmail = this.bodegasData.find(b => (b.email || '').toLowerCase() === emailSesion);
                        if (bodegaPorEmail && bodegaPorEmail.nombre) {
                            const ciudadInferida = this.normalizarIdBodega(bodegaPorEmail.nombre);
                            this.sesionActual.ciudad = ciudadInferida;
                            if (!this.sesionActual.usuario) {
                                this.sesionActual.usuario = { email: emailSesion, ciudad: ciudadInferida };
                            } else {
                                this.sesionActual.usuario.ciudad = ciudadInferida;
                            }
                            localStorage.setItem('sesionActual', JSON.stringify(this.sesionActual));
                            this.bodegaActual = ciudadInferida;
                        }
                    }
                }
                
                // Extraer identificadores de bodega usando NOMBRE (no prefijo) para coincidir con pedidos
                this.bodegas = bodegasActivas
                    .map(bodega => {
                        // Usar NOMBRE de bodega como identificador (normalizado)
                        const identificador = (bodega.nombre || '').toLowerCase()
                            .normalize('NFD')
                            .replace(/[\u0300-\u036f]/g, '')
                            .replace(/\s+/g, '-')
                            .replace(/[^a-z0-9-]/g, '');
                        return identificador;
                    })
                    .filter((id, index, array) => id && array.indexOf(id) === index)
                    .sort();

                console.log(' Bodegas cargadas dinmicamente:', this.bodegas);
                console.log(' Datos completos de bodegas:', this.bodegasData);

                // Regenerar las pestaas dinmicamente
                this.regenerarPestanas();

                // Si no hay bodega actual vlida, usar la primera disponible (excepto para admin que inicia en dashboard)
                const esAdmin = this.sesionActual.esAdmin;
                if (!esAdmin && !this.bodegas.includes(this.bodegaActual) && this.bodegas.length > 0) {
                    this.bodegaActual = this.bodegas[0];
                    console.log(' Bodega asignada para usuario no-admin:', this.bodegaActual);
                }
                // Para admin, mantener dashboard
                if (esAdmin && this.dashboardActivo) {
                    this.bodegaActual = 'dashboard';
                    console.log(' Admin mantiene dashboard activo');
                }
            } else {
                console.error('Error al cargar bodegas:', response.statusText);
                this.bodegas = [];
                this.bodegasData = [];
            }
        } catch (error) {
            console.error('Error al cargar bodegas:', error);
            this.bodegas = [];
            this.bodegasData = [];
        }
    }

    // Funcin para regenerar pestaas dinmicamente
    regenerarPestanas() {
        const tabsNav = document.getElementById('tabsNav');
        if (!tabsNav) {
            console.warn(' No se encontr el contenedor de pestaas');
            return;
        }

        // Limpiar pestaas existentes
        tabsNav.innerHTML = '';

        // Verificar si es admin para marcar Dashboard como activo
        const sesion = this.sesionActual || JSON.parse(localStorage.getItem('sesionActual') || '{}');
        const usuario = sesion.usuario || JSON.parse(localStorage.getItem('usuario') || '{}');
        const esAdmin = !!(
            sesion.esAdmin || sesion.es_admin ||
            usuario.esAdmin || usuario.es_admin
        );

        // Agregar pestana de Dashboard solo para admin
        if (esAdmin) {
            const dashBtn = document.createElement('button');
            dashBtn.className = 'tab-btn active';
            dashBtn.dataset.bodega = 'dashboard';
            dashBtn.innerHTML = `<i class="fas fa-chart-line"></i> Dashboard`;
            dashBtn.onclick = () => this.mostrarDashboard();
            tabsNav.appendChild(dashBtn);
        }

        // Generar nueva pestaa para cada bodega
        this.bodegas.forEach((bodegaId, index) => {
            // Buscar datos completos de la bodega por nombre normalizado
            const bodegaData = this.bodegasData?.find(b => {
                const nombreNormalizado = (b.nombre || '').toLowerCase()
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .replace(/\s+/g, '-')
                    .replace(/[^a-z0-9-]/g, '');
                return nombreNormalizado === bodegaId;
            });
            
            // Usar nombre de bodega o capitalizar el ID
            const nombreDisplay = bodegaData?.nombre || this.normalizarNombreCiudad(bodegaId);
            const prefijo = bodegaData?.prefijo_guia || '';
            
            const button = document.createElement('button');
            button.className = 'tab-btn';
            button.dataset.bodega = bodegaId;
            button.dataset.prefijo = prefijo;
            
            button.innerHTML = `<i class="fas fa-warehouse"></i> ${nombreDisplay} <span style="font-size: 0.7em; opacity: 0.7;">(${prefijo})</span>`;
            tabsNav.appendChild(button);
        });


        // Reconfigurar eventos despus de regenerar
        this.configurarEventosPestanas();
        
        // Reaplicar autorizaciones de pestaas despus de regenerar
        setTimeout(() => {
this.ocultarPestaasOtrasCiudades();
        }, 100);
    }

    // Funcin helper para normalizar nombres de ciudad para mostrar
    normalizarNombreCiudad(ciudadNormalizada) {
        // Convertir de formato normalizado a formato de display
        const nombreMap = {
            'cali': 'Cali',
            'barranquilla': 'Barranquilla', 
            'bogota': 'Bogota',
            'pereira': 'Pereira',
            'bucaramanga': 'Bucaramanga',
            'ibague': 'Ibagu',
            'neiva': 'Neiva',
            'cartagena': 'Cartagena',
            'santa-marta': 'Santa Marta',
            'cucuta': 'Ccuta',
            'valledupar': 'Valledupar',
            'manizales': 'Manizales',
            'medellin': 'Medellin',
            'pasto': 'Pasto',
            'popayan': 'Popayn',
            'tunja': 'Tunja',
            'sincelejo': 'Sincelejo'
        };
        
        return nombreMap[ciudadNormalizada] || ciudadNormalizada.charAt(0).toUpperCase() + ciudadNormalizada.slice(1);
    }

    // Normalizar identificadores de bodega/ciudad para comparar y buscar pedidos
    normalizarIdBodega(valor) {
        if (!valor) return '';
        return String(valor)
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/\s+/g, '-')
            .replace(/[^a-z0-9-]/g, '');
    }

    // ===== FUNCIONES DEL DASHBOARD =====
    
    mostrarDashboard() {
        console.log(' mostrarDashboard() EJECUTANDO');
        
        // Marcar estado
        this.bodegaActual = 'dashboard';
        this.dashboardActivo = true;
        
        // Ocultar contenido de bodega y mostrar dashboard
        const dashboardOverview = document.getElementById('dashboardOverview');
        const contenidoBodega = document.getElementById('contenidoBodega');
        
        console.log(' Elementos - dashboardOverview:', !!dashboardOverview, 'contenidoBodega:', !!contenidoBodega);
        
        if (dashboardOverview) {
            dashboardOverview.classList.add('active');
            dashboardOverview.style.display = 'block';
            console.log(' Dashboard VISIBLE');
        } else {
            console.error(' NO se encontr #dashboardOverview');
        }
        
        if (contenidoBodega) {
            contenidoBodega.classList.remove('active');
            contenidoBodega.style.display = 'none';
            console.log(' ContenidoBodega OCULTO');
        }
        
        // Actualizar pestaas activas
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.bodega === 'dashboard');
        });
        
        // Actualizar info de bodega
        const bodegaActualEl = document.getElementById('bodegaActual');
        if (bodegaActualEl) {
            bodegaActualEl.textContent = 'Dashboard';
            console.log(' Texto actualizado a Dashboard');
        }
        
        // Cargar datos del dashboard
        this.cargarDatosDashboard();
    }
    
    mostrarContenidoBodega(bodegaId) {
        console.log(' mostrarContenidoBodega() llamado con:', bodegaId);
        
        // Desactivar dashboard
        this.dashboardActivo = false;
        
        // Ocultar dashboard y mostrar contenido de bodega
        const dashboardOverview = document.getElementById('dashboardOverview');
        const contenidoBodega = document.getElementById('contenidoBodega');
        
        if (dashboardOverview) {
            dashboardOverview.classList.remove('active');
            dashboardOverview.style.display = 'none';
        }
        if (contenidoBodega) {
            contenidoBodega.classList.add('active');
            contenidoBodega.style.display = 'block';
        }
        
        // Actualizar pestaas activas
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.bodega === bodegaId);
        });
    }
    
    async cargarDatosDashboard() {
        try {
            const token = localStorage.getItem('token');
            const headers = { 'Authorization': `Bearer ${token}` };
            
            console.log(' Cargando Dashboard desde servidor...');
            
            // Obtener TODAS las estadsticas desde el servidor (con zona horaria Colombia)
            let dashboardStats = null;
            try {
                const resStats = await fetch('http://localhost:3000/api/pedidos/dashboard/stats', { headers });
                if (resStats.ok) {
                    dashboardStats = await resStats.json();
                    console.log(' Stats del servidor (zona Colombia):', dashboardStats);
                }
            } catch (e) { console.warn('No se pudo cargar stats dashboard:', e); }
            
            // Usar datos del servidor si estn disponibles
            let totalHoy = dashboardStats?.total_hoy || 0;
            let entregadosHoy = dashboardStats?.entregados_hoy || 0;
            let pendientes = dashboardStats?.pendientes || 0;
            let novedades = dashboardStats?.novedades || 0;
            let recaudoMes = dashboardStats?.recaudo_mes || 0;
            let enviosAyer = dashboardStats?.envios_ayer || 0;
            let anulacionesPendientes = dashboardStats?.anulaciones_pendientes || 0;
            let retirosCantidad = dashboardStats?.retiros_pendientes || 0;
            let retirosValor = dashboardStats?.retiros_valor || 0;
            let liquidacionesPendientes = dashboardStats?.liquidaciones_pendientes || 0;
            let tiendasActivas = dashboardStats?.tiendas_activas || 0;
            let saldoTiendas = dashboardStats?.saldo_tiendas || 0;
            let walletAdmin = dashboardStats?.wallet_admin || 0;
            
            let estadisticas = dashboardStats?.estadisticas || {
                gestionada: 0, reparto: 0, entregada: 0, novedad: 0,
                aplazada: 0, devuelta: 0, devolucion: 0, cancelado: 0, pagado: 0, solucionado: 0, total: 0
            };
            
            // Usar promedios del servidor (calculados con zona horaria Colombia)
            let promedioDia = dashboardStats?.promedio_dia || 0;
            let promedioMes = dashboardStats?.promedio_mes || 0;
            let devolucion = dashboardStats?.devolucion || estadisticas.devolucion || 0;
            let devuelta = dashboardStats?.devuelta || estadisticas.devuelta || 0;
            let cancelados = dashboardStats?.cancelados || estadisticas.cancelado || 0;
            
            // Calcular resumen de bodegas desde los datos locales (para los botones de acceso rpido)
            let bodegasResumen = [];
            for (const bodegaId of this.bodegas) {
                const pedidos = this.pedidosPorBodega[bodegaId] || [];
                let bodegaTotal = pedidos.length;
                let bodegaPendientes = pedidos.filter(p => {
                    const estado = (p.estado || '').toLowerCase().replace(/\s+/g, '-');
                    return estado === 'gestionada' || estado === 'reparto';
                }).length;
                
                bodegasResumen.push({
                    id: bodegaId,
                    nombre: this.normalizarNombreCiudad(bodegaId),
                    total: bodegaTotal,
                    pendientes: bodegaPendientes
                });
            }
            
            // Cargar grfica mensual
            try {
                const resGrafica = await fetch('http://localhost:3000/api/pedidos/dashboard/grafica-mensual', { headers });
                if (resGrafica.ok) {
                    const dataGrafica = await resGrafica.json();
                    this.renderizarGraficaMensual(dataGrafica);
                }
            } catch (e) { console.warn('No se pudo cargar grfica mensual'); }
            
            // Actualizar UI
            const formatMoney = (v) => `$${(v || 0).toLocaleString('es-CO')}`;
            
            document.getElementById('dashTotalHoy').textContent = totalHoy;
            document.getElementById('dashEntregadosHoy').textContent = entregadosHoy;
            document.getElementById('dashPendientes').textContent = pendientes;
            document.getElementById('dashNovedades').textContent = novedades;
            document.getElementById('dashDevolucion').textContent = devolucion;
            document.getElementById('dashCancelado').textContent = cancelados;
            document.getElementById('dashRecaudoMes').textContent = formatMoney(recaudoMes);
            document.getElementById('dashSaldoTiendas').textContent = formatMoney(saldoTiendas);
            document.getElementById('dashLiquidacionesPendientes').textContent = liquidacionesPendientes;
            document.getElementById('dashTiendasActivas').textContent = tiendasActivas;
            document.getElementById('dashTotalPedidos').textContent = `${estadisticas.total} total`;
            
            // Retiros, Wallet Admin, Envos Ayer, Anulaciones
            const dashRetirosCantidad = document.getElementById('dashRetirosCantidad');
            const dashRetirosValor = document.getElementById('dashRetirosValor');
            const dashWalletAdmin = document.getElementById('dashWalletAdmin');
            const dashEnviosAyer = document.getElementById('dashEnviosAyer');
            const dashAnulacionesPendientes = document.getElementById('dashAnulacionesPendientes');
            
            if (dashRetirosCantidad) dashRetirosCantidad.textContent = retirosCantidad;
            if (dashRetirosValor) dashRetirosValor.textContent = formatMoney(retirosValor);
            if (dashAnulacionesPendientes) dashAnulacionesPendientes.textContent = anulacionesPendientes;
            if (dashWalletAdmin) dashWalletAdmin.textContent = formatMoney(walletAdmin);
            if (dashEnviosAyer) dashEnviosAyer.textContent = enviosAyer;
            
            // Actualizar badge en header para anulaciones
            const headerBadge = document.getElementById('anulacionesPendientesBadge');
            if (headerBadge) {
                headerBadge.textContent = anulacionesPendientes;
                headerBadge.style.display = anulacionesPendientes > 0 ? 'inline-block' : 'none';
            }
            
            // Promedios
            const dashPromedioDia = document.getElementById('dashPromedioDia');
            const dashPromedioMes = document.getElementById('dashPromedioMes');
            if (dashPromedioDia) dashPromedioDia.textContent = promedioDia;
            if (dashPromedioMes) dashPromedioMes.textContent = promedioMes;

            const setDashPct = (id, value, totalBase) => {
                const el = document.getElementById(id);
                if (!el) return;
                const pct = totalBase > 0 ? Math.round((value / totalBase) * 100) : 0;
                el.textContent = `${pct}%`;
            };
            setDashPct('dashTotalHoyPct', totalHoy, totalHoy);
            setDashPct('dashEntregadosHoyPct', entregadosHoy, totalHoy);
            setDashPct('dashPendientesPct', pendientes, totalHoy);
            setDashPct('dashNovedadesPct', novedades, totalHoy);
            setDashPct('dashDevolucionPct', devolucion, totalHoy);
            setDashPct('dashCanceladoPct', cancelados, totalHoy);
            
            // Estadsticas por estado
            document.getElementById('dashEstGestionada').textContent = estadisticas.gestionada;
            document.getElementById('dashEstReparto').textContent = estadisticas.reparto;
            document.getElementById('dashEstEntregada').textContent = estadisticas.entregada;
            document.getElementById('dashEstNovedad').textContent = estadisticas.novedad;
            document.getElementById('dashEstAplazada').textContent = estadisticas.aplazada;
            document.getElementById('dashEstDevuelta').textContent = devuelta;
            document.getElementById('dashEstDevolucion').textContent = devolucion;
            document.getElementById('dashEstCancelado').textContent = cancelados;
            document.getElementById('dashEstPagado').textContent = estadisticas.pagado;
            
            // Bodegas resumen
            document.getElementById('dashTotalBodegas').textContent = `${bodegasResumen.length} bodegas`;
            const bodegasList = document.getElementById('dashBodegasList');
            bodegasList.innerHTML = bodegasResumen.map(b => `
                <li class="mini-stat-item">
                    <span class="mini-stat-label"><i class="fas fa-warehouse" style="color:#3b82f6"></i> ${b.nombre}</span>
                    <span class="mini-stat-value">${b.total} <span style="font-size:0.8em;color:#22c55e">(${b.pendientes} pend.)</span></span>
                </li>
            `).join('');
            
            // Botones de acceso rpido
            const bodegasAcceso = document.getElementById('dashBodegasAcceso');
            bodegasAcceso.innerHTML = bodegasResumen.map(b => `
                <button class="btn btn-success" onclick="window.pedidosManager.cambiarBodega('${b.id}')" style="padding: 12px 20px;">
                    <i class="fas fa-warehouse"></i> ${b.nombre} (${b.total})
                </button>
            `).join('');
            
        } catch (error) {
            console.error(' Error cargando datos del dashboard:', error);
        }
    }
    
    // Renderizar grfica mensual de estados
    renderizarGraficaMensual(data) {
        const canvas = document.getElementById('graficaEstadosMes');
        if (!canvas) return;
        
        // Destruir grfica anterior si existe
        if (this.graficaMensual) {
            this.graficaMensual.destroy();
        }
        
        // Colores por estado
        const colores = {
            'Gestionada': '#f39c12',
            'Reparto': '#e91e63',
            'Entregada': '#27ae60',
            'Novedad': '#fd7e14',
            'Aplazada': '#6c5ce7',
            'Devuelta': '#e74c3c',
            'Devolucion': '#e17055',
            'Cancelado': '#636e72',
            'Pagado': '#2ecc71',
            'Solucionado': '#1abc9c'
        };
        
        // Formatear etiquetas de meses
        const mesesLabels = data.labels.map(mes => {
            const [year, month] = mes.split('-');
            const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
            return `${meses[parseInt(month) - 1]} ${year}`;
        });
        
        // Preparar datasets con colores
        const datasets = data.datasets.map(ds => ({
            label: ds.label,
            data: ds.data,
            backgroundColor: colores[ds.label] || '#95a5a6',
            borderColor: colores[ds.label] || '#95a5a6',
            borderWidth: 1
        }));
        
        // Crear grfica
        this.graficaMensual = new Chart(canvas, {
            type: 'bar',
            data: {
                labels: mesesLabels,
                datasets: datasets
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: {
                            boxWidth: 12,
                            padding: 15,
                            font: { size: 11 }
                        }
                    },
                    tooltip: {
                        mode: 'index',
                        intersect: false
                    }
                },
                scales: {
                    x: {
                        stacked: true,
                        grid: { display: false }
                    },
                    y: {
                        stacked: true,
                        beginAtZero: true,
                        ticks: { stepSize: 10 }
                    }
                }
            }
        });
    }
    
    // Configurar actualizacin automtica cuando otros usuarios modifiquen los datos
    configurarActualizacionAutomatica() {
        // TEMPORALMENTE DESHABILITADO para solucionar ciclo infinito
        // Actualizacin automtica temporalmente deshabilitada
        return;
        
        let ultimaActualizacion = Date.now();
        
        // Escuchar cambios en localStorage desde otras pestaas/ventanas
        window.addEventListener('storage', (e) => {
            if (e.key === 'pedidosPorBodega' || e.key === 'ciudades') {
                const ahora = Date.now();
                // Evitar mltiples actualizaciones en menos de 1 segundo
                if (ahora - ultimaActualizacion > 1000) {
                    console.log(' Detectados cambios externos, actualizando...');
                    this.cargarPedidos();
                    this.cargarCiudades();
                    this.actualizarOpcionesCiudades();
                    this.actualizarEstadisticas();
                    this.renderizarTabla();
                    this.mostrarNotificacion('Datos actualizados por otro usuario', 'info');
                    ultimaActualizacion = ahora;
                }
            }
        });
        
        // Verificar cambios cada 30 segundos como backup (aumentado el intervalo)
        setInterval(() => {
            this.verificarYActualizarDatos();
        }, 30000);
    }
    
    // Verificar si hay cambios y actualizar si es necesario
    verificarYActualizarDatos() {
        const pedidosActuales = localStorage.getItem('pedidosPorBodega');
        const ciudadesActuales = localStorage.getItem('ciudades');
        
        // Comparar con los datos cargados actualmente (usando hash para evitar problemas)
        const hashPedidosActual = this.generarHashSimple(JSON.stringify(this.pedidosPorBodega));
        const hashCiudadesActual = this.generarHashSimple(JSON.stringify(this.ciudades));
        const hashPedidosStorage = this.generarHashSimple(pedidosActuales || '{}');
        const hashCiudadesStorage = this.generarHashSimple(ciudadesActuales || '[]');
        
        if (hashPedidosActual !== hashPedidosStorage || hashCiudadesActual !== hashCiudadesStorage) {
            console.log(' Datos desactualizados, recargando...');
            this.cargarPedidos();
            this.cargarCiudades();
            this.actualizarOpcionesCiudades();
            this.actualizarEstadisticas();
            this.renderizarTabla();
        }
    }
    
    // Generar hash simple para comparaciones
    generarHashSimple(str) {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            const char = str.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash; // Convertir a 32bit integer
        }
        return hash;
    }

    async actualizarDatosAdmin() {
        try {
            if (this.cargandoPedidos) {
                this.mostrarNotificacion('Actualizacin en progreso...', 'info');
                return;
            }
            const btnActualizar = document.getElementById('btnActualizarDatosAdmin');
            if (btnActualizar) {
                btnActualizar.disabled = true;
                btnActualizar.style.opacity = '0.7';
            }
            this.mostrarNotificacion('Actualizando datos...', 'info');
            await this.cargarPedidos();
            await this.cargarCiudades();
            this.actualizarOpcionesCiudades();
            this.actualizarEstadisticas();
            this.renderizarTabla();
            // Actualizar badge de anulaciones pendientes
            await this.cargarAnulacionesPendientes();
            this.mostrarNotificacion('Datos actualizados', 'success');
        } catch (error) {
            console.error(' Error actualizando datos:', error);
            this.mostrarNotificacion('Error actualizando datos', 'error');
        } finally {
            const btnActualizar = document.getElementById('btnActualizarDatosAdmin');
            if (btnActualizar) {
                btnActualizar.disabled = false;
                btnActualizar.style.opacity = '';
            }
        }
    }

    async abrirLiquidacionModal() {
        const modal = document.getElementById('liquidacionModal');
        if (!modal) return;
        
        // Evitar doble apertura
        if (modal.style.display === 'block') {
            console.log(' Modal de liquidacin ya est abierto');
            return;
        }
        
        modal.style.display = 'block';
        await this.cargarLiquidacionPendiente();
    }

    cerrarLiquidacionModal() {
        const modal = document.getElementById('liquidacionModal');
        if (modal) modal.style.display = 'none';
    }

    async cargarLiquidacionPendiente() {
        try {
            const bodegaQuery = this.bodegaActual ? this.bodegaActual.replace(/-/g, ' ') : '';
            const url = bodegaQuery
                ? `http://localhost:3000/api/liquidaciones/pendientes?bodega=${encodeURIComponent(bodegaQuery)}`
                : 'http://localhost:3000/api/liquidaciones/pendientes';

            const response = await fetch(url, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });

            if (!response.ok) {
                throw new Error('No se pudo cargar la liquidacin');
            }

            const data = await response.json();
            const { pedidos } = data;

            this.liquidacionPedidos = pedidos || [];
            this.liquidacionPendienteIds = this.liquidacionPedidos.map(p => p.id);
            this.liquidacionSeleccionados = new Set(this.liquidacionPendienteIds);

            this.actualizarResumenLiquidacion();

            const tbody = document.getElementById('liquidacionTabla');
            if (!tbody) return;

            if (!pedidos || pedidos.length === 0) {
                tbody.innerHTML = '<tr><td colspan="13" style="padding: 15px; text-align: center;">No hay pedidos para liquidar</td></tr>';
                const cardsCont = document.getElementById('cardsLiquidacionMobile');
                if (cardsCont) cardsCont.innerHTML = '<div class="cards-modal-empty"><i class="fas fa-inbox"></i><p>No hay pedidos para liquidar</p></div>';
                return;
            }

            const formatMoney = (v) => `$${(parseFloat(v) || 0).toLocaleString('es-CO')}`;

            tbody.innerHTML = pedidos.map(p => {
                const recaudo = parseFloat(p.recaudo) || 0;
                const valorTienda = parseFloat(p.valor_tienda_config) || 0;
                const costoBodega = parseFloat(p.costo_bodega) || 0;
                const dropshippingTotal = parseFloat(p.dropshipping_total) || 0;
                const pagarBodega = recaudo - costoBodega;
                const gananciaTienda = recaudo - valorTienda - dropshippingTotal;
                const gananciaPlataforma = valorTienda - costoBodega;
                return `
                <tr>
                    <td><input type="checkbox" class="liq-select" data-id="${p.id}" ${this.liquidacionSeleccionados.has(p.id) ? 'checked' : ''}></td>
                    <td><strong>${p.guia || p.id}</strong></td>
                    <td class="hide-mobile-sm">${p.cliente || ''}</td>
                    <td class="hide-mobile">${p.mensajero_nombre ? `<span style="color: #8b5cf6;"><i class="fas fa-motorcycle"></i> ${p.mensajero_nombre}</span>` : '<span style="color: #94a3b8;">-</span>'}</td>
                    <td>${p.celular || ''}</td>
                    <td class="col-producto" title="${p.producto || ''}">${p.producto || ''}</td>
                    <td class="text-right">${formatMoney(recaudo)}</td>
                    <td class="text-right hide-mobile">${formatMoney(valorTienda)}</td>
                    <td class="text-right hide-mobile">${formatMoney(costoBodega)}</td>
                    <td class="text-right hide-mobile">${formatMoney(dropshippingTotal)}</td>
                    <td class="text-right hide-mobile">${formatMoney(gananciaTienda)}</td>
                    <td class="text-right hide-mobile">${formatMoney(pagarBodega)}</td>
                    <td class="text-right hide-mobile">${formatMoney(gananciaPlataforma)}</td>
                </tr>
            `;
            }).join('');

            // Renderizar cards para móvil
            const cardsCont = document.getElementById('cardsLiquidacionMobile');
            if (cardsCont) {
                cardsCont.innerHTML = pedidos.map(p => {
                    const recaudo = parseFloat(p.recaudo) || 0;
                    const valorTienda = parseFloat(p.valor_tienda_config) || 0;
                    const costoBodega = parseFloat(p.costo_bodega) || 0;
                    const dropshippingTotal = parseFloat(p.dropshipping_total) || 0;
                    const pagarBodega = recaudo - costoBodega;
                    const gananciaTienda = recaudo - valorTienda - dropshippingTotal;
                    return `
                    <div class="card-modal-item card-green">
                        <div class="card-modal-checkbox">
                            <input type="checkbox" class="liq-select-card" data-id="${p.id}" ${this.liquidacionSeleccionados.has(p.id) ? 'checked' : ''}>
                            <span class="card-modal-title">${p.guia || p.id}</span>
                        </div>
                        <div class="card-modal-body">
                            <div class="card-modal-row"><span class="label">Cliente:</span><span class="value">${p.cliente || '-'}</span></div>
                            <div class="card-modal-row"><span class="label">Celular:</span><span class="value">${p.celular || '-'}</span></div>
                            <div class="card-modal-row"><span class="label">Producto:</span><span class="value">${p.producto || '-'}</span></div>
                            <div class="card-modal-row"><span class="label">Recaudo:</span><span class="value money">${formatMoney(recaudo)}</span></div>
                            <div class="card-modal-row"><span class="label">Gan. Tienda:</span><span class="value money">${formatMoney(gananciaTienda)}</span></div>
                            <div class="card-modal-row"><span class="label">Pagar Bodega:</span><span class="value money">${formatMoney(pagarBodega)}</span></div>
                        </div>
                    </div>
                `;
                }).join('');

                // Listeners para cards
                cardsCont.querySelectorAll('.liq-select-card').forEach(cb => {
                    cb.addEventListener('change', (e) => {
                        const id = e.target.dataset.id;
                        if (e.target.checked) {
                            this.liquidacionSeleccionados.add(id);
                        } else {
                            this.liquidacionSeleccionados.delete(id);
                        }
                        // Sincronizar con checkbox de tabla
                        const tableCheck = tbody.querySelector(`.liq-select[data-id="${id}"]`);
                        if (tableCheck) tableCheck.checked = e.target.checked;
                        this.actualizarResumenLiquidacion();
                    });
                });
            }

            // Listener de seleccin
            tbody.querySelectorAll('.liq-select').forEach(cb => {
                cb.addEventListener('change', (e) => {
                    const id = e.target.dataset.id;
                    if (e.target.checked) {
                        this.liquidacionSeleccionados.add(id);
                    } else {
                        this.liquidacionSeleccionados.delete(id);
                    }
                    // Sincronizar con card
                    const cardCheck = document.querySelector(`.liq-select-card[data-id="${id}"]`);
                    if (cardCheck) cardCheck.checked = e.target.checked;
                    this.actualizarResumenLiquidacion();
                });
            });
        } catch (error) {
            console.error(' Error cargando liquidacin:', error);
            const tbody = document.getElementById('liquidacionTabla');
            if (tbody) {
                tbody.innerHTML = '<tr><td colspan="13" style="padding: 10px; text-align: center;">Error cargando datos</td></tr>';
            }
        }
    }

    actualizarResumenLiquidacion() {
        const seleccionados = this.liquidacionPedidos.filter(p => this.liquidacionSeleccionados.has(p.id));
        const resumen = seleccionados.reduce((acc, p) => {
            const recaudo = parseFloat(p.recaudo) || 0;
            const valorTienda = parseFloat(p.valor_tienda_config) || 0;
            const costoBodega = parseFloat(p.costo_bodega) || 0;
            const dropshippingTotal = parseFloat(p.dropshipping_total) || 0;
            acc.guias += 1;
            acc.recaudo += recaudo;
            acc.valor_bodega += recaudo - costoBodega;
            acc.valor_tienda += recaudo - valorTienda - dropshippingTotal;
            acc.ganancia += valorTienda - costoBodega;
            acc.dropshipping += dropshippingTotal;
            return acc;
        }, { guias: 0, recaudo: 0, valor_tienda: 0, valor_bodega: 0, ganancia: 0, dropshipping: 0 });

        const formatMoney = (v) => `$${(parseFloat(v) || 0).toLocaleString('es-CO')}`;
        const elGuias = document.getElementById('liqTotalGuias');
        if (elGuias) elGuias.textContent = resumen.guias.toString();
        document.getElementById('liqTotalRecaudo').textContent = formatMoney(resumen.recaudo);
        document.getElementById('liqTotalBodega').textContent = formatMoney(resumen.valor_bodega);
        document.getElementById('liqTotalTienda').textContent = formatMoney(resumen.valor_tienda);
        const elDropshipping = document.getElementById('liqTotalDropshipping');
        if (elDropshipping) elDropshipping.textContent = formatMoney(resumen.dropshipping);
        document.getElementById('liqTotalGanancia').textContent = formatMoney(resumen.ganancia);

        // Resumen dropshipping por tienda duea
        const dropshippingMap = new Map();
        seleccionados.forEach(p => {
            const items = Array.isArray(p.dropshipping_items) ? p.dropshipping_items : [];
            items.forEach(i => {
                const total = parseFloat(i.total_dropshipping) || 0;
                if (!i.tienda_duena_id || total <= 0) return;
                const current = dropshippingMap.get(i.tienda_duena_id) || {
                    tienda_duena_id: i.tienda_duena_id,
                    tienda_duena_nombre: i.tienda_duena_nombre || 'Sin nombre',
                    total: 0
                };
                current.total += total;
                dropshippingMap.set(i.tienda_duena_id, current);
            });
        });

        const dropshippingTbody = document.getElementById('liqDropshippingTabla');
        if (dropshippingTbody) {
            const rows = Array.from(dropshippingMap.values());
            if (rows.length === 0) {
                dropshippingTbody.innerHTML = '<tr><td colspan="2" style="padding: 12px; text-align: center;">Sin dropshipping</td></tr>';
            } else {
                dropshippingTbody.innerHTML = rows.map(r => `
                    <tr>
                        <td style="padding: 10px 12px;">${r.tienda_duena_nombre}</td>
                        <td style="padding: 10px 12px; text-align: right;">${formatMoney(r.total)}</td>
                    </tr>
                `).join('');
            }
        }
    }

    async procesarLiquidacion() {
        // Evitar doble ejecucin
        if (this._procesandoLiquidacion) {
            console.log(' Ya se est procesando una liquidacin...');
            return;
        }
        this._procesandoLiquidacion = true;
        
        try {
            const idsSeleccionados = Array.from(this.liquidacionSeleccionados || []);
            if (!idsSeleccionados || idsSeleccionados.length === 0) {
                this.mostrarNotificacion('No hay pedidos para liquidar', 'info');
                return;
            }

            const btn = document.getElementById('btnProcesarLiquidacion');
            if (btn) {
                btn.disabled = true;
                btn.style.opacity = '0.7';
                btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Procesando...';
            }

            const response = await fetch('http://localhost:3000/api/liquidaciones/procesar', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify({
                    pedido_ids: idsSeleccionados,
                    soporte_base64: this.liquidacionSoporte?.base64 || null,
                    soporte_nombre: this.liquidacionSoporte?.nombre || null,
                    soporte_mime: this.liquidacionSoporte?.mime || null
                })
            });

            const data = await response.json();
            if (!response.ok) {
                if ((data.error || '').toLowerCase().includes('ya estn en liquidacin') ||
                    (data.error || '').toLowerCase().includes('ya existe una liquidacin pendiente')) {
                    this.mostrarNotificacion(data.error || 'Ya existe una liquidacin pendiente para esta bodega', 'info');
                    await this.cargarLiquidacionPendiente();
                    await this.cargarPagosPendientes();
                    return;
                }
                throw new Error(data.error || 'Error procesando liquidacin');
            }

            this.mostrarNotificacion('Liquidacin enviada a pagos', 'success');
            await this.actualizarDatosAdmin();
            await this.cargarLiquidacionPendiente();
            this.liquidacionSoporte = null;
            const liqSoporteNombre = document.getElementById('liqSoporteNombre');
            const liqSoporteArchivo = document.getElementById('liqSoporteArchivo');
            if (liqSoporteNombre) liqSoporteNombre.textContent = 'Sin soporte';
            if (liqSoporteArchivo) liqSoporteArchivo.value = '';
        } catch (error) {
            console.error(' Error procesando liquidacin:', error);
            this.mostrarNotificacion(error.message || 'Error procesando liquidacin', 'error');
        } finally {
            this._procesandoLiquidacion = false;
            const btn = document.getElementById('btnProcesarLiquidacion');
            if (btn) {
                btn.disabled = false;
                btn.style.opacity = '';
                btn.innerHTML = '<i class="fas fa-paper-plane"></i> Enviar a Pagos';
            }
        }
    }

    async cargarSoporteLiquidacion(file) {
        if (!file.type.startsWith('image/')) {
            this.mostrarNotificacion('Solo se permiten imgenes', 'error');
            return;
        }
        const base64 = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
            reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
            reader.readAsDataURL(file);
        });

        this.liquidacionSoporte = {
            nombre: file.name,
            mime: file.type,
            base64
        };

        const liqSoporteNombre = document.getElementById('liqSoporteNombre');
        if (liqSoporteNombre) liqSoporteNombre.textContent = file.name;
        this.mostrarNotificacion('Soporte cargado', 'success');
    }

    async verSoporteLiquidacion(liquidacionId) {
        try {
            const response = await fetch(`http://localhost:3000/api/liquidaciones/aprobaciones/${liquidacionId}/soporte`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'No se pudo cargar el soporte');
            if (!data.base64) {
                this.mostrarNotificacion('No hay soporte disponible', 'info');
                return;
            }
            const mime = data.mime || 'image/jpeg';
            const base64 = String(data.base64).trim();
            const dataUrl = `data:${mime};base64,${base64}`;
            const img = document.getElementById('soporteImg');
            const nombre = document.getElementById('soporteNombre');
            const modal = document.getElementById('soporteModal');
            if (img) {
                img.src = dataUrl;
                img.onerror = () => {
                    this.mostrarNotificacion('No se pudo mostrar el soporte', 'error');
                };
            }
            if (nombre) nombre.textContent = data.nombre || 'Soporte';
            if (modal) modal.style.display = 'block';
        } catch (error) {
            console.error(' Error cargando soporte:', error);
            this.mostrarNotificacion(error.message || 'Error cargando soporte', 'error');
        }
    }

    async abrirPagosModal() {
        const modal = document.getElementById('pagosModal');
        if (modal) {
            modal.style.display = 'block';
            await this.cargarPagosPendientes();
        }
    }

    cerrarPagosModal() {
        const modal = document.getElementById('pagosModal');
        if (modal) modal.style.display = 'none';
    }

    async abrirWalletModal() {
        const modal = document.getElementById('walletModal');
        if (modal) {
            modal.style.display = 'block';
            
            // Configurar pestaas del wallet
            this.configurarWalletTabs();
            
            // Mostrar primera pestaa por defecto
            this.cambiarWalletTab('walletAdmin');
            
            // Cargar datos
            await this.cargarWalletAdmin();
            await this.cargarSaldosTiendas();
        }
    }
    
    configurarWalletTabs() {
        const tabs = document.querySelectorAll('.wallet-tab');
        tabs.forEach(tab => {
            tab.onclick = () => {
                const tabId = tab.dataset.tab;
                this.cambiarWalletTab(tabId);
            };
        });
    }
    
    cambiarWalletTab(tabId) {
        // Actualizar tabs activos
        document.querySelectorAll('.wallet-tab').forEach(tab => {
            tab.classList.toggle('active', tab.dataset.tab === tabId);
        });
        
        // Mostrar contenido correspondiente
        document.querySelectorAll('.wallet-tab-content').forEach(content => {
            content.classList.remove('active');
        });
        
        const tabContent = document.getElementById('tab' + tabId.charAt(0).toUpperCase() + tabId.slice(1));
        if (tabContent) {
            tabContent.classList.add('active');
        }
    }

    cerrarWalletModal() {
        const modal = document.getElementById('walletModal');
        if (modal) modal.style.display = 'none';
    }

    // ===== SISTEMA DE RETIROS ADMIN =====
    
    async abrirRetirosModal() {
        const modal = document.getElementById('retirosAdminModal');
        if (modal) {
            modal.style.display = 'block';
            await this.cargarEstadisticasRetiros();
            await this.cargarRetirosAdmin();
            await this.cargarHistorialRetiros();
        }
    }
    
    async cargarEstadisticasRetiros() {
        try {
            const response = await fetch('http://localhost:3000/api/retiros/estadisticas', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            
            if (response.ok) {
                const stats = await response.json();
                document.getElementById('statRetirosPendientes').textContent = stats.pendientes || 0;
                document.getElementById('statRetirosAprobados').textContent = stats.aprobados || 0;
                document.getElementById('statRetirosRechazados').textContent = stats.rechazados || 0;
                document.getElementById('statMontoPendiente').textContent = `$${(parseFloat(stats.monto_pendiente) || 0).toLocaleString('es-CO')}`;
            }
        } catch (error) {
            console.error('Error cargando estadsticas de retiros:', error);
        }
    }
    
    // Cambiar pestaa de retiros
    cambiarTabRetiros(tab) {
        // Actualizar botones de tabs
        document.querySelectorAll('.retiro-tab').forEach(btn => {
            if (btn.dataset.tab === tab) {
                btn.style.borderBottomColor = '#3b82f6';
                btn.style.color = '#3b82f6';
                btn.style.fontWeight = '600';
            } else {
                btn.style.borderBottomColor = 'transparent';
                btn.style.color = '#6b7280';
                btn.style.fontWeight = '500';
            }
        });
        
        // Mostrar/ocultar contenido
        document.getElementById('tabRetirosPendientes').style.display = tab === 'pendientes' ? 'block' : 'none';
        document.getElementById('tabRetirosHistorial').style.display = tab === 'historial' ? 'block' : 'none';
    }
    
    async cargarRetirosAdmin() {
        try {
            const response = await fetch('http://localhost:3000/api/retiros/pendientes', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            
            if (response.ok) {
                this.retirosAdmin = await response.json();
                this.renderizarRetirosAdmin();
            }
        } catch (error) {
            console.error('Error cargando retiros:', error);
        }
    }
    
    exportarRetirosPendientesExcel() {
        if (!this.retirosAdmin || this.retirosAdmin.length === 0) {
            this.mostrarNotificacion('No hay retiros pendientes para exportar', 'warning');
            return;
        }
        
        // Preparar datos para Excel
        const datos = this.retirosAdmin.map(retiro => ({
            'ID': retiro.id,
            'Tienda': retiro.tienda_nombre || 'Sin nombre',
            'NIT': retiro.tienda_nit || '',
            'Valor Solicitado': parseFloat(retiro.valor) || 0,
            'Comisiones': parseFloat(retiro.total_comisiones) || 0,
            'Valor Neto': parseFloat(retiro.valor_neto) || parseFloat(retiro.valor) || 0,
            'Banco': retiro.banco || '',
            'Tipo Cuenta': retiro.tipo_cuenta || '',
            'Nmero Cuenta': retiro.numero_cuenta || '',
            'Titular Cuenta': retiro.titular_cuenta || '',
            'Cdula Titular': retiro.cedula_titular || '',
            'Fecha Solicitud': new Date(retiro.fecha_solicitud).toLocaleDateString('es-CO', {
                year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
            }),
            'Estado': (retiro.estado || '').toUpperCase(),
            'Observaciones': retiro.observaciones || ''
        }));
        
        // Crear hoja de Excel usando SheetJS (XLSX)
        const ws = XLSX.utils.json_to_sheet(datos);
        
        // Ajustar anchos de columna
        const anchos = [
            { wch: 6 },   // ID
            { wch: 25 },  // Tienda
            { wch: 15 },  // NIT
            { wch: 18 },  // Valor Solicitado
            { wch: 15 },  // Comisiones
            { wch: 18 },  // Valor Neto
            { wch: 15 },  // Banco
            { wch: 12 },  // Tipo Cuenta
            { wch: 20 },  // Nmero Cuenta
            { wch: 25 },  // Titular Cuenta
            { wch: 15 },  // Cdula Titular
            { wch: 20 },  // Fecha Solicitud
            { wch: 12 },  // Estado
            { wch: 30 }   // Observaciones
        ];
        ws['!cols'] = anchos;
        
        // Crear libro
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Retiros Pendientes');
        
        // Descargar archivo
        const fecha = new Date().toISOString().split('T')[0];
        XLSX.writeFile(wb, `Retiros_Pendientes_${fecha}.xlsx`);
        
        this.mostrarNotificacion(`Se exportaron ${datos.length} retiros pendientes`, 'success');
    }
    
    async cargarHistorialRetiros() {
        try {
            const response = await fetch('http://localhost:3000/api/retiros', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            
            if (response.ok) {
                this.historialRetirosAdmin = await response.json();
                // Filtrar solo aprobados y rechazados
                this.historialRetirosAdmin = this.historialRetirosAdmin.filter(r => r.estado !== 'pendiente');
                this.renderizarHistorialRetiros();
            }
        } catch (error) {
            console.error('Error cargando historial de retiros:', error);
        }
    }
    
    filtrarHistorialRetiros() {
        this.renderizarHistorialRetiros();
    }
    
    renderizarRetirosAdmin() {
        const container = document.getElementById('listaRetirosAdmin');
        if (!container) return;
        
        if (!this.retirosAdmin || this.retirosAdmin.length === 0) {
            container.innerHTML = `
                <p style="text-align: center; color: #9ca3af; padding: 40px;">
                    <i class="fas fa-inbox" style="font-size: 3rem; display: block; margin-bottom: 15px;"></i>
                    No hay retiros para mostrar
                </p>
            `;
            return;
        }
        
        const formatMoney = (v) => `$${(parseFloat(v) || 0).toLocaleString('es-CO')}`;
        const formatDate = (v) => {
            if (!v) return '';
            const d = new Date(v);
            return d.toLocaleDateString('es-CO', {year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});
        };
        
        container.innerHTML = this.retirosAdmin.map(retiro => {
            const estadoBadge = {
                'pendiente': '<span style="background:#fef3c7;color:#d97706;padding:4px 12px;border-radius:20px;font-size:0.8rem;font-weight:600;">PENDIENTE</span>',
                'aprobado': '<span style="background:#dcfce7;color:#16a34a;padding:4px 12px;border-radius:20px;font-size:0.8rem;font-weight:600;">APROBADO</span>',
                'rechazado': '<span style="background:#fee2e2;color:#dc2626;padding:4px 12px;border-radius:20px;font-size:0.8rem;font-weight:600;">RECHAZADO</span>'
            };
            
            const totalComisiones = parseFloat(retiro.total_comisiones) || 0;
            const valorNeto = parseFloat(retiro.valor_neto) || parseFloat(retiro.valor);
            
            return `
                <div style="background: white; border: 1px solid #e5e7eb; border-radius: 12px; padding: 20px; margin-bottom: 15px; box-shadow: 0 2px 8px rgba(0,0,0,0.05);">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 15px;">
                        <div>
                            <h4 style="margin: 0 0 5px 0; color: #1f2937; font-size: 1.1rem;">
                                <i class="fas fa-store"></i> ${retiro.tienda_nombre || 'Sin nombre'}
                            </h4>
                            <p style="margin: 0; color: #6b7280; font-size: 0.85rem;">
                                Solicitud: ${formatDate(retiro.fecha_solicitud)}
                            </p>
                        </div>
                        <div style="text-align: right;">
                            <div style="font-size: 1.5rem; font-weight: 700; color: #1f2937;">${formatMoney(retiro.valor)}</div>
                            ${totalComisiones > 0 ? `
                                <div style="font-size: 0.8rem; color: #dc2626;">Comisiones: -${formatMoney(totalComisiones)}</div>
                                <div style="font-size: 0.9rem; color: #16a34a; font-weight: 600;">Neto: ${formatMoney(valorNeto)}</div>
                            ` : ''}
                            <div style="margin-top: 5px;">${estadoBadge[retiro.estado] || ''}</div>
                        </div>
                    </div>
                    
                    <div style="background: #f9fafb; border-radius: 8px; padding: 12px; margin-bottom: 15px;">
                        <h5 style="margin: 0 0 8px 0; color: #374151; font-size: 0.9rem;"><i class="fas fa-university"></i> Datos de Cuenta</h5>
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 0.85rem; color: #6b7280;">
                            <div><strong>Banco:</strong> ${retiro.banco}</div>
                            <div><strong>Tipo:</strong> ${retiro.tipo_cuenta}</div>
                            <div><strong>N Cuenta:</strong> ${retiro.numero_cuenta}</div>
                            <div><strong>Titular:</strong> ${retiro.titular}</div>
                            <div><strong>CC Titular:</strong> ${retiro.cedula_titular}</div>
                            <div><strong>Saldo Tienda:</strong> ${formatMoney(retiro.tienda_saldo)}</div>
                        </div>
                        ${totalComisiones > 0 ? `
                            <div style="margin-top: 10px; padding-top: 10px; border-top: 1px dashed #e5e7eb;">
                                <h6 style="margin: 0 0 5px 0; color: #374151; font-size: 0.85rem;"><i class="fas fa-receipt"></i> Desglose Comisiones</h6>
                                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 5px; font-size: 0.8rem; color: #6b7280;">
                                    ${parseFloat(retiro.comision_bajo_monto) > 0 ? `<div>Monto bajo: <span style="color:#dc2626;">-${formatMoney(retiro.comision_bajo_monto)}</span></div>` : ''}
                                    ${parseFloat(retiro.comision_4x1000) > 0 ? `<div>4x1000: <span style="color:#dc2626;">-${formatMoney(retiro.comision_4x1000)}</span></div>` : ''}
                                    ${parseFloat(retiro.comision_retiro_extra) > 0 ? `<div>2do retiro da: <span style="color:#dc2626;">-${formatMoney(retiro.comision_retiro_extra)}</span></div>` : ''}
                                </div>
                            </div>
                        ` : ''}
                    </div>
                    
                    ${retiro.estado === 'pendiente' ? `
                        <div style="display: flex; gap: 10px; justify-content: flex-end;">
                            <button class="btn btn-danger btn-sm" onclick="window.pedidosManager.rechazarRetiro(${retiro.id})" style="padding: 8px 16px;">
                                <i class="fas fa-times"></i> Rechazar
                            </button>
                            <button class="btn btn-success" onclick="window.pedidosManager.aprobarRetiro(${retiro.id})" style="padding: 8px 20px;">
                                <i class="fas fa-check"></i> Aprobar Retiro
                            </button>
                        </div>
                    ` : `
                        ${retiro.observaciones ? `<p style="margin: 0; color: #6b7280; font-size: 0.85rem;"><strong>Observaciones:</strong> ${retiro.observaciones}</p>` : ''}
                    `}
                </div>
            `;
        }).join('');
    }
    
    renderizarHistorialRetiros() {
        const container = document.getElementById('historialRetirosAdmin');
        if (!container) return;
        
        let historial = this.historialRetirosAdmin || [];
        
        // Aplicar filtros
        const filtroEstado = document.getElementById('filtroHistorialRetiro')?.value || '';
        const buscarTienda = document.getElementById('buscarTiendaRetiro')?.value?.toLowerCase() || '';
        
        if (filtroEstado) {
            historial = historial.filter(r => r.estado === filtroEstado);
        }
        if (buscarTienda) {
            historial = historial.filter(r => (r.tienda_nombre || '').toLowerCase().includes(buscarTienda));
        }
        
        if (historial.length === 0) {
            container.innerHTML = `
                <p style="text-align: center; color: #9ca3af; padding: 40px;">
                    <i class="fas fa-history" style="font-size: 3rem; display: block; margin-bottom: 15px;"></i>
                    No hay retiros en el historial
                </p>
            `;
            return;
        }
        
        const formatMoney = (v) => `$${(parseFloat(v) || 0).toLocaleString('es-CO')}`;
        const formatDate = (v) => {
            if (!v) return '-';
            const d = new Date(v);
            return d.toLocaleDateString('es-CO', {year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});
        };
        
        container.innerHTML = historial.map(retiro => {
            const esAprobado = retiro.estado === 'aprobado';
            const borderColor = esAprobado ? '#22c55e' : '#ef4444';
            const bgColor = esAprobado ? '#f0fdf4' : '#fef2f2';
            const iconColor = esAprobado ? '#16a34a' : '#dc2626';
            const estadoTexto = esAprobado ? 'APROBADO' : 'RECHAZADO';
            const estadoIcon = esAprobado ? 'fa-check-circle' : 'fa-times-circle';
            
            const totalComisiones = parseFloat(retiro.total_comisiones) || 0;
            const valorNeto = parseFloat(retiro.valor_neto) || parseFloat(retiro.valor);
            const tieneSoportes = retiro.soportes_count && parseInt(retiro.soportes_count) > 0;
            
            return `
                <div style="background: ${bgColor}; border-left: 4px solid ${borderColor}; border-radius: 10px; padding: 15px; margin-bottom: 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px;">
                        <div>
                            <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 5px;">
                                <i class="fas ${estadoIcon}" style="color: ${iconColor}; font-size: 1.2rem;"></i>
                                <span style="background: ${borderColor}; color: white; padding: 3px 10px; border-radius: 15px; font-size: 0.75rem; font-weight: 600;">
                                    ${estadoTexto}
                                </span>
                            </div>
                            <h4 style="margin: 0; color: #1f2937; font-size: 1rem;">
                                <i class="fas fa-store" style="color: #6b7280;"></i> ${retiro.tienda_nombre || 'Sin nombre'}
                            </h4>
                        </div>
                        <div style="text-align: right;">
                            <div style="font-size: 1.3rem; font-weight: 700; color: #1f2937;">${formatMoney(retiro.valor)}</div>
                            ${totalComisiones > 0 ? `
                                <div style="font-size: 0.75rem; color: #dc2626;">-${formatMoney(totalComisiones)} comisiones</div>
                                <div style="font-size: 0.85rem; color: #16a34a; font-weight: 600;">Neto: ${formatMoney(valorNeto)}</div>
                            ` : ''}
                        </div>
                    </div>
                    
                    <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; font-size: 0.8rem; color: #6b7280; margin-bottom: 10px;">
                        <div><i class="fas fa-calendar"></i> Solicitud: ${formatDate(retiro.fecha_solicitud)}</div>
                        <div><i class="fas fa-clock"></i> Respuesta: ${formatDate(retiro.fecha_respuesta)}</div>
                        <div><i class="fas fa-university"></i> ${retiro.banco} - ${retiro.tipo_cuenta}</div>
                        <div><i class="fas fa-credit-card"></i> ${retiro.numero_cuenta}</div>
                        <div><i class="fas fa-user"></i> ${retiro.titular}</div>
                        <div><i class="fas fa-id-card"></i> CC: ${retiro.cedula_titular}</div>
                    </div>
                    
                    ${retiro.observaciones ? `
                        <div style="background: white; padding: 8px 12px; border-radius: 6px; margin-bottom: 10px;">
                            <small style="color: #374151;"><i class="fas fa-comment"></i> <strong>Obs:</strong> ${retiro.observaciones}</small>
                        </div>
                    ` : ''}
                    
                    ${esAprobado && tieneSoportes ? `
                        <button onclick="window.pedidosManager.verSoportesRetiroAdmin(${retiro.id})" style="background: linear-gradient(135deg, #3b82f6, #2563eb); color: white; border: none; padding: 8px 16px; border-radius: 8px; cursor: pointer; font-size: 0.85rem; display: inline-flex; align-items: center; gap: 8px;">
                            <i class="fas fa-file-image"></i> Ver Comprobantes (${retiro.soportes_count})
                        </button>
                    ` : ''}
                </div>
            `;
        }).join('');
    }
    
    async verSoportesRetiroAdmin(retiroId) {
        try {
            const response = await fetch(`http://localhost:3000/api/retiros/${retiroId}/soportes`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (response.ok) {
                const soportes = await response.json();
                this.mostrarModalSoportesAdmin(soportes);
            } else {
                this.mostrarNotificacion('Error al cargar comprobantes', 'error');
            }
        } catch (error) {
            console.error('Error:', error);
            this.mostrarNotificacion('Error de conexin', 'error');
        }
    }
    
    mostrarModalSoportesAdmin(soportes) {
        // Eliminar modal anterior si existe
        const modalAnterior = document.getElementById('modalVerSoportesAdmin');
        if (modalAnterior) modalAnterior.remove();
        
        // Crear modal nuevo - VISTA COMPLETA DE IMAGEN
        const modal = document.createElement('div');
        modal.id = 'modalVerSoportesAdmin';
        modal.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: rgba(0, 0, 0, 0.92);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 10000;
            padding: 20px;
            flex-direction: column;
        `;
        
        if (soportes.length === 0) {
            modal.innerHTML = `
                <button onclick="document.getElementById('modalVerSoportesAdmin').remove()" style="position: absolute; top: 20px; right: 20px; background: #ef4444; color: white; border: none; width: 50px; height: 50px; border-radius: 50%; cursor: pointer; font-size: 1.5rem; z-index: 10001;"></button>
                <div style="text-align: center; color: white;">
                    <i class="fas fa-inbox" style="font-size: 4rem; margin-bottom: 20px; display: block; opacity: 0.7;"></i>
                    <p style="font-size: 1.3rem;">No hay comprobantes adjuntos</p>
                </div>
            `;
        } else {
            // Mostrar imagen directamente en pantalla completa
            const soporte = soportes[0]; // Mostrar primera imagen
            modal.innerHTML = `
                <button onclick="document.getElementById('modalVerSoportesAdmin').remove()" style="position: absolute; top: 20px; right: 20px; background: #ef4444; color: white; border: none; width: 50px; height: 50px; border-radius: 50%; cursor: pointer; font-size: 1.5rem; z-index: 10001; box-shadow: 0 4px 15px rgba(0,0,0,0.3);"></button>
                
                ${soportes.length > 1 ? `
                    <div style="position: absolute; top: 20px; left: 50%; transform: translateX(-50%); background: rgba(255,255,255,0.15); padding: 10px 25px; border-radius: 30px; color: white; font-weight: 600; backdrop-filter: blur(10px);">
                        <span id="contadorSoporteAdmin">1</span> / ${soportes.length}
                    </div>
                    <button id="btnPrevSoporte" style="position: absolute; left: 20px; top: 50%; transform: translateY(-50%); background: rgba(255,255,255,0.2); color: white; border: none; width: 50px; height: 50px; border-radius: 50%; cursor: pointer; font-size: 1.5rem; backdrop-filter: blur(10px);"><i class="fas fa-chevron-left"></i></button>
                    <button id="btnNextSoporte" style="position: absolute; right: 20px; top: 50%; transform: translateY(-50%); background: rgba(255,255,255,0.2); color: white; border: none; width: 50px; height: 50px; border-radius: 50%; cursor: pointer; font-size: 1.5rem; backdrop-filter: blur(10px);"><i class="fas fa-chevron-right"></i></button>
                ` : ''}
                
                <img id="imagenSoporteAdmin" src="${soporte.url_archivo}" alt="${soporte.nombre_archivo}" style="max-width: 95vw; max-height: 80vh; object-fit: contain; border-radius: 12px; box-shadow: 0 10px 50px rgba(0,0,0,0.5);">
                <p id="nombreSoporteAdmin" style="color: white; margin-top: 20px; font-size: 1.1rem; text-align: center; max-width: 90%; opacity: 0.9;">${soporte.nombre_archivo}</p>
                <small id="fechaSoporteAdmin" style="color: rgba(255,255,255,0.6); margin-top: 5px;">${new Date(soporte.fecha_subida).toLocaleDateString('es-CO')}</small>
            `;
        }
        
        document.body.appendChild(modal);
        
        // Navegacin entre soportes si hay ms de uno
        if (soportes.length > 1) {
            let currentIdx = 0;
            const img = document.getElementById('imagenSoporteAdmin');
            const nombre = document.getElementById('nombreSoporteAdmin');
            const fecha = document.getElementById('fechaSoporteAdmin');
            const contador = document.getElementById('contadorSoporteAdmin');
            
            const mostrarSoporte = (idx) => {
                currentIdx = idx;
                img.src = soportes[idx].url_archivo;
                nombre.textContent = soportes[idx].nombre_archivo;
                fecha.textContent = new Date(soportes[idx].fecha_subida).toLocaleDateString('es-CO');
                contador.textContent = idx + 1;
            };
            
            document.getElementById('btnPrevSoporte').onclick = () => {
                const newIdx = currentIdx > 0 ? currentIdx - 1 : soportes.length - 1;
                mostrarSoporte(newIdx);
            };
            
            document.getElementById('btnNextSoporte').onclick = () => {
                const newIdx = currentIdx < soportes.length - 1 ? currentIdx + 1 : 0;
                mostrarSoporte(newIdx);
            };
        }
        
        // Cerrar al hacer clic fuera
        modal.onclick = (e) => {
            if (e.target === modal) modal.remove();
        };
    }
    
    ampliarImagenAdmin(urlImagen, nombre) {
        console.log(' Ampliando imagen admin:', nombre);
        
        // Eliminar visor anterior si existe
        const visorAnterior = document.getElementById('visorImagenAdminAmpliada');
        if (visorAnterior) visorAnterior.remove();
        
        const visor = document.createElement('div');
        visor.id = 'visorImagenAdminAmpliada';
        visor.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: rgba(0, 0, 0, 0.95);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 10001;
            padding: 20px;
            flex-direction: column;
        `;
        
        const cerrarBtn = document.createElement('button');
        cerrarBtn.style.cssText = 'position: absolute; top: 20px; right: 20px; background: #ef4444; color: white; border: none; width: 45px; height: 45px; border-radius: 50%; cursor: pointer; font-size: 1.5rem; z-index: 10002;';
        cerrarBtn.innerHTML = '';
        cerrarBtn.onclick = () => visor.remove();
        
        const img = document.createElement('img');
        img.src = urlImagen;
        img.alt = nombre;
        img.style.cssText = 'max-width: 95vw; max-height: 85vh; object-fit: contain; border-radius: 8px; box-shadow: 0 10px 40px rgba(0,0,0,0.5);';
        
        const label = document.createElement('p');
        label.textContent = nombre;
        label.style.cssText = 'color: white; margin-top: 15px; font-size: 1rem; opacity: 0.9;';
        
        visor.appendChild(cerrarBtn);
        visor.appendChild(img);
        visor.appendChild(label);
        
        document.body.appendChild(visor);
        
        visor.onclick = (e) => {
            if (e.target === visor) visor.remove();
        };
    }

    async aprobarRetiro(retiroId) {
        // Mostrar modal para aprobar con soportes
        this.retiroIdParaAprobar = retiroId;
        this.soportesParaSubir = [];
        
        const modal = document.getElementById('modalAprobarRetiro');
        if (modal) {
            document.getElementById('soportesPreview').innerHTML = '';
            document.getElementById('observacionesRetiro').value = '';
            modal.style.display = 'flex';
        } else {
            // Si no existe el modal, usar mtodo antiguo
            const observaciones = prompt('Observaciones (opcional):') || '';
            await this.ejecutarAprobacionRetiro(retiroId, observaciones, []);
        }
    }
    
    async ejecutarAprobacionRetiro(retiroId, observaciones, soportes) {
        try {
            const response = await fetch(`http://localhost:3000/api/retiros/${retiroId}/aprobar`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify({ observaciones, soportes })
            });
            
            if (response.ok) {
                this.mostrarNotificacion('Retiro aprobado exitosamente', 'success');
                document.getElementById('modalAprobarRetiro').style.display = 'none';
                await this.cargarEstadisticasRetiros();
                await this.cargarRetirosAdmin();
                await this.cargarHistorialRetiros();
            } else {
                const error = await response.json();
                this.mostrarNotificacion(error.error || 'Error al aprobar retiro', 'error');
            }
        } catch (error) {
            console.error('Error:', error);
            this.mostrarNotificacion('Error de conexin', 'error');
        }
    }
    
    agregarSoporteRetiro(input) {
        const files = input.files;
        if (!files || files.length === 0) return;
        
        Array.from(files).forEach(file => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const soporte = {
                    nombre: file.name,
                    url: e.target.result,
                    tipo: file.type
                };
                this.soportesParaSubir.push(soporte);
                this.renderizarSoportesPreview();
            };
            reader.readAsDataURL(file);
        });
        
        input.value = ''; // Reset input
    }
    
    renderizarSoportesPreview() {
        const container = document.getElementById('soportesPreview');
        if (!container) return;
        
        container.innerHTML = this.soportesParaSubir.map((soporte, idx) => `
            <div class="soporte-preview-item">
                ${soporte.tipo.startsWith('image/') 
                    ? `<img src="${soporte.url}" alt="${soporte.nombre}" style="max-width: 100px; max-height: 80px; border-radius: 8px;">` 
                    : `<i class="fas fa-file-pdf" style="font-size: 2rem; color: #dc2626;"></i>`
                }
                <span style="font-size: 0.75rem; max-width: 100px; overflow: hidden; text-overflow: ellipsis;">${soporte.nombre}</span>
                <button type="button" onclick="window.pedidosManager.eliminarSoportePreview(${idx})" style="background:#dc2626; color:white; border:none; border-radius:50%; width:20px; height:20px; cursor:pointer;"></button>
            </div>
        `).join('');
    }
    
    eliminarSoportePreview(idx) {
        this.soportesParaSubir.splice(idx, 1);
        this.renderizarSoportesPreview();
    }
    
    confirmarAprobacionRetiro() {
        const observaciones = document.getElementById('observacionesRetiro').value || '';
        this.ejecutarAprobacionRetiro(this.retiroIdParaAprobar, observaciones, this.soportesParaSubir);
    }
    
    cerrarModalAprobarRetiro() {
        document.getElementById('modalAprobarRetiro').style.display = 'none';
        this.soportesParaSubir = [];
        this.retiroIdParaAprobar = null;
    }
    
    // =====================================================
    // MENSAJES PARA TIENDAS
    // =====================================================
    
    mostrarFormMensaje() {
        document.getElementById('formNuevoMensaje').style.display = 'block';
        document.getElementById('tituloMensaje').value = '';
        document.getElementById('contenidoMensaje').value = '';
        document.getElementById('tipoMensaje').value = 'info';
        document.getElementById('fechaInicioMensaje').value = '';
        document.getElementById('fechaFinMensaje').value = '';
        this.imagenMensajeBase64 = null;
        this.imagenMensajeNombre = null;
        const inputImagen = document.getElementById('imagenMensaje');
        if (inputImagen) inputImagen.value = '';
        this.renderizarImagenMensajePreview();
    }
    
    cancelarMensaje() {
        document.getElementById('formNuevoMensaje').style.display = 'none';
        this.imagenMensajeBase64 = null;
        this.imagenMensajeNombre = null;
        const inputImagen = document.getElementById('imagenMensaje');
        if (inputImagen) inputImagen.value = '';
        this.renderizarImagenMensajePreview();
    }

    seleccionarImagenMensaje(input) {
        const file = input?.files?.[0];
        if (!file) {
            this.imagenMensajeBase64 = null;
            this.imagenMensajeNombre = null;
            this.imagenMensajeCargando = false;
            this.renderizarImagenMensajePreview();
            return;
        }

        if (!file.type.startsWith('image/')) {
            this.mostrarNotificacion('Solo se permiten imagenes', 'warning');
            input.value = '';
            return;
        }

        const maxSizeMb = 5;
        if (file.size > maxSizeMb * 1024 * 1024) {
            this.mostrarNotificacion(`La imagen debe ser menor a ${maxSizeMb}MB`, 'warning');
            input.value = '';
            return;
        }

        const reader = new FileReader();
        this.imagenMensajeCargando = true;
        reader.onload = (e) => {
            this.imagenMensajeBase64 = e.target.result;
            this.imagenMensajeNombre = file.name;
            this.imagenMensajeCargando = false;
            this.renderizarImagenMensajePreview();
        };
        reader.onerror = () => {
            this.imagenMensajeCargando = false;
            this.mostrarNotificacion('No se pudo cargar la imagen', 'error');
        };
        reader.readAsDataURL(file);
    }

    async cargarImagenMensajeDesdeInput() {
        if (this.imagenMensajeBase64) return this.imagenMensajeBase64;
        const input = document.getElementById('imagenMensaje');
        const file = input?.files?.[0];
        if (!file) return null;

        if (!file.type.startsWith('image/')) return null;

        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                this.imagenMensajeBase64 = e.target.result;
                this.imagenMensajeNombre = file.name;
                this.imagenMensajeCargando = false;
                this.renderizarImagenMensajePreview();
                resolve(this.imagenMensajeBase64);
            };
            reader.onerror = () => {
                this.imagenMensajeCargando = false;
                resolve(null);
            };
            this.imagenMensajeCargando = true;
            reader.readAsDataURL(file);
        });
    }

    renderizarImagenMensajePreview() {
        const container = document.getElementById('previewImagenMensaje');
        if (!container) return;

        if (!this.imagenMensajeBase64) {
            container.innerHTML = '';
            return;
        }

        container.innerHTML = `
            <div style="display: flex; align-items: center; gap: 10px; padding: 8px; border: 1px dashed #d1d5db; border-radius: 8px; background: white;">
                <img src="${this.imagenMensajeBase64}" alt="${this.imagenMensajeNombre || 'Imagen'}" style="width: 80px; height: 60px; object-fit: cover; border-radius: 6px;">
                <div style="flex: 1;">
                    <div style="font-size: 0.85rem; font-weight: 600; color: #374151;">${this.imagenMensajeNombre || 'Imagen cargada'}</div>
                    <div style="font-size: 0.75rem; color: #6b7280;">Vista previa</div>
                </div>
                <button type="button" onclick="window.pedidosManager.limpiarImagenMensaje()" style="background: #fee2e2; color: #991b1b; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer;">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        `;
    }

    limpiarImagenMensaje() {
        this.imagenMensajeBase64 = null;
        this.imagenMensajeNombre = null;
        const inputImagen = document.getElementById('imagenMensaje');
        if (inputImagen) inputImagen.value = '';
        this.renderizarImagenMensajePreview();
    }
    
    async guardarMensaje() {
        if (this.imagenMensajeCargando) {
            this.mostrarNotificacion('Espera a que cargue la imagen', 'info');
            return;
        }

        const mensaje = document.getElementById('contenidoMensaje').value.trim();
        const imagenUrl = await this.cargarImagenMensajeDesdeInput();
        if (!mensaje && !imagenUrl) {
            this.mostrarNotificacion('Debes escribir un mensaje o cargar una imagen', 'warning');
            return;
        }
        
        const datos = {
            titulo: document.getElementById('tituloMensaje').value.trim() || null,
            mensaje: mensaje || null,
            tipo: document.getElementById('tipoMensaje').value,
            fecha_inicio: document.getElementById('fechaInicioMensaje').value || null,
            fecha_fin: document.getElementById('fechaFinMensaje').value || null,
            imagen_url: imagenUrl || null
        };
        
        try {
            const response = await fetch('http://localhost:3000/api/mensajes', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify(datos)
            });
            
            if (response.ok) {
                this.mostrarNotificacion('Mensaje creado exitosamente', 'success');
                this.cancelarMensaje();
                this.limpiarImagenMensaje();
                this.cargarMensajesAdmin();
            } else {
                const error = await response.json();
                this.mostrarNotificacion(error.error || 'Error al crear mensaje', 'error');
            }
        } catch (error) {
            console.error('Error:', error);
            this.mostrarNotificacion('Error de conexin', 'error');
        }
    }
    
    async cargarMensajesAdmin() {
        try {
            const response = await fetch('http://localhost:3000/api/mensajes', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (response.ok) {
                const mensajes = await response.json();
                this.renderizarMensajesAdmin(mensajes);
            }
        } catch (error) {
            console.error('Error cargando mensajes:', error);
        }
    }
    
    renderizarMensajesAdmin(mensajes) {
        const container = document.getElementById('listaMensajesAdmin');
        if (!container) return;
        
        if (!mensajes || mensajes.length === 0) {
            container.innerHTML = `
                <p style="text-align: center; color: #9ca3af; padding: 20px;">
                    <i class="fas fa-comments" style="font-size: 2rem; display: block; margin-bottom: 10px;"></i>
                    No hay mensajes configurados
                </p>
            `;
            return;
        }
        
        const tipoStyles = {
            'info': { bg: '#eff6ff', color: '#1e40af', icon: 'fa-info-circle' },
            'warning': { bg: '#fef3c7', color: '#92400e', icon: 'fa-exclamation-triangle' },
            'success': { bg: '#dcfce7', color: '#166534', icon: 'fa-check-circle' },
            'error': { bg: '#fee2e2', color: '#991b1b', icon: 'fa-times-circle' }
        };
        
        container.innerHTML = mensajes.map(m => {
            const style = tipoStyles[m.tipo] || tipoStyles.info;
            const fechaCreacion = new Date(m.fecha_creacion).toLocaleDateString('es-CO');
            const imagenHtml = m.imagen_url
                ? `<div style="margin: 8px 0;">
                        <img src="${m.imagen_url}" alt="${m.titulo || 'Mensaje'}" style="max-width: 180px; max-height: 120px; border-radius: 8px; object-fit: cover; border: 1px solid #e5e7eb;">
                   </div>`
                : '';
            const textoHtml = m.mensaje
                ? `<p style="margin: 0; color: #374151; font-size: 0.9rem;">${m.mensaje}</p>`
                : '';
            
            return `
                <div style="background: ${style.bg}; border-radius: 10px; padding: 12px 15px; margin-bottom: 10px; border-left: 4px solid ${style.color};">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                        <div style="flex: 1;">
                            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 5px;">
                                <i class="fas ${style.icon}" style="color: ${style.color};"></i>
                                ${m.titulo ? `<strong style="color: ${style.color};">${m.titulo}</strong>` : ''}
                                <span style="font-size: 0.75rem; background: ${m.activo ? '#dcfce7' : '#fee2e2'}; color: ${m.activo ? '#166534' : '#991b1b'}; padding: 2px 8px; border-radius: 10px;">
                                    ${m.activo ? 'Activo' : 'Inactivo'}
                                </span>
                            </div>
                            ${textoHtml}
                            ${imagenHtml}
                            <small style="color: #6b7280; font-size: 0.75rem;">
                                Creado: ${fechaCreacion}
                                ${m.fecha_inicio ? ` | Desde: ${m.fecha_inicio}` : ''}
                                ${m.fecha_fin ? ` | Hasta: ${m.fecha_fin}` : ''}
                            </small>
                        </div>
                        <div style="display: flex; gap: 5px;">
                            <button onclick="window.pedidosManager.toggleMensaje(${m.id})" style="background: ${m.activo ? '#fef3c7' : '#dcfce7'}; color: ${m.activo ? '#92400e' : '#166534'}; border: none; padding: 5px 10px; border-radius: 5px; cursor: pointer; font-size: 0.8rem;">
                                <i class="fas ${m.activo ? 'fa-pause' : 'fa-play'}"></i>
                            </button>
                            <button onclick="window.pedidosManager.eliminarMensaje(${m.id})" style="background: #fee2e2; color: #991b1b; border: none; padding: 5px 10px; border-radius: 5px; cursor: pointer; font-size: 0.8rem;">
                                <i class="fas fa-trash"></i>
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    }
    
    async toggleMensaje(id) {
        try {
            const response = await fetch(`http://localhost:3000/api/mensajes/${id}/toggle`, {
                method: 'PATCH',
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (response.ok) {
                this.cargarMensajesAdmin();
            }
        } catch (error) {
            console.error('Error:', error);
        }
    }
    
    async eliminarMensaje(id) {
        if (!confirm('Eliminar este mensaje?')) return;
        
        try {
            const response = await fetch(`http://localhost:3000/api/mensajes/${id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (response.ok) {
                this.mostrarNotificacion('Mensaje eliminado', 'success');
                this.cargarMensajesAdmin();
            }
        } catch (error) {
            console.error('Error:', error);
        }
    }
    
    rechazarRetiro(retiroId) {
        const modal = document.getElementById('rechazoRetiroModal');
        if (!modal) {
            this.mostrarNotificacion('No se pudo abrir el modal de rechazo', 'error');
            return;
        }

        const idInput = document.getElementById('rechazoRetiroId');
        const motivoInput = document.getElementById('rechazoRetiroMotivo');
        if (idInput) idInput.value = retiroId;
        if (motivoInput) motivoInput.value = '';

        modal.style.display = 'block';
        if (motivoInput) {
            setTimeout(() => motivoInput.focus(), 0);
        }
    }

    cerrarModalRechazoRetiro() {
        const modal = document.getElementById('rechazoRetiroModal');
        if (modal) modal.style.display = 'none';
    }

    async confirmarRechazoRetiro() {
        const idInput = document.getElementById('rechazoRetiroId');
        const motivoInput = document.getElementById('rechazoRetiroMotivo');
        const retiroId = parseInt(idInput?.value || '0', 10);
        const observaciones = (motivoInput?.value || '').trim();

        if (!observaciones) {
            this.mostrarNotificacion('Debe indicar el motivo del rechazo', 'warning');
            if (motivoInput) motivoInput.focus();
            return;
        }

        try {
            const response = await fetch(`http://localhost:3000/api/retiros/${retiroId}/rechazar`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify({ observaciones })
            });

            if (response.ok) {
                this.cerrarModalRechazoRetiro();
                this.mostrarNotificacion('Retiro rechazado', 'info');
                await this.cargarEstadisticasRetiros();
                await this.cargarRetirosAdmin();
                await this.cargarHistorialRetiros();
            } else {
                const error = await response.json();
                this.mostrarNotificacion(error.error || 'Error al rechazar retiro', 'error');
            }
        } catch (error) {
            console.error('Error:', error);
            this.mostrarNotificacion('Error de conexin', 'error');
        }
    }

    // ===== ANULACIONES PENDIENTES =====

    async abrirAnulacionesModal() {
        const modal = document.getElementById('modalAnulaciones');
        if (modal) {
            modal.style.display = 'block';
            await this.cargarAnulacionesPendientes();
        }
    }

    async cargarAnulacionesPendientes() {
        const tbody = document.getElementById('tablaAnulacionesPendientes');
        if (!tbody) return;

        try {
            const response = await fetch('http://localhost:3000/api/pedidos/anulaciones/pendientes', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });

            if (!response.ok) {
                throw new Error('Error cargando anulaciones');
            }

            const data = await response.json();
            const anulaciones = data.anulaciones || [];

            // Actualizar badges de notificacin
            const headerBadge = document.getElementById('anulacionesPendientesBadge');
            const modalBadge = document.getElementById('badgePendientes');
            const count = anulaciones.length;
            
            if (headerBadge) {
                headerBadge.textContent = count;
                headerBadge.style.display = count > 0 ? 'inline-block' : 'none';
            }
            if (modalBadge) {
                modalBadge.textContent = count;
            }

            if (anulaciones.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 20px; color:#9ca3af;">No hay solicitudes pendientes</td></tr>';
                return;
            }

            tbody.innerHTML = anulaciones.map(a => {
                const fecha = a.fecha_solicitud ? new Date(a.fecha_solicitud).toLocaleString('es-CO') : '-';
                const guia = a.guia ? `(${a.guia})` : '';
                return `
                    <tr>
                        <td><strong>#${a.pedido_id}</strong> ${guia}</td>
                        <td>${a.cliente || 'N/A'}</td>
                        <td>${a.ciudad_nombre || 'N/A'}</td>
                        <td>${a.tienda_nombre || 'Sin tienda'}</td>
                        <td style="max-width: 220px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${a.motivo || ''}">${a.motivo || '-'}</td>
                        <td>${fecha}</td>
                        <td style="display:flex; gap:6px; flex-wrap: wrap;">
                            <button class="btn-anulacion-approve" data-anulacion-id="${a.id}">
                                <i class="fas fa-check"></i> Aprobar
                            </button>
                            <button class="btn-anulacion-reject" data-anulacion-id="${a.id}">
                                <i class="fas fa-times"></i> Rechazar
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        } catch (error) {
            console.error('Error cargando anulaciones:', error);
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 20px; color:#ef4444;">Error cargando anulaciones</td></tr>';
        }
    }

    async aprobarAnulacion(anulacionId) {
        // Evitar doble click - buscar y deshabilitar botn
        const btn = document.querySelector(`.btn-anulacion-approve[data-anulacion-id="${anulacionId}"]`);
        if (btn) {
            if (btn.disabled) return; // Ya se est procesando
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
        }

        try {
            const response = await fetch(`http://localhost:3000/api/pedidos/anulaciones/${anulacionId}/aprobar`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify({ observaciones: '' })
            });

            const data = await response.json();
            if (!response.ok) {
                // Si ya fue gestionada, no mostrar error - simplemente recargar
                if (response.status === 409) {
                    await this.cargarAnulacionesPendientes();
                    await this.actualizarDatosAdmin();
                    return;
                }
                throw new Error(data.error || 'Error aprobando anulacin');
            }

            this.mostrarNotificacion('Anulacin aprobada - Inventario devuelto', 'success');
            await this.cargarAnulacionesPendientes();
            await this.actualizarDatosAdmin();
        } catch (error) {
            console.error('Error aprobando anulacin:', error);
            this.mostrarNotificacion(error.message || 'Error aprobando anulacin', 'error');
            // Rehabilitar botn en caso de error
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = ' Aprobar';
            }
        }
    }

    abrirRechazoAnulacion(anulacionId) {
        const modal = document.getElementById('modalRechazoAnulacion');
        if (!modal) {
            this.mostrarNotificacion('No se pudo abrir el modal de rechazo', 'error');
            return;
        }

        const idInput = document.getElementById('rechazoAnulacionId');
        const motivoInput = document.getElementById('rechazoAnulacionMotivo');
        if (idInput) idInput.value = anulacionId;
        if (motivoInput) motivoInput.value = '';

        modal.style.display = 'block';
        if (motivoInput) setTimeout(() => motivoInput.focus(), 0);
    }

    cerrarModalRechazoAnulacion() {
        const modal = document.getElementById('modalRechazoAnulacion');
        if (modal) modal.style.display = 'none';
    }

    async confirmarRechazoAnulacion() {
        const idInput = document.getElementById('rechazoAnulacionId');
        const motivoInput = document.getElementById('rechazoAnulacionMotivo');
        const btnConfirmar = document.getElementById('btnConfirmarRechazoAnulacion');
        const anulacionId = parseInt(idInput?.value || '0', 10);
        const observaciones = (motivoInput?.value || '').trim();

        if (!observaciones) {
            this.mostrarNotificacion('Debe indicar el motivo del rechazo', 'warning');
            if (motivoInput) motivoInput.focus();
            return;
        }

        // Evitar doble click
        if (btnConfirmar) {
            if (btnConfirmar.disabled) return;
            btnConfirmar.disabled = true;
            btnConfirmar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Procesando...';
        }

        try {
            const response = await fetch(`http://localhost:3000/api/pedidos/anulaciones/${anulacionId}/rechazar`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify({ observaciones })
            });

            const data = await response.json();
            if (!response.ok) {
                // Si ya fue gestionada, cerrar modal y refrescar silenciosamente
                if (response.status === 409) {
                    this.cerrarModalRechazoAnulacion();
                    await this.cargarAnulacionesPendientes();
                    return;
                }
                throw new Error(data.error || 'Error al rechazar anulacin');
            }

            this.cerrarModalRechazoAnulacion();
            this.mostrarNotificacion('Anulacin rechazada', 'info');
            await this.cargarAnulacionesPendientes();
        } catch (error) {
            console.error('Error rechazando anulacin:', error);
            this.mostrarNotificacion(error.message || 'Error rechazando anulacin', 'error');
        } finally {
            // Rehabilitar botn
            if (btnConfirmar) {
                btnConfirmar.disabled = false;
                btnConfirmar.innerHTML = 'Confirmar Rechazo';
            }
        }
    }

    async cargarHistorialAnulaciones() {
        const tbody = document.getElementById('tablaAnulacionesHistorial');
        if (!tbody) return;

        try {
            const response = await fetch('http://localhost:3000/api/pedidos/anulaciones/historial', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });

            if (!response.ok) {
                throw new Error('Error cargando historial');
            }

            const data = await response.json();
            const historial = data.historial || [];

            if (historial.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 20px; color:#9ca3af;">No hay registros en el historial</td></tr>';
                return;
            }

            tbody.innerHTML = historial.map(a => {
                const fecha = a.fecha_respuesta ? new Date(a.fecha_respuesta).toLocaleString('es-CO') : '-';
                const guia = a.guia ? `(${a.guia})` : '';
                const estadoBadge = a.estado === 'aprobada' 
                    ? '<span class="badge-aprobada"><i class="fas fa-check"></i> Aprobada</span>'
                    : '<span class="badge-rechazada"><i class="fas fa-times"></i> Rechazada</span>';
                return `
                    <tr>
                        <td><strong>#${a.pedido_id}</strong> ${guia}</td>
                        <td>${a.cliente || 'N/A'}</td>
                        <td>${a.tienda_nombre || 'Sin tienda'}</td>
                        <td style="max-width: 180px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${a.motivo || ''}">${a.motivo || '-'}</td>
                        <td>${estadoBadge}</td>
                        <td>${fecha}</td>
                        <td style="max-width: 180px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${a.observaciones_admin || ''}">${a.observaciones_admin || '-'}</td>
                    </tr>
                `;
            }).join('');
        } catch (error) {
            console.error('Error cargando historial anulaciones:', error);
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 20px; color:#ef4444;">Error cargando historial</td></tr>';
        }
    }

    cambiarTabAnulaciones(tab) {
        // Toggle tabs
        document.querySelectorAll('.anulacion-tab').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tab);
        });
        
        // Toggle content
        const pendientesContent = document.getElementById('anulacionesPendientesContent');
        const historialContent = document.getElementById('anulacionesHistorialContent');
        
        if (tab === 'pendientes') {
            if (pendientesContent) { pendientesContent.classList.add('active'); pendientesContent.style.display = 'flex'; }
            if (historialContent) { historialContent.classList.remove('active'); historialContent.style.display = 'none'; }
        } else {
            if (pendientesContent) { pendientesContent.classList.remove('active'); pendientesContent.style.display = 'none'; }
            if (historialContent) { historialContent.classList.add('active'); historialContent.style.display = 'flex'; }
            this.cargarHistorialAnulaciones();
        }
    }

    // ===== SISTEMA DE PRODUCTOS ADMIN =====
    
    async abrirProductosAdminModal() {
        const modal = document.getElementById('modalProductosAdmin');
        if (modal) {
            modal.style.display = 'block';
            await this.cargarTiendasParaFiltro();
            await this.cargarProductosAdmin();
        }
    }
    
    async cargarTiendasParaFiltro() {
        try {
            const response = await fetch('http://localhost:3000/api/tiendas', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            
            if (response.ok) {
                const tiendas = await response.json();
                const select = document.getElementById('filtroTiendaProductos');
                if (select) {
                    select.innerHTML = '<option value="">Todas las tiendas</option>' +
                        tiendas.map(t => `<option value="${t.id}">${t.nombre_comercial || t.responsable}</option>`).join('');
                }
            }
        } catch (error) {
            console.error('Error cargando tiendas:', error);
        }
    }
    
    async cargarProductosAdmin() {
        try {
            const response = await fetch('http://localhost:3000/api/productos/admin/todos', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            
            if (response.ok) {
                this.productosAdmin = await response.json();
                this.filtrarProductosAdmin();
            } else {
                const tbody = document.getElementById('tablaProductosAdmin');
                if (tbody) tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; padding: 40px; color: #ef4444;">Error cargando productos</td></tr>';
            }
        } catch (error) {
            console.error('Error cargando productos:', error);
        }
    }
    
    filtrarProductosAdmin() {
        const busqueda = (document.getElementById('buscarProductoAdmin')?.value || '').toLowerCase().trim();
        const tiendaId = document.getElementById('filtroTiendaProductos')?.value || '';
        
        let productos = this.productosAdmin || [];
        
        if (busqueda) {
            productos = productos.filter(p => 
                (p.nombre || '').toLowerCase().includes(busqueda) ||
                (p.caracteristicas || '').toLowerCase().includes(busqueda) ||
                (p.tienda_nombre || '').toLowerCase().includes(busqueda)
            );
        }
        
        if (tiendaId) {
            productos = productos.filter(p => p.tienda_id == tiendaId);
        }
        
        this.renderizarProductosAdmin(productos);
    }
    
    renderizarProductosAdmin(productos) {
        const tbody = document.getElementById('tablaProductosAdmin');
        if (!tbody) return;
        
        // Actualizar estadsticas
        const total = this.productosAdmin?.length || 0;
        const activos = (this.productosAdmin || []).filter(p => p.activo).length;
        const dropshipping = (this.productosAdmin || []).filter(p => p.permite_dropshipping).length;
        
        document.getElementById('totalProductosAdmin').textContent = total;
        document.getElementById('productosActivosAdmin').textContent = activos;
        document.getElementById('productosDropAdmin').textContent = dropshipping;
        
        if (!productos || productos.length === 0) {
            tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; padding: 40px; color: #9ca3af;">
                <i class="fas fa-box-open" style="font-size: 2rem; display: block; margin-bottom: 10px;"></i>
                No hay productos registrados
            </td></tr>`;
            return;
        }
        
        tbody.innerHTML = productos.map(p => {
            const foto = p.foto_url 
                ? `<img src="http://localhost:3000${p.foto_url}" alt="${p.nombre}" style="width: 50px; height: 50px; object-fit: cover; border-radius: 8px;">`
                : `<div style="width: 50px; height: 50px; background: #f3f4f6; border-radius: 8px; display: flex; align-items: center; justify-content: center;"><i class="fas fa-image" style="color: #9ca3af;"></i></div>`;
            
            console.log(' Admin - Producto:', p.nombre, 'Stock bodegas:', p.stock_bodegas);
            
            // Generar HTML de stock por bodega - SIEMPRE VISIBLE
            const stockBodegas = p.stock_bodegas || [];
            let stockBodegasHtml = '';
            if (stockBodegas.length > 0 && stockBodegas[0]?.bodega_id) {
                stockBodegasHtml = stockBodegas.map(b => `
                    <div style="display: flex; justify-content: space-between; font-size: 0.75rem; padding: 2px 0; border-bottom: 1px solid #f1f5f9;">
                        <span style="color: #64748b;"><i class="fas fa-warehouse" style="color: #8b5cf6; margin-right: 4px;"></i>${b.bodega_nombre}</span>
                        <span style="font-weight: 600; color: ${b.cantidad > 0 ? '#059669' : '#dc2626'};">${b.cantidad}</span>
                    </div>
                `).join('');
            } else {
                stockBodegasHtml = '<div style="font-size: 0.7rem; color: #94a3b8; text-align: center;">Sin inventario</div>';
            }
            
            return `
                <tr style="border-bottom: 1px solid #e5e7eb;">
                    <td style="padding: 12px;">${foto}</td>
                    <td style="padding: 12px; font-weight: 700; color: #4b5563;">#${p.id}</td>
                    <td style="padding: 12px;">
                        <div style="font-weight: 600; color: #374151;">${p.nombre}</div>
                        <div style="font-size: 0.8rem; color: #6b7280; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                            ${p.caracteristicas || '-'}
                        </div>
                    </td>
                    <td style="padding: 12px;">
                        <span style="background: #f3f4f6; padding: 4px 10px; border-radius: 6px; font-size: 0.85rem;">
                            ${p.tienda_nombre || 'Sin tienda'}
                        </span>
                    </td>
                    <td style="padding: 12px; text-align: right; font-weight: 500;">$${(parseFloat(p.costo) || 0).toLocaleString('es-CO')}</td>
                    <td style="padding: 12px; text-align: right; font-weight: 600; color: #059669;">$${(parseFloat(p.precio_cliente) || 0).toLocaleString('es-CO')}</td>
                    <td style="padding: 12px; text-align: center;">
                        ${p.permite_dropshipping 
                            ? `<span style="background: #dcfce7; color: #166534; padding: 4px 10px; border-radius: 12px; font-size: 0.8rem;">
                                <i class="fas fa-check"></i> $${(parseFloat(p.precio_dropshipping) || 0).toLocaleString('es-CO')}
                               </span>`
                            : `<span style="background: #f3f4f6; color: #6b7280; padding: 4px 10px; border-radius: 12px; font-size: 0.8rem;">No</span>`
                        }
                    </td>
                    <td style="padding: 12px; text-align: center;">
                        <div style="text-align: center;">
                            <div style="font-weight: 700; font-size: 1.1rem; color: ${(p.stock_total || 0) > 0 ? '#059669' : '#dc2626'}; margin-bottom: 5px;">
                                ${p.stock_total || 0}
                            </div>
                            <div style="background: #f8fafc; padding: 6px 8px; border-radius: 8px; min-width: 120px;">
                                <div style="font-size: 0.7rem; font-weight: 600; color: #475569; margin-bottom: 4px; border-bottom: 1px solid #e2e8f0; padding-bottom: 3px;">
                                    <i class="fas fa-boxes"></i> Por Bodega
                                </div>
                                ${stockBodegasHtml}
                            </div>
                        </div>
                    </td>
                    <td style="padding: 12px; text-align: center;">
                        <span style="background: ${p.activo ? '#dcfce7' : '#fee2e2'}; color: ${p.activo ? '#166534' : '#991b1b'}; padding: 4px 10px; border-radius: 12px; font-size: 0.8rem;">
                            ${p.activo ? 'Activo' : 'Inactivo'}
                        </span>
                    </td>
                    <td style="padding: 12px; text-align: center;">
                        <button onclick="window.pedidosManager.editarProductoAdmin(${p.id})" 
                                style="background: linear-gradient(135deg, #3b82f6, #2563eb); color: white; border: none; padding: 8px 14px; border-radius: 8px; cursor: pointer; font-size: 0.85rem;">
                            <i class="fas fa-edit"></i> Editar
                        </button>
                    </td>
                </tr>
            `;
        }).join('');
    }
    
    exportarProductosAdmin() {
        if (!this.productosAdmin || this.productosAdmin.length === 0) {
            this.mostrarNotificacion('No hay productos para exportar', 'error');
            return;
        }
        
        // Crear filas con desglose por bodega
        const data = [];
        
        this.productosAdmin.forEach(p => {
            const stockBodegas = p.stock_bodegas || [];
            
            if (stockBodegas.length > 0 && stockBodegas[0]?.bodega_id) {
                // Una fila por cada bodega
                stockBodegas.forEach(b => {
                    data.push({
                        'Tienda': p.tienda_nombre || 'Sin tienda',
                        'Producto': p.nombre,
                        'Caractersticas': p.caracteristicas || '',
                        'Costo': parseFloat(p.costo) || 0,
                        'Precio Cliente': parseFloat(p.precio_cliente) || 0,
                        'Dropshipping': p.permite_dropshipping ? 'S' : 'No',
                        'Precio Drop': p.permite_dropshipping ? (parseFloat(p.precio_dropshipping) || 0) : '',
                        'Bodega': b.bodega_nombre,
                        'Stock': b.cantidad,
                        'Estado': p.activo ? 'Activo' : 'Inactivo'
                    });
                });
            } else {
                // Sin inventario
                data.push({
                    'Tienda': p.tienda_nombre || 'Sin tienda',
                    'Producto': p.nombre,
                    'Caractersticas': p.caracteristicas || '',
                    'Costo': parseFloat(p.costo) || 0,
                    'Precio Cliente': parseFloat(p.precio_cliente) || 0,
                    'Dropshipping': p.permite_dropshipping ? 'S' : 'No',
                    'Precio Drop': p.permite_dropshipping ? (parseFloat(p.precio_dropshipping) || 0) : '',
                    'Bodega': 'Sin inventario',
                    'Stock': 0,
                    'Estado': p.activo ? 'Activo' : 'Inactivo'
                });
            }
        });
        
        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Productos Stock');
        
        // Ajustar anchos de columna
        const colWidths = [
            { wch: 20 }, // Tienda
            { wch: 25 }, // Producto
            { wch: 30 }, // Caractersticas
            { wch: 12 }, // Costo
            { wch: 14 }, // Precio Cliente
            { wch: 12 }, // Dropshipping
            { wch: 12 }, // Precio Drop
            { wch: 20 }, // Bodega
            { wch: 8 },  // Stock
            { wch: 10 }  // Estado
        ];
        ws['!cols'] = colWidths;
        
        const fecha = new Date().toISOString().slice(0, 10);
        XLSX.writeFile(wb, `Productos_Stock_${fecha}.xlsx`);
        
        this.mostrarNotificacion('Archivo exportado correctamente', 'success');
    }
    
    async editarProductoAdmin(productoId) {
        const producto = (this.productosAdmin || []).find(p => p.id === productoId);
        if (!producto) {
            this.mostrarNotificacion('Producto no encontrado', 'error');
            return;
        }
        
        // Llenar el formulario
        document.getElementById('editProductoId').value = producto.id;
        document.getElementById('editProductoTiendaId').value = producto.tienda_id;
        document.getElementById('editProductoTiendaNombre').textContent = producto.tienda_nombre || 'Sin tienda';
        document.getElementById('editProductoNombre').value = producto.nombre || '';
        document.getElementById('editProductoCaracteristicas').value = producto.caracteristicas || '';
        document.getElementById('editProductoCosto').value = producto.costo || 0;
        document.getElementById('editProductoPrecio').value = producto.precio_cliente || 0;
        document.getElementById('editProductoDropshipping').checked = producto.permite_dropshipping || false;
        document.getElementById('editProductoPrecioDrop').value = producto.precio_dropshipping || 0;
        document.getElementById('editProductoActivo').checked = producto.activo !== false;
        
        // Mostrar precio dropshipping si est habilitado
        document.getElementById('editPrecioDropContainer').style.display = producto.permite_dropshipping ? 'block' : 'none';
        
        // Mostrar foto actual
        const imgPreview = document.getElementById('editProductoFotoPreview');
        const sinFoto = document.getElementById('editProductoSinFoto');
        
        if (producto.foto_url) {
            imgPreview.src = `http://localhost:3000${producto.foto_url}`;
            imgPreview.style.display = 'block';
            sinFoto.style.display = 'none';
        } else {
            imgPreview.style.display = 'none';
            sinFoto.style.display = 'flex';
        }
        
        // Limpiar input de foto
        document.getElementById('editProductoFoto').value = '';
        
        // Mostrar modal
        document.getElementById('modalEditarProductoAdmin').style.display = 'block';
    }
    
    cerrarModalEditarProductoAdmin() {
        document.getElementById('modalEditarProductoAdmin').style.display = 'none';
    }
    
    async guardarProductoAdmin() {
        const productoId = document.getElementById('editProductoId').value;
        const fotoInput = document.getElementById('editProductoFoto');
        
        const formData = new FormData();
        formData.append('nombre', document.getElementById('editProductoNombre').value);
        formData.append('caracteristicas', document.getElementById('editProductoCaracteristicas').value);
        formData.append('costo', document.getElementById('editProductoCosto').value);
        formData.append('precio_cliente', document.getElementById('editProductoPrecio').value);
        formData.append('permite_dropshipping', document.getElementById('editProductoDropshipping').checked);
        formData.append('precio_dropshipping', document.getElementById('editProductoPrecioDrop').value || 0);
        formData.append('activo', document.getElementById('editProductoActivo').checked);
        
        // Si hay foto nueva
        if (fotoInput.files && fotoInput.files[0]) {
            formData.append('foto', fotoInput.files[0]);
        }
        
        try {
            const response = await fetch(`http://localhost:3000/api/productos/admin/${productoId}`, {
                method: 'PUT',
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` },
                body: formData
            });
            
            if (response.ok) {
                this.mostrarNotificacion('Producto actualizado correctamente', 'success');
                this.cerrarModalEditarProductoAdmin();
                await this.cargarProductosAdmin();
            } else {
                const error = await response.json();
                this.mostrarNotificacion(error.error || 'Error al actualizar producto', 'error');
            }
        } catch (error) {
            console.error('Error:', error);
            this.mostrarNotificacion('Error de conexin', 'error');
        }
    }

    async cargarPagosPendientes() {
        try {
            const response = await fetch('http://localhost:3000/api/liquidaciones/aprobaciones', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            if (!response.ok) throw new Error('Error cargando pagos');
            const data = await response.json();
            this.pagosLiquidaciones = data.liquidaciones || [];
            this.aplicarFiltroPagos();
        } catch (error) {
            console.error(' Error cargando pagos:', error);
            const tbody = document.getElementById('pagosTabla');
            if (tbody) tbody.innerHTML = '<tr><td colspan="12" style="padding: 15px; text-align: center;">Error cargando pagos</td></tr>';
        }
    }

    aplicarFiltroPagos() {
        const filtro = (document.getElementById('pagosFiltroBodega')?.value || '').toLowerCase().trim();
        const lista = (this.pagosLiquidaciones || []).filter(l => {
            if (!filtro) return true;
            return (l.bodega_nombre || '').toLowerCase().includes(filtro);
        });
        this.renderizarPagosTabla(lista);
    }

    renderizarPagosTabla(liquidaciones) {
        const tbody = document.getElementById('pagosTabla');
        if (!tbody) return;

        const formatMoney = (v) => `$${(parseFloat(v) || 0).toLocaleString('es-CO')}`;
        const formatDate = (v) => {
            if (!v) return '';
            const d = new Date(v);
            return d.toLocaleDateString('es-CO') + ' ' + d.toLocaleTimeString('es-CO', {hour: '2-digit', minute: '2-digit'});
        };
        const badgeEstado = (estado) => {
            const e = (estado || '').toLowerCase();
            if (e === 'aprobada') return '<span class="estado-badge aprobada">Aprobada</span>';
            if (e === 'rechazada') return '<span class="estado-badge rechazada">Rechazada</span>';
            return '<span class="estado-badge pendiente">Pendiente</span>';
        };

        if (!liquidaciones || liquidaciones.length === 0) {
            tbody.innerHTML = '<tr><td colspan="12" class="pagos-empty"><i class="fas fa-inbox" style="font-size: 2rem; display: block; margin-bottom: 10px; opacity: 0.5;"></i>No hay liquidaciones</td></tr>';
            const cardsCont = document.getElementById('cardsPagosMobile');
            if (cardsCont) cardsCont.innerHTML = '<div class="cards-modal-empty"><i class="fas fa-inbox"></i><p>No hay liquidaciones</p></div>';
            return;
        }

        tbody.innerHTML = liquidaciones.map(l => {
            const estado = (l.estado || '').toLowerCase();
            const pendiente = estado === 'pendiente';
            const rechazado = estado === 'rechazada';
            const codigo = l.codigo || `#${l.id}`;
            const ganancia = parseFloat(l.total_ganancia) || 0;
            const gananciaClass = ganancia >= 0 ? 'positivo' : 'negativo';
            return `
                <tr>
                    <td class="codigo-cell">${codigo}</td>
                    <td class="bodega-cell">${l.bodega_nombre || 'Sin bodega'}</td>
                    <td class="fecha-cell hide-mobile-sm">${formatDate(l.fecha_creacion)}</td>
                    <td class="guias-cell hide-mobile">${l.total_pedidos || 0}</td>
                    <td class="monto-cell">${formatMoney(l.total_recaudo)}</td>
                    <td class="monto-cell hide-mobile">${formatMoney(l.total_valor_bodega)}</td>
                    <td class="monto-cell hide-mobile">${formatMoney(l.total_valor_tienda)}</td>
                    <td class="monto-cell hide-mobile">${formatMoney(l.total_dropshipping)}</td>
                    <td class="monto-cell hide-mobile ${gananciaClass}">${formatMoney(l.total_ganancia)}</td>
                    <td style="text-align: center;">${badgeEstado(l.estado)}</td>
                    <td class="hide-mobile-sm" style="text-align: center;">${l.tiene_soporte ? `<a href="#" class="soporte-link" data-soporte-id="${l.id}" title="Ver soporte"><i class="fas fa-image"></i></a>` : '<span style="color: #cbd5e1;">-</span>'}</td>
                    <td style="text-align: center;">
                        ${pendiente ? `
                            <div style="display: flex; gap: 4px; justify-content: center;">
                                <button class="btn-accion aprobar" data-approve-id="${l.id}" title="Aprobar"><i class="fas fa-check"></i></button>
                                <button class="btn-accion rechazar" data-reject-id="${l.id}" title="Rechazar"><i class="fas fa-times"></i></button>
                                <button class="btn-accion" style="background: #64748b; color: white;" data-delete-id="${l.id}" title="Eliminar"><i class="fas fa-trash"></i></button>
                            </div>
                        ` : ''}
                        ${rechazado ? `<button class="btn-accion" style="background: #64748b; color: white;" data-delete-id="${l.id}" title="Eliminar"><i class="fas fa-trash"></i></button>` : ''}
                        ${estado === 'aprobada' ? '<span style="color: #cbd5e1;">-</span>' : ''}
                    </td>
                </tr>
            `;
        }).join('');

        tbody.querySelectorAll('button[data-approve-id]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = btn.getAttribute('data-approve-id');
                await this.aprobarLiquidacionPago(id);
            });
        });

        tbody.querySelectorAll('button[data-reject-id]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = btn.getAttribute('data-reject-id');
                await this.rechazarLiquidacionPago(id);
            });
        });

        tbody.querySelectorAll('button[data-soporte-id], a[data-soporte-id]').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.preventDefault();
                const id = btn.getAttribute('data-soporte-id');
                await this.verSoporteLiquidacion(id);
            });
        });

        tbody.querySelectorAll('button[data-delete-id]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = btn.getAttribute('data-delete-id');
                await this.eliminarLiquidacion(id);
            });
        });

        // Renderizar cards para móvil
        const cardsCont = document.getElementById('cardsPagosMobile');
        if (cardsCont) {
            cardsCont.innerHTML = liquidaciones.map(l => {
                const estado = (l.estado || '').toLowerCase();
                const pendiente = estado === 'pendiente';
                const rechazado = estado === 'rechazada';
                const codigo = l.codigo || `#${l.id}`;
                const badgeClass = estado === 'aprobada' ? 'aprobada' : (estado === 'rechazada' ? 'rechazada' : 'pendiente');
                const cardColor = estado === 'aprobada' ? 'card-green' : (estado === 'rechazada' ? 'card-red' : 'card-orange');
                return `
                <div class="card-modal-item ${cardColor}">
                    <div class="card-modal-header">
                        <span class="card-modal-title">${codigo}</span>
                        <span class="card-modal-badge ${badgeClass}">${estado.charAt(0).toUpperCase() + estado.slice(1)}</span>
                    </div>
                    <div class="card-modal-body">
                        <div class="card-modal-row"><span class="label">Bodega:</span><span class="value">${l.bodega_nombre || 'Sin bodega'}</span></div>
                        <div class="card-modal-row"><span class="label">Guías:</span><span class="value">${l.total_pedidos || 0}</span></div>
                        <div class="card-modal-row"><span class="label">Recaudo:</span><span class="value money">${formatMoney(l.total_recaudo)}</span></div>
                        <div class="card-modal-row"><span class="label">Ganancia:</span><span class="value money">${formatMoney(l.total_ganancia)}</span></div>
                        <div class="card-modal-row"><span class="label">Fecha:</span><span class="value">${formatDate(l.fecha_creacion)}</span></div>
                    </div>
                    ${pendiente ? `
                    <div class="card-modal-actions">
                        <button class="btn-approve" data-approve-card="${l.id}"><i class="fas fa-check"></i> Aprobar</button>
                        <button class="btn-reject" data-reject-card="${l.id}"><i class="fas fa-times"></i> Rechazar</button>
                    </div>
                    ` : ''}
                    ${rechazado ? `
                    <div class="card-modal-actions">
                        <button class="btn-delete" data-delete-card="${l.id}"><i class="fas fa-trash"></i> Eliminar</button>
                    </div>
                    ` : ''}
                </div>
            `;
            }).join('');

            // Listeners para cards de pagos
            cardsCont.querySelectorAll('button[data-approve-card]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-approve-card');
                    await this.aprobarLiquidacionPago(id);
                });
            });
            cardsCont.querySelectorAll('button[data-reject-card]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-reject-card');
                    await this.rechazarLiquidacionPago(id);
                });
            });
            cardsCont.querySelectorAll('button[data-delete-card]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-delete-card');
                    await this.eliminarLiquidacion(id);
                });
            });
        }
    }

    async aprobarLiquidacionPago(liquidacionId) {
        try {
            const response = await fetch(`http://localhost:3000/api/liquidaciones/aprobaciones/${liquidacionId}/aprobar`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Error aprobando liquidacin');
            this.mostrarNotificacion('Liquidacin aprobada', 'success');
            await this.cargarPagosPendientes();
            await this.actualizarDatosAdmin();
        } catch (error) {
            console.error(' Error aprobando liquidacin:', error);
            this.mostrarNotificacion(error.message || 'Error aprobando liquidacin', 'error');
        }
    }

    async rechazarLiquidacionPago(liquidacionId) {
        try {
            const response = await fetch(`http://localhost:3000/api/liquidaciones/aprobaciones/${liquidacionId}/rechazar`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Error rechazando liquidacin');
            this.mostrarNotificacion('Liquidacin rechazada', 'success');
            await this.cargarPagosPendientes();
            await this.actualizarDatosAdmin();
        } catch (error) {
            console.error(' Error rechazando liquidacin:', error);
            this.mostrarNotificacion(error.message || 'Error rechazando liquidacin', 'error');
        }
    }

    async eliminarLiquidacion(liquidacionId) {
        try {
            const confirmar = confirm('Eliminar esta liquidacin rechazada?');
            if (!confirmar) return;
            const response = await fetch(`http://localhost:3000/api/liquidaciones/aprobaciones/${liquidacionId}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Error eliminando liquidacin');
            this.mostrarNotificacion('Liquidacin eliminada', 'success');
            await this.cargarPagosPendientes();
            await this.cargarLiquidacionPendiente();
        } catch (error) {
            console.error(' Error eliminando liquidacin:', error);
            this.mostrarNotificacion(error.message || 'Error eliminando liquidacin', 'error');
        }
    }

    async cargarSaldosTiendas() {
        try {
            const response = await fetch('http://localhost:3000/api/wallet/saldos', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            if (!response.ok) throw new Error('Error cargando saldos');
            const data = await response.json();
            const tiendas = data.tiendas || [];

            const tbody = document.getElementById('walletTabla');
            const cardsCont = document.getElementById('cardsWalletTiendasMobile');
            if (!tbody) return;

            const formatMoney = (v) => `$${(parseFloat(v) || 0).toLocaleString('es-CO')}`;

            if (tiendas.length === 0) {
                tbody.innerHTML = '<tr><td colspan="4" style="padding: 15px; text-align: center;">No hay tiendas</td></tr>';
                if (cardsCont) cardsCont.innerHTML = '<div class="cards-modal-empty"><i class="fas fa-store"></i><p>No hay tiendas</p></div>';
                return;
            }

            tbody.innerHTML = tiendas.map(t => `
                <tr>
                    <td style="padding: 8px;">${t.nombre_comercial}</td>
                    <td style="padding: 8px;">${t.correo}</td>
                    <td style="padding: 8px; text-align: right;">${formatMoney(t.saldo_actual)}</td>
                    <td style="padding: 8px; text-align: center; display: flex; gap: 6px; justify-content: center;">
                        <button class="btn btn-success btn-sm" data-wallet-add="${t.id}" data-nombre="${t.nombre_comercial}" data-saldo="${t.saldo_actual}">Ingreso</button>
                        <button class="btn btn-danger btn-sm" data-wallet-sub="${t.id}" data-nombre="${t.nombre_comercial}" data-saldo="${t.saldo_actual}">Salida</button>
                    </td>
                </tr>
            `).join('');

            // Guardar tiendas para el modal
            this.tiendasWallet = tiendas;

            tbody.querySelectorAll('button[data-wallet-add]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.getAttribute('data-wallet-add');
                    const nombre = btn.getAttribute('data-nombre');
                    const saldo = parseFloat(btn.getAttribute('data-saldo')) || 0;
                    this.abrirModalAjustarWallet(id, nombre, saldo, 'ingreso');
                });
            });
            tbody.querySelectorAll('button[data-wallet-sub]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.getAttribute('data-wallet-sub');
                    const nombre = btn.getAttribute('data-nombre');
                    const saldo = parseFloat(btn.getAttribute('data-saldo')) || 0;
                    this.abrirModalAjustarWallet(id, nombre, saldo, 'salida');
                });
            });

            // Renderizar cards para móvil
            if (cardsCont) {
                const self = this;
                cardsCont.innerHTML = tiendas.map(t => {
                    const saldo = parseFloat(t.saldo_actual) || 0;
                    const saldoClass = saldo >= 0 ? 'success' : 'danger';
                    return `
                        <div class="card-modal-item card-modal-purple">
                            <div class="card-modal-header">
                                <span class="card-modal-title"><i class="fas fa-store"></i> ${t.nombre_comercial}</span>
                                <span class="card-modal-badge ${saldoClass}">${formatMoney(saldo)}</span>
                            </div>
                            <div class="card-modal-body">
                                <div class="card-modal-row">
                                    <span class="card-modal-label">Correo:</span>
                                    <span class="card-modal-value">${t.correo || '-'}</span>
                                </div>
                            </div>
                            <div class="card-modal-actions">
                                <button class="btn btn-sm btn-success" data-wallet-card-add="${t.id}" data-nombre="${t.nombre_comercial}" data-saldo="${t.saldo_actual}">
                                    <i class="fas fa-plus"></i> Ingreso
                                </button>
                                <button class="btn btn-sm btn-danger" data-wallet-card-sub="${t.id}" data-nombre="${t.nombre_comercial}" data-saldo="${t.saldo_actual}">
                                    <i class="fas fa-minus"></i> Salida
                                </button>
                            </div>
                        </div>
                    `;
                }).join('');

                cardsCont.querySelectorAll('[data-wallet-card-add]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const id = btn.dataset.walletCardAdd;
                        const nombre = btn.dataset.nombre;
                        const saldo = parseFloat(btn.dataset.saldo) || 0;
                        self.abrirModalAjustarWallet(id, nombre, saldo, 'ingreso');
                    });
                });
                cardsCont.querySelectorAll('[data-wallet-card-sub]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const id = btn.dataset.walletCardSub;
                        const nombre = btn.dataset.nombre;
                        const saldo = parseFloat(btn.dataset.saldo) || 0;
                        self.abrirModalAjustarWallet(id, nombre, saldo, 'salida');
                    });
                });
            }
            
            // Cargar historial de ajustes
            await this.cargarHistorialAjustes();
        } catch (error) {
            console.error(' Error cargando saldos:', error);
            const tbody = document.getElementById('walletTabla');
            const cardsCont = document.getElementById('cardsWalletTiendasMobile');
            if (tbody) tbody.innerHTML = '<tr><td colspan="4" style="padding: 15px; text-align: center;">Error cargando saldos</td></tr>';
            if (cardsCont) cardsCont.innerHTML = '<div class="cards-modal-empty"><i class="fas fa-exclamation-triangle"></i><p>Error cargando saldos</p></div>';
        }
    }

    abrirModalAjustarWallet(tiendaId, nombreTienda, saldoActual, tipo) {
        const modal = document.getElementById('ajustarWalletModal');
        if (!modal) return;
        
        // Configurar campos
        document.getElementById('ajustarWalletTiendaId').value = tiendaId;
        document.getElementById('ajustarWalletTipo').value = tipo;
        document.getElementById('ajustarWalletTiendaNombre').textContent = nombreTienda;
        document.getElementById('ajustarWalletSaldoActual').textContent = `$${saldoActual.toLocaleString('es-CO')}`;
        document.getElementById('ajustarWalletMonto').value = '';
        document.getElementById('ajustarWalletMotivo').value = tipo === 'ingreso' ? 'Abono' : 'Descuento';
        document.getElementById('ajustarWalletDescripcion').value = '';
        
        // Configurar estilo segn tipo
        const header = document.getElementById('ajustarWalletHeader');
        const titulo = document.getElementById('ajustarWalletTitulo');
        if (tipo === 'ingreso') {
            header.style.background = 'linear-gradient(135deg, #22c55e, #16a34a)';
            titulo.textContent = 'Ingreso a Wallet';
        } else {
            header.style.background = 'linear-gradient(135deg, #ef4444, #dc2626)';
            titulo.textContent = 'Salida de Wallet';
        }
        
        // Configurar preview
        document.getElementById('previewSaldoActual').textContent = `$${saldoActual.toLocaleString('es-CO')}`;
        document.getElementById('previewOperacion').textContent = tipo === 'ingreso' ? '+ Ingreso:' : '- Salida:';
        document.getElementById('previewMonto').textContent = '$0';
        document.getElementById('previewMonto').style.color = tipo === 'ingreso' ? '#22c55e' : '#ef4444';
        document.getElementById('previewSaldoNuevo').textContent = `$${saldoActual.toLocaleString('es-CO')}`;
        
        // Guardar saldo actual para clculos
        this.ajusteWalletSaldoActual = saldoActual;
        this.ajusteWalletTipo = tipo;
        
        // Evento para actualizar preview
        const montoInput = document.getElementById('ajustarWalletMonto');
        montoInput.oninput = () => this.actualizarPreviewAjuste();
        
        modal.style.display = 'block';
    }
    
    actualizarPreviewAjuste() {
        const monto = parseFloat(document.getElementById('ajustarWalletMonto').value) || 0;
        const saldoActual = this.ajusteWalletSaldoActual || 0;
        const tipo = this.ajusteWalletTipo || 'ingreso';
        
        document.getElementById('previewMonto').textContent = `$${monto.toLocaleString('es-CO')}`;
        
        const saldoNuevo = tipo === 'ingreso' ? saldoActual + monto : saldoActual - monto;
        document.getElementById('previewSaldoNuevo').textContent = `$${saldoNuevo.toLocaleString('es-CO')}`;
        document.getElementById('previewSaldoNuevo').style.color = saldoNuevo >= 0 ? '#3b82f6' : '#ef4444';
    }
    
    cerrarModalAjustarWallet() {
        const modal = document.getElementById('ajustarWalletModal');
        if (modal) modal.style.display = 'none';
    }
    
    async confirmarAjustarWallet() {
        const tiendaId = document.getElementById('ajustarWalletTiendaId').value;
        const tipo = document.getElementById('ajustarWalletTipo').value;
        const monto = parseFloat(document.getElementById('ajustarWalletMonto').value);
        const motivo = document.getElementById('ajustarWalletMotivo').value.trim();
        const descripcion = document.getElementById('ajustarWalletDescripcion').value.trim();
        
        if (!monto || monto <= 0) {
            this.mostrarNotificacion('Ingrese un monto vlido', 'error');
            return;
        }
        if (!motivo) {
            this.mostrarNotificacion('Ingrese un motivo', 'error');
            return;
        }
        
        try {
            const response = await fetch('http://localhost:3000/api/wallet/movimiento', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify({
                    tienda_id: tiendaId,
                    tipo,
                    monto,
                    motivo,
                    descripcion: descripcion || `Ajuste manual por admin - ${motivo}`
                })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Error ajustando wallet');
            
            this.mostrarNotificacion(`Wallet ${tipo === 'ingreso' ? 'incrementada' : 'disminuida'} correctamente`, 'success');
            this.cerrarModalAjustarWallet();
            await this.cargarSaldosTiendas();
        } catch (error) {
            console.error(' Error ajustando wallet:', error);
            this.mostrarNotificacion(error.message || 'Error ajustando wallet', 'error');
        }
    }
    
    async cargarHistorialAjustes() {
        try {
            const response = await fetch('http://localhost:3000/api/wallet/historial-ajustes', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            
            if (!response.ok) {
                console.warn('No se pudo cargar historial de ajustes');
                return;
            }
            
            const data = await response.json();
            const ajustes = data.ajustes || [];
            // Guardar para exportar
            this.historialAjustesData = ajustes.map(a => ({
                fecha: a.fecha,
                tienda_nombre: a.nombre_tienda,
                tipo: a.tipo,
                monto: a.monto,
                motivo: a.motivo,
                descripcion: a.descripcion
            }));
            
            const tbody = document.getElementById('historialAjustesTabla');
            const cardsCont = document.getElementById('cardsHistorialAjustesMobile');
            if (!tbody) return;
            
            const formatMoney = (v) => `$${(parseFloat(v) || 0).toLocaleString('es-CO')}`;
            
            if (ajustes.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" class="text-center" style="color: #6b7280;">Sin ajustes manuales registrados</td></tr>';
                if (cardsCont) cardsCont.innerHTML = '<div class="cards-modal-empty"><i class="fas fa-history"></i><p>Sin ajustes manuales registrados</p></div>';
                return;
            }
            
            tbody.innerHTML = ajustes.map(a => {
                const fecha = new Date(a.fecha);
                const fechaStr = fecha.toLocaleDateString('es-CO') + ' ' + fecha.toLocaleTimeString('es-CO', {hour: '2-digit', minute: '2-digit'});
                const tipoClass = a.tipo === 'ingreso' ? 'color: #22c55e;' : 'color: #ef4444;';
                const tipoIcon = a.tipo === 'ingreso' ? '' : '';
                return `
                    <tr>
                        <td style="white-space: nowrap;">${fechaStr}</td>
                        <td>${a.nombre_tienda || 'N/A'}</td>
                        <td class="text-center"><span style="${tipoClass} font-weight: 600;">${tipoIcon} ${a.tipo.toUpperCase()}</span></td>
                        <td class="text-right" style="${tipoClass} font-weight: 600;">${formatMoney(a.monto)}</td>
                        <td>${a.motivo || '-'}</td>
                        <td style="font-size: 0.85rem; color: #6b7280;">${a.descripcion || '-'}</td>
                    </tr>
                `;
            }).join('');

            // Renderizar cards para móvil
            if (cardsCont) {
                cardsCont.innerHTML = ajustes.map(a => {
                    const fecha = new Date(a.fecha);
                    const fechaStr = fecha.toLocaleDateString('es-CO') + ' ' + fecha.toLocaleTimeString('es-CO', {hour: '2-digit', minute: '2-digit'});
                    const tipoClass = a.tipo === 'ingreso' ? 'success' : 'danger';
                    const colorClass = a.tipo === 'ingreso' ? 'card-modal-green' : 'card-modal-red';
                    return `
                        <div class="card-modal-item ${colorClass}">
                            <div class="card-modal-header">
                                <span class="card-modal-title"><i class="fas fa-${a.tipo === 'ingreso' ? 'arrow-up' : 'arrow-down'}"></i> ${a.tipo.toUpperCase()}</span>
                                <span class="card-modal-badge ${tipoClass}">${formatMoney(a.monto)}</span>
                            </div>
                            <div class="card-modal-body">
                                <div class="card-modal-row">
                                    <span class="card-modal-label">Fecha:</span>
                                    <span class="card-modal-value">${fechaStr}</span>
                                </div>
                                <div class="card-modal-row">
                                    <span class="card-modal-label">Tienda:</span>
                                    <span class="card-modal-value">${a.nombre_tienda || 'N/A'}</span>
                                </div>
                                <div class="card-modal-row">
                                    <span class="card-modal-label">Motivo:</span>
                                    <span class="card-modal-value">${a.motivo || '-'}</span>
                                </div>
                                ${a.descripcion ? `
                                <div class="card-modal-row">
                                    <span class="card-modal-label">Descripción:</span>
                                    <span class="card-modal-value">${a.descripcion}</span>
                                </div>
                                ` : ''}
                            </div>
                        </div>
                    `;
                }).join('');
            }
        } catch (error) {
            console.error(' Error cargando historial de ajustes:', error);
        }
    }

    async ajustarWalletTienda(tiendaId, tipo) {
        // Mtodo legacy - ahora usa el modal
        const tienda = this.tiendasWallet?.find(t => t.id == tiendaId);
        if (tienda) {
            this.abrirModalAjustarWallet(tiendaId, tienda.nombre_comercial, tienda.saldo_actual, tipo);
        }
    }

    async cargarWalletAdmin() {
        try {
            const response = await fetch('http://localhost:3000/api/wallet/admin/estado', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            if (!response.ok) throw new Error('Error cargando wallet admin');
            const data = await response.json();

            const saldoEl = document.getElementById('adminWalletSaldo');
            const tbody = document.getElementById('adminWalletTabla');
            const cardsCont = document.getElementById('cardsWalletAdminMobile');
            const formatMoney = (v) => `$${(parseFloat(v) || 0).toLocaleString('es-CO')}`;

            if (saldoEl) saldoEl.textContent = formatMoney(data.saldo || 0);

            const movimientos = data.movimientos || [];
            // Guardar para exportar
            this.walletAdminData = movimientos;
            
            if (tbody) {
                if (movimientos.length === 0) {
                    tbody.innerHTML = '<tr><td colspan="5" class="text-center">Sin movimientos</td></tr>';
                } else {
                    tbody.innerHTML = movimientos.map(m => `
                        <tr>
                            <td>${this.formatearFechaColombia(m.fecha)}</td>
                            <td>${(m.tipo || '').toUpperCase()}</td>
                            <td class="text-right">${formatMoney(m.monto)}</td>
                            <td>${m.motivo || ''}</td>
                            <td class="text-right">${formatMoney(m.saldo_nuevo)}</td>
                        </tr>
                    `).join('');
                }
            }

            // Renderizar cards para móvil
            if (cardsCont) {
                if (movimientos.length === 0) {
                    cardsCont.innerHTML = '<div class="cards-modal-empty"><i class="fas fa-wallet"></i><p>Sin movimientos</p></div>';
                } else {
                    cardsCont.innerHTML = movimientos.map(m => {
                        const tipoClass = (m.tipo || '').toLowerCase() === 'ingreso' ? 'success' : 'danger';
                        return `
                            <div class="card-modal-item card-modal-green">
                                <div class="card-modal-header">
                                    <span class="card-modal-title"><i class="fas fa-exchange-alt"></i> ${(m.tipo || '').toUpperCase()}</span>
                                    <span class="card-modal-badge ${tipoClass}">${formatMoney(m.monto)}</span>
                                </div>
                                <div class="card-modal-body">
                                    <div class="card-modal-row">
                                        <span class="card-modal-label">Fecha:</span>
                                        <span class="card-modal-value">${this.formatearFechaColombia(m.fecha)}</span>
                                    </div>
                                    <div class="card-modal-row">
                                        <span class="card-modal-label">Motivo:</span>
                                        <span class="card-modal-value">${m.motivo || '-'}</span>
                                    </div>
                                    <div class="card-modal-row">
                                        <span class="card-modal-label">Saldo Nuevo:</span>
                                        <span class="card-modal-value">${formatMoney(m.saldo_nuevo)}</span>
                                    </div>
                                </div>
                            </div>
                        `;
                    }).join('');
                }
            }
        } catch (error) {
            console.error(' Error cargando wallet admin:', error);
            const tbody = document.getElementById('adminWalletTabla');
            const cardsCont = document.getElementById('cardsWalletAdminMobile');
            if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="text-center">Error cargando wallet admin</td></tr>';
            if (cardsCont) cardsCont.innerHTML = '<div class="cards-modal-empty"><i class="fas fa-exclamation-triangle"></i><p>Error cargando wallet admin</p></div>';
        }
    }
    
    // ===== EXPORTAR WALLET A EXCEL =====
    exportarWalletAdmin() {
        if (!this.walletAdminData || this.walletAdminData.length === 0) {
            this.mostrarNotificacion('No hay datos para exportar', 'warning');
            return;
        }
        
        const datos = this.walletAdminData.map(m => ({
            'Fecha': this.formatearFechaColombia(m.fecha),
            'Tipo': (m.tipo || '').toUpperCase(),
            'Monto': parseFloat(m.monto) || 0,
            'Motivo': m.motivo || '',
            'Saldo': parseFloat(m.saldo_nuevo) || 0
        }));
        
        this.exportarTablaExcel(datos, 'Wallet_Admin');
    }
    
    exportarWalletTiendas() {
        if (!this.tiendasWallet || this.tiendasWallet.length === 0) {
            this.mostrarNotificacion('No hay datos para exportar', 'warning');
            return;
        }
        
        const datos = this.tiendasWallet.map(t => ({
            'Tienda': t.nombre_comercial || '',
            'Correo': t.correo || '',
            'Saldo': parseFloat(t.saldo_actual) || 0
        }));
        
        this.exportarTablaExcel(datos, 'Wallet_Tiendas');
    }
    
    exportarHistorialAjustes() {
        if (!this.historialAjustesData || this.historialAjustesData.length === 0) {
            this.mostrarNotificacion('No hay datos para exportar', 'warning');
            return;
        }
        
        const datos = this.historialAjustesData.map(h => ({
            'Fecha': this.formatearFechaColombia(h.fecha),
            'Tienda': h.tienda_nombre || '',
            'Tipo': (h.tipo || '').toUpperCase(),
            'Monto': parseFloat(h.monto) || 0,
            'Motivo': h.motivo || '',
            'Descripcin': h.descripcion || ''
        }));
        
        this.exportarTablaExcel(datos, 'Historial_Ajustes');
    }
    
    exportarTablaExcel(datos, nombreArchivo) {
        try {
            const ws = XLSX.utils.json_to_sheet(datos);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Datos');
            
            // Ajustar anchos de columna
            const colWidths = Object.keys(datos[0] || {}).map(key => ({ wch: Math.max(key.length, 15) }));
            ws['!cols'] = colWidths;
            
            XLSX.writeFile(wb, `${nombreArchivo}_${new Date().toISOString().split('T')[0]}.xlsx`);
            this.mostrarNotificacion('Excel exportado correctamente', 'success');
        } catch (error) {
            console.error('Error exportando Excel:', error);
            this.mostrarNotificacion('Error al exportar Excel', 'error');
        }
    }

    async ajustarWalletAdmin(tipo) {
        const monto = prompt('Monto:');
        if (!monto) return;
        const motivo = prompt('Motivo:', tipo === 'ingreso' ? 'Ingreso admin' : 'Salida admin') || '';
        const descripcion = prompt('Descripcin:', '') || '';

        try {
            const response = await fetch('http://localhost:3000/api/wallet/admin/movimiento', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify({
                    tipo,
                    monto: parseFloat(monto),
                    motivo,
                    descripcion
                })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Error ajustando wallet admin');
            this.mostrarNotificacion('Wallet admin actualizada', 'success');
            await this.cargarWalletAdmin();
        } catch (error) {
            console.error(' Error ajustando wallet admin:', error);
            this.mostrarNotificacion(error.message || 'Error ajustando wallet admin', 'error');
        }
    }

    // Verificar autenticacin
    verificarAutenticacion() {
        const sesion = this.obtenerSesionActual();
        if (!sesion) {
            window.location.href = 'index.html';
            return false;
        }
        
        // Verificar si la sesin no ha expirado (24 horas)
        const tiempoActual = new Date().getTime();
        if (tiempoActual - sesion.timestamp > 24 * 60 * 60 * 1000) {
            localStorage.removeItem('sesionActual');
            window.location.href = 'index.html';
            return false;
        }
        
        return true;
    }
    
    // Obtener sesin actual
    obtenerSesionActual() {
        const sesion = localStorage.getItem('sesionActual');
        if (sesion) {
            try {
                const sesionData = JSON.parse(sesion);
                const token = localStorage.getItem('token') || '';

                if (token) {
                    const tokenData = this.obtenerDatosToken(token);
                    if (tokenData) {
                        sesionData.ciudad = sesionData.ciudad || sesionData.usuario?.ciudad || tokenData.ciudad || '';
                        sesionData.esAdmin = typeof sesionData.esAdmin === 'boolean'
                            ? sesionData.esAdmin
                            : (tokenData.esAdmin === true || tokenData.es_admin === true);
                        sesionData.tipo = sesionData.tipo || tokenData.tipo;

                        if (!sesionData.usuario) {
                            sesionData.usuario = {
                                email: sesionData.email || tokenData.email || '',
                                nombre: sesionData.nombre || tokenData.nombre || '',
                                ciudad: sesionData.ciudad
                            };
                        } else if (!sesionData.usuario.ciudad) {
                            sesionData.usuario.ciudad = sesionData.ciudad || tokenData.ciudad || '';
                        }
                    }
                }

                localStorage.setItem('sesionActual', JSON.stringify(sesionData));
                return sesionData;
            } catch (error) {
                return null;
            }
        }
        return null;
    }

    // Decodificar payload del JWT para completar datos de sesion
    obtenerDatosToken(token) {
        try {
            const payload = token.split('.')[1];
            if (!payload) return null;
            const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
            const json = decodeURIComponent(atob(base64).split('').map((c) => {
                return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
            }).join(''));
            return JSON.parse(json);
        } catch (error) {
            return null;
        }
    }
    
    // Configurar interfaz segn tipo de usuario
    configurarInterfazUsuario() {
        const sesion = this.sesionActual;
        
        // Mostrar informacin del usuario
        this.mostrarInfoUsuario(sesion);
        
        // Si no es admin, aplicar restricciones
        if (!sesion.esAdmin) {
            this.restringirAccesoCiudad(sesion.ciudad);
            this.ocultarBotonesParaUsuarios();
        }
        
        // Configurar opciones de exportacin ahora que sesionActual est inicializada
        if (typeof configurarOpcionesExport === 'function') {
            configurarOpcionesExport();
        }

        // Configurar todos los event listeners para CSP compliance
        setTimeout(() => {
            configurarEventListeners();
        }, 100);
    }
    
    // Ocultar botones para usuarios no admin
    ocultarBotonesParaUsuarios() {
        // Ocultar botones de la barra superior usando los IDs correctos
        const botonesAOcultar = [
            '#btnMostrarFormulario',           // Nuevo Pedido
            '#btnMostrarImportar',             // Importar
            '#btnMostrarImportarActualizaciones', // Importar Actualizaciones
            '#btnMostrarLiquidacion',          // Liquidacin
            '#btnMostrarPagos',                // Pagos
            '#btnMostrarWallet',               // Wallet
            '#btnMostrarRetiros',              // Retiros
            '#btnMostrarAnulaciones',          // Anulaciones
            '#btnMostrarProductosAdmin',       // Productos
            '#btnMostrarConfiguracion',        // Configuracin
            '#btnExportarTodasBodegas'         // Exportar todas las bodegas
        ];
        
        botonesAOcultar.forEach(selector => {
            const boton = document.querySelector(selector);
            if (boton) {
                boton.style.display = 'none';
            }
        });
    }
    
    // Mostrar informacin del usuario logueado
    mostrarInfoUsuario(sesion) {
        const header = document.querySelector('.header');
        if (header) {
            // Determinar el nombre a mostrar
            let nombreUsuario = 'Usuario';
            let bodegaInfo = '';
            
            if (sesion.usuario) {
                nombreUsuario = sesion.usuario.nombre || sesion.usuario.email || 'Usuario';
                bodegaInfo = sesion.usuario.ciudad ? ` - ${sesion.usuario.ciudad.charAt(0).toUpperCase() + sesion.usuario.ciudad.slice(1)}` : '';
            } else if (sesion.ciudad) {
                bodegaInfo = ` - ${sesion.ciudad.charAt(0).toUpperCase() + sesion.ciudad.slice(1)}`;
            }
            
            const userInfo = document.createElement('div');
            userInfo.className = 'user-info';
            userInfo.style.cssText = 'display: flex; align-items: center; gap: 0.75rem; margin-left: auto;';
            userInfo.innerHTML = `
                <div class="user-details" style="display: flex; align-items: center; gap: 0.4rem; background: white; padding: 6px 12px; border-radius: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); color: #2d3436; font-size: 0.8rem; font-weight: 500;">
                    <i class="fas fa-user-circle" style="font-size: 1rem; color: #3b82f6;"></i>
                    <span>${nombreUsuario}${bodegaInfo}</span>
                    ${sesion.esAdmin ? '<span style="background: linear-gradient(135deg, #3b82f6, #1e40af); color: white; padding: 3px 8px; border-radius: 10px; font-size: 0.65rem; font-weight: bold; margin-left: 0.3rem;">ADMIN</span>' : ''}
                </div>
                <button id="btnCerrarSesion" style="background: linear-gradient(135deg, #e74c3c, #c0392b); border: none; color: white; padding: 6px 12px; border-radius: 18px; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; font-weight: 500; font-size: 0.75rem; box-shadow: 0 2px 8px rgba(231, 76, 60, 0.3);">
                    <i class="fas fa-sign-out-alt" style="font-size: 0.7rem;"></i>
                    Salir
                </button>
            `;
            header.appendChild(userInfo);
            
            // Agregar event listener al botn de cerrar sesin
            const btnCerrarSesion = document.getElementById('btnCerrarSesion');
            if (btnCerrarSesion) {
                btnCerrarSesion.addEventListener('click', cerrarSesion);
            }
        }
    }
    
    // Restringir acceso solo a la ciudad del usuario
    restringirAccesoCiudad(ciudadPermitida) {
        // Ocultar botn de configuracin para usuarios no admin
        const configBtn = document.querySelector('[data-action="configuracion"]');
        if (configBtn) {
            configBtn.style.display = 'none';
        }
        
        // Las pestaas se manejan en ocultarPestaasOtrasCiudades()
        const ciudadNormalizada = this.normalizarIdBodega(ciudadPermitida);
        this.bodegaActual = ciudadNormalizada;
        this.cambiarBodega(ciudadNormalizada);
    }
    
    // Ocultar pestaas de otras ciudades para usuarios no admin
    ocultarPestaasOtrasCiudades() {
        const sesion = this.sesionActual;
        console.log(' Configurando pestaas - Sesin:', sesion);
        console.log(' Es Admin:', sesion.esAdmin);
        
        const tabs = document.querySelectorAll('.tab-btn');
        console.log(' Pestaas encontradas:', tabs.length);
        
        // Si es admin, mostrar todas las pestaas
        if (sesion.esAdmin) {
            console.log(' Usuario admin - Mostrando todas las pestaas');
            tabs.forEach((tab, index) => {
                console.log(` Autorizando pestaa ${index + 1}:`, tab.dataset.bodega);
                tab.classList.add('authorized');
                tab.style.display = '';
            });
            return;
        }
        
        // Si no es admin, mostrar solo su ciudad
        const ciudadPermitida = this.normalizarIdBodega(sesion.ciudad || sesion.usuario?.ciudad || '');
        console.log(' Usuario de ciudad:', ciudadPermitida);
        if (!ciudadPermitida) {
            console.warn(' Usuario sin ciudad asignada, ocultando todas las pestanas');
        }
        
        tabs.forEach(tab => {
            const ciudadTab = tab.dataset.bodega;
            console.log(` Revisando pestaa: ${ciudadTab} vs ${ciudadPermitida}`);
            
            if (ciudadTab === ciudadPermitida) {
                console.log(` Autorizando pestaa: ${ciudadTab}`);
                tab.classList.add('authorized');
                tab.classList.add('active');
                tab.style.display = '';
                // Establecer esta ciudad como activa
                this.bodegaActual = ciudadPermitida;
            } else {
                console.log(` No autorizar pestaa: ${ciudadTab}`);
                tab.classList.remove('authorized');
                tab.style.display = 'none';
            }
        });
        
        // Asegurar que cambiarBodega se ejecute para la ciudad correcta
        if (ciudadPermitida) {
            this.cambiarBodega(ciudadPermitida);
        }
    }

    // Cargar pedidos desde localStorage - Empezar limpio
    async cargarPedidos() {
        if (this.cargandoPedidos) {
            console.log(' Carga de pedidos en progreso, evitando duplicacin');
            return;
        }
        this.cargandoPedidos = true;
        try {
            // Inicializar vaco - no cargar datos previos del localStorage
            this.pedidosPorBodega = {};
            
            // Solo inicializar bodegas que existan dinmicamente
            this.bodegas.forEach(bodega => {
                this.pedidosPorBodega[bodega] = [];
            });

            // Intentar cargar pedidos desde la base de datos
            const response = await fetch('http://localhost:3000/api/pedidos', {
                headers: {
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                }
            });

            if (response.ok) {
                const pedidosDB = await response.json();
                console.log(' Cargando pedidos desde la base de datos:', pedidosDB.length);
                
                // Organizar pedidos por BODEGA (no por ciudad)
                pedidosDB.forEach(pedido => {
                    // Usar bodega_nombre en lugar de ciudad_nombre para agrupar
                    const bodega = pedido.bodega_nombre ? pedido.bodega_nombre.toLowerCase() : 'sin-asignar';
                    const bodegaNormalizada = bodega.normalize('NFD')
                        .replace(/[\u0300-\u036f]/g, '') // Quitar acentos
                        .replace(/\s+/g, '-') // Espacios por guiones
                        .replace(/[^a-z0-9-]/g, ''); // Solo letras, nmeros y guiones
                    
                    if (!this.pedidosPorBodega[bodegaNormalizada]) {
                        this.pedidosPorBodega[bodegaNormalizada] = [];
                    }
                    
                    this.pedidosPorBodega[bodegaNormalizada].push({
                        id: pedido.id,
                        guia: pedido.guia,
                        cliente: pedido.cliente,
                        direccion: pedido.direccion,
                        telefono: pedido.celular, // Mapear celular -> telefono
                        celular: pedido.celular, // Mantener celular tambin
                        tiendaNombre: pedido.tienda_nombre || '',
                        tiendaId: pedido.tienda_id || null,
                        tiendaCedula: pedido.tienda_cedula || '',
                        valor: pedido.recaudo, // Mapear recaudo -> valor  
                        recaudo: pedido.recaudo, // Mantener recaudo tambin
                        observaciones: pedido.producto || '', // Mapear producto -> observaciones
                        producto: pedido.producto || '', // Mantener producto tambin
                        estado: pedido.estado || 'pendiente',
                        fechaCreacion: pedido.fecha_subida,
                        fechaHoraSubida: pedido.fecha_subida,
                        ciudad: pedido.ciudad_nombre || '', // Ciudad real del pedido
                        bodega: bodegaNormalizada, // Bodega asignada
                        //  CAMPOS DE FECHAS - pasar tal como vienen de BD
                        fechaCambioEstado: pedido.fecha_cambio_estado,
                        fechaEntrega: pedido.fecha_entrega,
                        fechaReparto: pedido.fecha_reparto,
                        programacion: pedido.programacion,
                        // Cargar novedades desde BD si existen
                        novedades: pedido.novedades_bd && pedido.novedades_bd.length > 0 
                            ? pedido.novedades_bd.map(n => ({
                                novedad: n.novedad || '',
                                solucion: n.solucion || '',
                                fechaNovedad: n.fecha_novedad || '',
                                fechaSolucion: n.fecha_solucion || '',
                                numeroNovedad: n.numero_novedad
                            }))
                            : [
                                { novedad: '', solucion: '', fechaNovedad: '', fechaSolucion: '' },
                                { novedad: '', solucion: '', fechaNovedad: '', fechaSolucion: '' },
                                { novedad: '', solucion: '', fechaNovedad: '', fechaSolucion: '' }
                            ],
                        valorDomicilio: pedido.valor_domicilio || 0,
                        totalPagar: pedido.total_pagar || 0,
                        colorTag: null,
                        usuario_id: pedido.usuario_id,
                        // Campos de mensajero para mostrar en la tabla
                        mensajero_id: pedido.mensajero_id || null,
                        mensajero_nombre: pedido.mensajero_nombre || null
                    });
                });
                
                console.log(' Pedidos cargados por bodega:', Object.keys(this.pedidosPorBodega).map(k => `${k}: ${this.pedidosPorBodega[k].length}`));
            }
            
            // Guardar estado (solo en localStorage, no sincronizar de vuelta)
            this.guardarPedidos(false);
            
            // Reiniciar paginacin
            this.paginaActual = 1;
            
            console.log(' Sistema iniciado - datos cargados desde BD');
        } catch (error) {
            console.warn(' No se pudieron cargar pedidos desde BD:', error);
        } finally {
            this.cargandoPedidos = false;
        }
    }

    // Guardar pedidos en localStorage - datos compartidos globalmente
    guardarPedidos(sincronizarDB = true) {
        localStorage.setItem('pedidosPorBodega', JSON.stringify(this.pedidosPorBodega));
        // Tambin sincronizar con la base de datos si se especifica
        if (sincronizarDB) {
            this.sincronizarPedidosConDB();
        }
    }

    // Sincronizar pedidos con la base de datos
    async sincronizarPedidosConDB() {
        try {
            // Obtener todos los pedidos de todas las bodegas
            const todosPedidos = [];
            const novedadesASincronizar = [];
            
            for (const bodega in this.pedidosPorBodega) {
                const pedidosBodega = this.pedidosPorBodega[bodega];
                pedidosBodega.forEach(pedido => {
                    // Obtener la ltima novedad si existe (para compatibilidad)
                    const ultimaNovedad = pedido.novedades && pedido.novedades.length > 0 
                        ? (pedido.novedades.find(n => n.novedad && n.novedad.trim() !== '')?.novedad || null)
                        : null;
                    
                    todosPedidos.push({
                        id: pedido.id,
                        guia: pedido.guia,
                        cliente: pedido.cliente,
                        direccion: pedido.direccion,
                        telefono: pedido.celular, // Mapear celular del objeto pedido
                        valor: pedido.recaudo, // Mapear recaudo del objeto pedido
                        valor_domicilio: pedido.valorDomicilio, // Incluir valor domicilio
                        total_pagar: pedido.totalPagar, // Incluir total calculado
                        producto: pedido.producto, // Producto del pedido
                        observaciones: '', // Observaciones adicionales (separado de producto)
                        estado: pedido.estado,
                        fecha_cambio_estado: pedido.fechaCambioEstado, // Incluir fecha de cambio de estado
                        programacion: pedido.programacion, // Incluir programacin
                        fecha_reparto: pedido.fechaReparto, // Incluir fecha de reparto
                        color_tag: pedido.colorTag, // Incluir color tag
                        fecha_entrega: pedido.fechaEntrega, // Incluir fecha de entrega
                        usuario_id: pedido.usuario_id, // Incluir el ID del usuario
                        ciudad: bodega,
                        novedad: ultimaNovedad // Incluir la ltima novedad
                    });
                    
                    // Preparar novedades para sincronizar
                    if (pedido.novedades && pedido.novedades.length > 0 && pedido.estado !== 'entregada' && pedido.estado !== 'pagado') {
                        const novedadesConContenido = pedido.novedades.filter(n => n.novedad && n.novedad.trim() !== '');
                        if (novedadesConContenido.length > 0) {
                            novedadesASincronizar.push({
                                pedido_id: pedido.guia || pedido.id,
                                novedades: novedadesConContenido.map((n, index) => ({
                                    numero: n.numero || index + 1,
                                    novedad: n.novedad,
                                    solucion: n.solucion || '',
                                    fechaNovedad: n.fechaNovedad || n.fecha || null,
                                    fechaSolucion: n.fechaSolucion || null
                                })),
                                usuario_id: pedido.usuario_id
                            });
                        }
                    }
                });
            }

            // Enviar pedidos al backend
            if (todosPedidos.length > 0) {
                console.log(' Enviando pedidos a sincronizar:', todosPedidos.length);
                const response = await fetch('http://localhost:3000/api/pedidos/sincronizar', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                    },
                    body: JSON.stringify(todosPedidos)
                });

                if (response.ok) {
                    console.log(' Pedidos sincronizados con la base de datos');
                } else {
                    console.warn(' Error al sincronizar pedidos:', response.status);
                }
            }
            
            // Sincronizar novedades separadamente
            for (const novedadData of novedadesASincronizar) {
                try {
                    const response = await fetch('http://localhost:3000/api/novedades/sincronizar', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                        },
                        body: JSON.stringify(novedadData)
                    });
                    
                    if (response.ok) {
                        console.log(` Novedades sincronizadas para pedido ${novedadData.pedido_id}`);
                    }
                } catch (err) {
                    console.warn(` Error sincronizando novedades para ${novedadData.pedido_id}:`, err);
                }
            }
        } catch (error) {
            console.warn(' Error al sincronizar con BD:', error);
        }
    }

    // Sincronizar novedades de un pedido especfico con la BD
    async sincronizarNovedadesConBD(pedidoId, novedades) {
        if (!novedades || !Array.isArray(novedades)) return;
        
        // Filtrar solo novedades con contenido
        const novedadesConContenido = novedades
            .map((n, index) => ({
                numero: index + 1,
                novedad: n.novedad || '',
                solucion: n.solucion || '',
                fechaNovedad: n.fechaNovedad || n.fecha || null,
                fechaSolucion: n.fechaSolucion || null
            }))
            .filter(n => n.novedad.trim() !== '');
        
        if (novedadesConContenido.length === 0) return;
        
        try {
            const response = await fetch('http://localhost:3000/api/novedades/sincronizar', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify({
                    pedido_id: pedidoId,
                    novedades: novedadesConContenido,
                    usuario_id: this.sesionActual?.usuario?.id || null
                })
            });
            
            if (response.ok) {
                console.log(` Novedades sincronizadas para pedido ${pedidoId}`);
            } else {
                console.warn(` Error sincronizando novedades:`, await response.text());
            }
        } catch (error) {
            console.warn(` Error sincronizando novedades para ${pedidoId}:`, error);
        }
    }

    // Actualizar un pedido especfico en BD (para registrar historial de estados)
    async actualizarPedidoEnBD(pedidoId, pedido) {
        try {
            const payload = {
                guia: pedido.guia,
                cliente: pedido.cliente,
                celular: pedido.celular,
                direccion: pedido.direccion,
                producto: pedido.producto || '',
                recaudo: pedido.recaudo || 0,
                valor_domicilio: pedido.valorDomicilio || 0,
                total_pagar: pedido.totalPagar || 0,
                programacion: pedido.programacion || null,
                color_tag: pedido.colorTag || 'ninguno',
                observaciones: pedido.observaciones || null,
                estado: pedido.estado
            };

            const response = await fetch(`http://localhost:3000/api/pedidos/${pedidoId}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify(payload)
            });

            if (!response.ok) {
                const errorText = await response.text();
                console.warn(' Error actualizando pedido en BD:', errorText);
            }
        } catch (error) {
            console.warn(' Error en actualizacin de pedido en BD:', error);
        }
    }

    // Buscar pedido por gua en todas las bodegas
    buscarPedidoPorGuia(guia) {
        for (const bodega in this.pedidosPorBodega) {
            const pedido = this.pedidosPorBodega[bodega].find(p => p.guia === guia);
            if (pedido) {
                return pedido;
            }
        }
        return null;
    }

    // Buscar pedido por ID en todas las bodegas
    buscarPedidoPorId(pedidoId) {
        for (const bodega in this.pedidosPorBodega) {
            const pedido = this.pedidosPorBodega[bodega].find(p => p.id === pedidoId);
            if (pedido) {
                return pedido;
            }
        }
        return null;
    }

    // Actualizar estado de un pedido por ID
    actualizarEstadoPedido(pedidoId, nuevoEstado, fechaPersonalizada = null) {
        for (const bodega in this.pedidosPorBodega) {
            const pedido = this.pedidosPorBodega[bodega].find(p => p.id === pedidoId);
            if (pedido) {
                // Registrar cambio de estado
                let timestamp;
                
                if (fechaPersonalizada) {
                    // Intentar convertir la fecha personalizada a formato ISO
                    try {
                        // Soportar varios formatos de fecha
                        let fechaObj;
                        
                        if (fechaPersonalizada.includes('/')) {
                            // Formato DD/MM/YYYY o MM/DD/YYYY o YYYY/MM/DD
                            const partes = fechaPersonalizada.split('/');
                            if (partes.length === 3) {
                                // Asumir DD/MM/YYYY
                                if (partes[2].length === 4) {
                                    fechaObj = new Date(`${partes[2]}-${partes[1].padStart(2, '0')}-${partes[0].padStart(2, '0')}T12:00:00`);
                                } else {
                                    fechaObj = new Date(fechaPersonalizada);
                                }
                            }
                        } else if (fechaPersonalizada.includes('-')) {
                            // Formato YYYY-MM-DD
                            fechaObj = new Date(fechaPersonalizada + 'T12:00:00');
                        } else {
                            fechaObj = new Date(fechaPersonalizada);
                        }
                        
                        if (!isNaN(fechaObj.getTime())) {
                            timestamp = fechaObj.toISOString();
                        } else {
                            console.warn(`Fecha personalizada invlida: ${fechaPersonalizada}, usando fecha actual`);
                            timestamp = this.obtenerFechaActualColombia();
                        }
                    } catch (error) {
                        console.warn(`Error procesando fecha personalizada: ${fechaPersonalizada}, usando fecha actual`);
                        timestamp = this.obtenerFechaActualColombia();
                    }
                } else {
                    timestamp = this.obtenerFechaActualColombia();
                }
                
                if (!pedido.cambiosEstado) {
                    pedido.cambiosEstado = [];
                }
                
                pedido.cambiosEstado.push({
                    estadoAnterior: pedido.estado,
                    estadoNuevo: nuevoEstado,
                    fecha: timestamp
                });
                
                // Tambin actualizar historialEstados para la vista detallada
                if (!pedido.historialEstados) {
                    pedido.historialEstados = [];
                }
                
                pedido.historialEstados.push({
                    estado: nuevoEstado,
                    fecha: timestamp,
                    usuario: fechaPersonalizada ? 'Importacin con fecha' : 'Importacin'
                });
                
                // Actualizar estado
                pedido.estado = nuevoEstado;
                
                // Establecer fechaCambioEstado con la misma fecha que se usa en el historial
                pedido.fechaCambioEstado = timestamp;
                
                // Guardar fecha de entrega si el estado es 'entregada'
                if (nuevoEstado === 'entregada') {
                    pedido.fechaEntrega = timestamp; // Esta usa la fecha personalizada si existe
                    console.log(`Fecha de entrega guardada para ${pedidoId}: ${timestamp}`);
                }
                
                // Actualizar fecha de reparto si es necesario
                if (nuevoEstado === 'reparto' && !pedido.fechaReparto) {
                    const fechaReparto = fechaPersonalizada ? new Date(timestamp) : new Date();
                    const year = fechaReparto.getFullYear();
                    const month = String(fechaReparto.getMonth() + 1).padStart(2, '0');
                    const day = String(fechaReparto.getDate()).padStart(2, '0');
                    const hours = String(fechaReparto.getHours()).padStart(2, '0');
                    const minutes = String(fechaReparto.getMinutes()).padStart(2, '0');
                    pedido.fechaReparto = `${year}-${month}-${day}T${hours}:${minutes}`;
                }
                
                this.guardarPedidos();
                return true;
            }
        }
        return false;
    }

    // Agregar novedad a un pedido por ID
    agregarNovedadAPedido(pedidoId, textoNovedad, fechaPersonalizada = null) {
        for (const bodega in this.pedidosPorBodega) {
            const pedido = this.pedidosPorBodega[bodega].find(p => p.id === pedidoId);
            if (pedido) {
                if (!pedido.novedades) {
                    pedido.novedades = [];
                }

                let timestamp;
                
                if (fechaPersonalizada) {
                    // Intentar convertir la fecha personalizada a formato ISO
                    try {
                        // Soportar varios formatos de fecha
                        let fechaObj;
                        
                        if (fechaPersonalizada.includes('/')) {
                            // Formato DD/MM/YYYY o MM/DD/YYYY o YYYY/MM/DD
                            const partes = fechaPersonalizada.split('/');
                            if (partes.length === 3) {
                                // Asumir DD/MM/YYYY
                                if (partes[2].length === 4) {
                                    fechaObj = new Date(`${partes[2]}-${partes[1].padStart(2, '0')}-${partes[0].padStart(2, '0')}T12:00:00`);
                                } else {
                                    fechaObj = new Date(fechaPersonalizada);
                                }
                            }
                        } else if (fechaPersonalizada.includes('-')) {
                            // Formato YYYY-MM-DD
                            fechaObj = new Date(fechaPersonalizada + 'T12:00:00');
                        } else {
                            fechaObj = new Date(fechaPersonalizada);
                        }
                        
                        if (!isNaN(fechaObj.getTime())) {
                            timestamp = fechaObj.toISOString();
                        } else {
                            console.warn(`Fecha personalizada invlida: ${fechaPersonalizada}, usando fecha actual`);
                            timestamp = new Date().toISOString();
                        }
                    } catch (error) {
                        console.warn(`Error procesando fecha personalizada: ${fechaPersonalizada}, usando fecha actual`);
                        timestamp = new Date().toISOString();
                    }
                } else {
                    timestamp = new Date().toISOString();
                }
                
                // Buscar el siguiente slot disponible para novedad
                let slotDisponible = 1;
                for (let i = 1; i <= 5; i++) {
                    const novedadExistente = pedido.novedades.find(n => n.numero === i);
                    if (!novedadExistente || !novedadExistente.novedad || novedadExistente.novedad.trim() === '') {
                        slotDisponible = i;
                        break;
                    }
                }

                // Buscar si ya existe una entrada para este nmero de novedad
                let entradaNovedad = pedido.novedades.find(n => n.numero === slotDisponible);
                
                if (!entradaNovedad) {
                    // Crear nueva entrada
                    entradaNovedad = {
                        numero: slotDisponible,
                        novedad: textoNovedad,
                        fechaNovedad: timestamp,
                        solucion: '',
                        fechaSolucion: null
                    };
                    pedido.novedades.push(entradaNovedad);
                } else {
                    // Actualizar entrada existente
                    entradaNovedad.novedad = textoNovedad;
                    entradaNovedad.fechaNovedad = timestamp;
                }

                this.guardarPedidos();
                return true;
            }
        }
        return false;
    }

    // Funcin temporal para eliminar pedidos especficos
    eliminarPedidosEspecificos() {
        const pedidosAEliminar = ['PED-001', 'PED-002', 'PED-003'];
        
        // Buscar y eliminar en todas las bodegas
        this.bodegas.forEach(bodega => {
            if (this.pedidosPorBodega[bodega]) {
                this.pedidosPorBodega[bodega] = this.pedidosPorBodega[bodega].filter(pedido => 
                    !pedidosAEliminar.includes(pedido.id)
                );
            }
        });
        
        this.guardarPedidos();
        this.actualizarEstadisticas();
        this.renderizarTabla();
        console.log('Pedidos PED-001, PED-002, PED-003 eliminados');
    }

    // Generar ID nico para pedido por bodega
    generarIdPedido() {
        const pedidosBodega = this.obtenerPedidosBodegaActual();
        const numerosPedidos = pedidosBodega
            .map(p => parseInt(p.id.split('-')[1]))
            .filter(n => !isNaN(n))
            .sort((a, b) => b - a);
        
        const siguienteNumero = numerosPedidos.length > 0 ? numerosPedidos[0] + 1 : 1;
        
        // Usar la bodega actual real, no "admin" 
        const bodegaParaId = this.bodegaActual;
        const prefijo = bodegaParaId.toUpperCase().substring(0, 3);
        return `${prefijo}-${siguienteNumero.toString().padStart(3, '0')}`;
    }

    // Obtener pedidos de la bodega actual
    obtenerPedidosBodegaActual() {
        // Si est en dashboard, retornar array vaco (dashboard usa su propia lgica)
        if (this.bodegaActual === 'dashboard' || this.dashboardActivo) {
            console.log(' DEBUG: En dashboard, retornando array vaco para tabla');
            return [];
        }
        
        console.log(' DEBUG: obtenerPedidosBodegaActual');
        console.log(' DEBUG: bodegaActual:', this.bodegaActual);
        
        // Si es admin, mostrar todos los pedidos de la bodega actual
        if (this.sesionActual.esAdmin) {
            const pedidos = this.pedidosPorBodega[this.bodegaActual] || [];
            console.log(' DEBUG: Usuario admin, pedidos encontrados:', pedidos.length);
            return pedidos;
        }
        
        // Si es usuario de ciudad especfica, solo puede ver pedidos de su bodega/ciudad
        const ciudadUsuarioRaw = this.sesionActual?.ciudad || this.sesionActual?.usuario?.ciudad || '';
        const ciudadUsuario = this.normalizarIdBodega(ciudadUsuarioRaw);
        console.log(' DEBUG: Usuario ciudad:', ciudadUsuario);
        if (!ciudadUsuario) {
            console.warn(' DEBUG: Usuario sin ciudad definida, no se muestran pedidos');
            return [];
        }
        const bodegaActualNormalizada = this.normalizarIdBodega(this.bodegaActual);
        
        // Verificar que la bodega actual coincida con la ciudad del usuario
        if (bodegaActualNormalizada === ciudadUsuario) {
            const pedidos = this.pedidosPorBodega[ciudadUsuario] || [];
            console.log(' DEBUG: Ciudad coincide, pedidos encontrados:', pedidos.length);
            return pedidos;
        } else {
            // Si est intentando ver otra bodega, no mostrar nada
            console.log(' DEBUG: Ciudad no coincide, no se muestran pedidos');
            return [];
        }
    }

    // Configurar eventos de pestaas
    configurarEventosPestanas() {
        const tabButtons = document.querySelectorAll('.tab-btn');
        tabButtons.forEach(button => {
            button.addEventListener('click', (e) => {
                const bodega = e.currentTarget.dataset.bodega;
                if (bodega === 'dashboard') {
                    this.mostrarDashboard();
                } else {
                    this.cambiarBodega(bodega);
                }
            });
        });
    }

    // Cambiar bodega activa
    cambiarBodega(nuevaBodega) {
        console.log(' cambiarBodega() llamado con:', nuevaBodega);
        
        // Si es dashboard, mostrar dashboard
        if (nuevaBodega === 'dashboard') {
            this.mostrarDashboard();
            return;
        }
        
        // Desactivar modo dashboard
        this.dashboardActivo = false;
        
        // Mostrar contenido de bodega (ocultar dashboard)
        this.mostrarContenidoBodega(nuevaBodega);
        
        // Actualizar botones de pestaas
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        
        const botonNuevaBodega = document.querySelector(`[data-bodega="${nuevaBodega}"]`);
        if (botonNuevaBodega) {
            botonNuevaBodega.classList.add('active');
        }

        // Cambiar bodega actual
        this.bodegaActual = nuevaBodega;
        this.actualizarBodegaActual();
        
        // Actualizar vista
        this.actualizarEstadisticas();
        this.renderizarTabla();
        
        // Limpiar filtros de forma segura
        const searchInput = document.getElementById('searchInput');
        const filterTienda = document.getElementById('filterTienda');
        const filterEstado = document.getElementById('filterEstado');
        const filterFecha = document.getElementById('filterFecha');
        const filtroColor = document.getElementById('filtroColor');
        
        if (searchInput) searchInput.value = '';
        if (filterTienda) filterTienda.value = '';
        if (filterEstado) filterEstado.value = '';
        if (filterFecha) filterFecha.value = '';
        if (filtroColor) filtroColor.value = '';
    }

    // Actualizar informacin de bodega actual
    actualizarBodegaActual() {
        const el = document.getElementById('bodegaActual');
        if (!el) return;
        
        if (!this.bodegaActual || this.bodegaActual === 'dashboard') {
            el.textContent = 'Dashboard';
            return;
        }
        const bodegaCapitalizada = this.bodegaActual.charAt(0).toUpperCase() + 
            this.bodegaActual.slice(1).replace('-', ' ');
        el.textContent = bodegaCapitalizada;
    }

    // Configurar eventos
    configurarEventos() {
        // Formulario de pedido
        const form = document.getElementById('pedidoForm');
        if (form) {
            form.addEventListener('submit', (e) => this.manejarSubmitFormulario(e));
        }

        // Cerrar modal al hacer clic fuera
        window.addEventListener('click', (e) => {
            const modal = document.getElementById('pedidoModal');
            const detalleModal = document.getElementById('detalleModal');
            const importarModal = document.getElementById('importarModal');
            const configuracionModal = document.getElementById('configuracionModal');
            
            if (e.target === modal) {
                this.cerrarModal();
            }
            if (e.target === detalleModal) {
                this.cerrarDetalleModal();
            }
            if (e.target === importarModal) {
                this.cerrarImportarModal();
            }
            if (e.target === configuracionModal) {
                cerrarConfiguracionModal();
            }
        });

        // Establecer fecha actual por defecto
        const fechaInput = document.getElementById('fechaPedido');
        if (fechaInput && !fechaInput.value) {
            fechaInput.value = new Date().toISOString().split('T')[0];
        }

        // Actualizar valor de domicilio cuando cambia la ciudad
        const ciudadSelect = document.getElementById('ciudad');
        if (ciudadSelect) {
            ciudadSelect.addEventListener('change', (e) => {
                const valorDomicilioInput = document.getElementById('valorDomicilio');
                if (valorDomicilioInput) {
                    const valorDomicilio = this.obtenerValorDomicilioPorCiudad(e.target.value) || 
                                         valoresDomicilio[e.target.value] || 4000;
                    valorDomicilioInput.value = valorDomicilio;
                }
            });
        }

        // Event listener para filtro de color
        const colorFilter = document.getElementById('filtroColor');
        if (colorFilter) {
            colorFilter.addEventListener('change', () => this.filtrarPedidos());
        }

        // Event delegation para botones de accin en la tabla
        const tablaContainer = document.getElementById('pedidosTable');
        if (tablaContainer) {
            tablaContainer.addEventListener('click', (e) => {
                const button = e.target.closest('button[data-action]');
                if (button) {
                    const pedidoId = button.getAttribute('data-pedido-id');
                    const action = button.getAttribute('data-action');
                    
                    if (action === 'editar') {
                        this.mostrarFormulario(pedidoId);
                    } else if (action === 'detalle') {
                        this.mostrarDetalles(pedidoId);
                    }
                }
            });
        }
        
        // ===== POPUP DE STOCK POR BODEGA (Click) - ADMIN =====
        document.addEventListener('click', (event) => {
            const wrapper = event.target.closest('.stock-badge-wrapper-admin');
            
            if (wrapper) {
                // Toggle del popup clickeado
                const popup = wrapper.querySelector('.stock-bodegas-popup-admin');
                const isVisible = popup && popup.classList.contains('visible');
                
                // Cerrar todos los popups primero
                document.querySelectorAll('.stock-bodegas-popup-admin.visible').forEach(p => p.classList.remove('visible'));
                document.querySelectorAll('.stock-badge-wrapper-admin.active').forEach(w => w.classList.remove('active'));
                
                // Si no estaba visible, abrirlo
                if (!isVisible && popup) {
                    popup.classList.add('visible');
                    wrapper.classList.add('active');
                }
            } else {
                // Click fuera - cerrar todos los popups
                if (!event.target.closest('.stock-bodegas-popup-admin')) {
                    document.querySelectorAll('.stock-bodegas-popup-admin.visible').forEach(p => p.classList.remove('visible'));
                    document.querySelectorAll('.stock-badge-wrapper-admin.active').forEach(w => w.classList.remove('active'));
                }
            }
        });

    }

    // Manejar envo del formulario
    async manejarSubmitFormulario(e) {
        e.preventDefault();
        
        const formData = new FormData(e.target);
        const mensajeroId = formData.get('mensajero_id');
        const pedido = {
            fechaHoraSubida: formData.get('fechaHoraSubida'),
            fechaReparto: formData.get('fechaReparto') || '',
            guia: formData.get('guia') || '',
            cliente: formData.get('cliente'),
            celular: formData.get('celular'),
            direccion: formData.get('direccion'),
            ciudad: formData.get('ciudad'),
            producto: formData.get('producto'),
            recaudo: parseFloat(formData.get('recaudo')) || 0,
            valorDomicilio: parseFloat(formData.get('valorDomicilio')) || 0,
            totalPagar: parseFloat(formData.get('totalPagar')) || 0,
            estado: formData.get('estado'),
            programacion: formData.get('programacion') || '',
            mensajero_id: mensajeroId ? parseInt(mensajeroId) : null,
            colorTag: this.pedidoEditando ? (this.buscarPedidoPorId(this.pedidoEditando)?.colorTag || 'ninguno') : 'ninguno',
            fechaEntrega: formData.get('fechaEntrega') || '',
            novedades: [
                {
                    novedad: formData.get('novedad1') || '',
                    solucion: formData.get('solucion1') || '',
                    fechaNovedad: formData.get('novedad1') ? new Date().toISOString() : '',
                    fechaSolucion: formData.get('solucion1') ? new Date().toISOString() : ''
                },
                {
                    novedad: formData.get('novedad2') || '',
                    solucion: formData.get('solucion2') || '',
                    fechaNovedad: formData.get('novedad2') ? new Date().toISOString() : '',
                    fechaSolucion: formData.get('solucion2') ? new Date().toISOString() : ''
                },
                {
                    novedad: formData.get('novedad3') || '',
                    solucion: formData.get('solucion3') || '',
                    fechaNovedad: formData.get('novedad3') ? new Date().toISOString() : '',
                    fechaSolucion: formData.get('solucion3') ? new Date().toISOString() : ''
                }
            ]
        };

        if (this.pedidoEditando) {
            // Actualizar pedido existente - buscar en todas las bodegas
            let index = -1;
            let bodegaPedido = null;
            
            for (const bodega in this.pedidosPorBodega) {
                const idx = this.pedidosPorBodega[bodega].findIndex(p => p.id === this.pedidoEditando);
                if (idx !== -1) {
                    index = idx;
                    bodegaPedido = bodega;
                    break;
                }
            }
            
            if (index !== -1 && bodegaPedido) {
                const pedidoExistente = this.pedidosPorBodega[bodegaPedido][index];
                const estadoAnterior = pedidoExistente.estado;
                
                // Verificar si cambi el estado
                if (pedido.estado !== estadoAnterior) {
                    // Usar fecha actual de Colombia consistente
                    const fechaCambioAhora = this.obtenerFechaActualColombia();
                    
                    // Inicializar historial si no existe
                    if (!pedidoExistente.historialEstados) {
                        pedidoExistente.historialEstados = [{
                            estado: estadoAnterior,
                            fecha: pedidoExistente.fechaCambioEstado || pedidoExistente.fechaHoraSubida,
                            usuario: 'Sistema'
                        }];
                    }
                    
                    // Agregar nuevo estado al historial
                    pedidoExistente.historialEstados.push({
                        estado: pedido.estado,
                        fecha: fechaCambioAhora,
                        usuario: 'Usuario'
                    });
                    
                    // Aplicar fecha de cambio DIRECTAMENTE al pedido existente
                    pedidoExistente.fechaCambioEstado = fechaCambioAhora;
                }
                
                // Manejar novedades - conservar fechas existentes y asignar nuevas
                // Asegurarse de que ambos arrays de novedades existen
                if (!pedidoExistente.novedades) {
                    pedidoExistente.novedades = [];
                }
                if (!pedido.novedades) {
                    pedido.novedades = [];
                }
                
                pedido.novedades.forEach((novedad, index) => {
                    // Verificar que novedadExistente existe, si no, crear objeto vaco
                    const novedadExistente = pedidoExistente.novedades[index] || { novedad: '', solucion: '' };
                    
                    // Manejar fecha de novedad
                    if (novedad && novedad.novedad && novedad.novedad.trim() !== '') {
                        if (!novedadExistente.novedad || novedadExistente.novedad.trim() === '') {
                            // Novedad nueva
                            novedad.fechaNovedad = new Date().toISOString();
                        } else {
                            // Mantener fecha existente
                            novedad.fechaNovedad = novedadExistente.fechaNovedad || novedadExistente.fecha || '';
                        }
                    }
                    
                    // Manejar fecha de solucin
                    if (novedad && novedad.solucion && novedad.solucion.trim() !== '') {
                        if (!novedadExistente.solucion || novedadExistente.solucion.trim() === '') {
                            // Solucin nueva
                            novedad.fechaSolucion = new Date().toISOString();
                        } else {
                            // Mantener fecha existente
                            novedad.fechaSolucion = novedadExistente.fechaSolucion || '';
                        }
                    }
                });
                
                // Actualizar pedido preservando campos importantes si estn vacos en el formulario
                // Excluir fechaCambioEstado del pedido del formulario para no sobrescribir
                const { fechaCambioEstado: _, ...pedidoSinFechaCambio } = pedido;
                
                const pedidoActualizado = { 
                    ...pedidoExistente, 
                    ...pedidoSinFechaCambio,
                    // Preservar campos crticos si el formulario los enva vacos
                    ciudad: pedido.ciudad || pedidoExistente.ciudad,
                    bodega: pedidoExistente.bodega,
                    id: pedidoExistente.id,
                    historialEstados: pedidoExistente.historialEstados,
                    // Conservar la fecha de cambio de estado original
                    fechaCambioEstado: pedidoExistente.fechaCambioEstado
                };
                
                this.pedidosPorBodega[bodegaPedido][index] = pedidoActualizado;
                
                //  Actualizar pedido en BD para registrar historial de estados
                await this.actualizarPedidoEnBD(pedidoExistente.id, pedidoActualizado);

                //  Sincronizar novedades con la BD (despus del estado)
                await this.sincronizarNovedadesConBD(pedidoExistente.id, pedido.novedades);
            }
        } else {
            // Crear nuevo pedido - usar gua como ID si est disponible
            pedido.id = pedido.guia || this.generarIdPedido();
            pedido.bodega = this.bodegaActual;
            
            // Si no se estableci fecha y hora de subida, usar la actual
            if (!pedido.fechaHoraSubida) {
                pedido.fechaHoraSubida = this.obtenerFechaHoraLocal();
            }
            
            // Agregar historial de estados
            const fechaCambioAhora = this.obtenerFechaActualColombia();
            pedido.fechaCambioEstado = fechaCambioAhora;
            pedido.historialEstados = [{
                estado: pedido.estado,
                fecha: fechaCambioAhora,
                usuario: 'Sistema'
            }];
            
            // Agregar a la bodega actual
            if (!this.pedidosPorBodega[this.bodegaActual]) {
                this.pedidosPorBodega[this.bodegaActual] = [];
            }
            this.pedidosPorBodega[this.bodegaActual].unshift(pedido);
        }

        this.guardarPedidos();
        this.actualizarEstadisticas();
        this.renderizarTabla();
        this.cerrarModal();
        
        //  Sincronizar cambios con la base de datos
        if (this.pedidoEditando) {
            console.log(' Sincronizando cambios de edicin con la BD...');
            this.sincronizarPedidosConDB();
        }
        
        // Mostrar mensaje de xito
        this.mostrarNotificacion('Pedido guardado exitosamente', 'success');
    }

    // Mostrar formulario para nuevo pedido
    mostrarFormulario(pedidoId = null) {
        console.log(' Abriendo formulario para pedido:', pedidoId);
        
        // Asegurar que cualquier modal anterior est cerrado
        const modalAnterior = document.querySelector('.modal[style*="block"]');
        if (modalAnterior && modalAnterior.id !== 'pedidoModal') {
            modalAnterior.style.display = 'none';
            console.log(' Modal anterior cerrado:', modalAnterior.id);
        }
        
        // Buscar elementos del DOM con reintentos
        const buscarElementos = (intentos = 0) => {
            const modal = document.getElementById('pedidoModal');
            const form = document.getElementById('pedidoForm');
            const title = document.getElementById('modalTitle');
            
            console.log(` Intento ${intentos + 1} - Modal:`, !!modal, 'Form:', !!form, 'Title:', !!title);
            
            // Debugging adicional
            if (modal) {
                console.log(' Modal encontrado, ID:', modal.id, 'Clases:', modal.className);
            } else {
                console.log(' Modal no encontrado');
            }
            
            if (form) {
                console.log(' Form encontrado, ID:', form.id, 'Tipo:', form.tagName);
            } else {
                console.log(' Form no encontrado');
            }
            
            if (title) {
                console.log(' Title encontrado, ID:', title.id, 'Texto:', title.textContent);
            } else {
                console.log(' Title no encontrado');
            }
            
            if (!modal && intentos < 3) {
                console.log(' Modal no encontrado, reintentando en 100ms...');
                setTimeout(() => buscarElementos(intentos + 1), 100);
                return;
            }
            
            if (!modal) {
                console.error(' Modal pedidoModal no encontrado despus de varios intentos');
                this.mostrarNotificacion('Error: No se pudo abrir el formulario de edicin', 'error');
                return;
            }

            if (!form) {
                console.error(' Form pedidoForm no encontrado');
                console.error(' Elementos disponibles:', Array.from(document.querySelectorAll('form')).map(f => f.id || 'sin-id'));
                this.mostrarNotificacion('Error: Formulario no disponible', 'error');
                return;
            }

            if (!title) {
                console.error(' Title modalTitle no encontrado'); 
                console.error(' Elementos h2 disponibles:', Array.from(document.querySelectorAll('h2')).map(h => h.id || 'sin-id'));
                console.warn(' Continuando sin ttulo...');
            }

            this.procesarFormulario(modal, form, title, pedidoId);
        };

        buscarElementos();
    }

    // Procesar y mostrar el formulario
    procesarFormulario(modal, form, title, pedidoId) {
        console.log(' Procesando formulario para pedido:', pedidoId);
        console.log(' Bodega actual:', this.bodegaActual);
        console.log(' Bodegas disponibles:', Object.keys(this.pedidosPorBodega || {}));

        if (pedidoId) {
            // Modo edicin - buscar en todas las bodegas
            console.log(' Buscando pedido para editar:', pedidoId);
            
            // Verificar que tenemos datos de bodegas
            if (!this.pedidosPorBodega || Object.keys(this.pedidosPorBodega).length === 0) {
                console.error(' No hay datos de pedidos por bodega disponibles');
                this.mostrarNotificacion('Error: Datos de pedidos no disponibles. Por favor recarga la pgina.', 'error');
                return;
            }
            
            let pedido = null;
            let bodegaEncontrada = null;
            
            for (const bodega in this.pedidosPorBodega) {
                const encontrado = this.pedidosPorBodega[bodega].find(p => p.id === pedidoId);
                if (encontrado) {
                    pedido = encontrado;
                    bodegaEncontrada = bodega;
                    break;
                }
            }
            
            console.log(' Pedido encontrado:', !!pedido, 'en bodega:', bodegaEncontrada);
            
            if (pedido) {
                this.pedidoEditando = pedidoId;
                if (title) {
                    title.textContent = `Editar Pedido ${pedidoId} - ${pedido.bodega ? pedido.bodega.toUpperCase() : bodegaEncontrada.toUpperCase()}`;
                }
                this.llenarFormulario(pedido);
            } else {
                console.error(' Pedido no encontrado:', pedidoId);
                console.error(' Bodegas disponibles:', Object.keys(this.pedidosPorBodega));
                this.mostrarNotificacion('Error: No se pudo encontrar el pedido para editar', 'error');
                return;
            }
        } else {
            // Modo creacin
            this.pedidoEditando = null;
            if (title) {
                title.textContent = `Nuevo Pedido - ${this.bodegaActual.toUpperCase()}`;
            }
            form.reset();
            
            // Establecer valores por defecto
            const fechaInput = document.getElementById('fechaHoraSubida');
            if (fechaInput) {
                fechaInput.value = pedidosManager.obtenerFechaHoraLocal();
            }
            const ciudadSelect = document.getElementById('ciudad');
            if (ciudadSelect) {
                ciudadSelect.value = this.bodegaActual;
            }
            
            // Establecer valor de domicilio segn la ciudad de la bodega actual
            const valorDomicilio = this.obtenerValorDomicilioPorCiudad(this.bodegaActual) || 
                                 valoresDomicilio[this.bodegaActual] || 4000;
            const valorDomicilioInput = document.getElementById('valorDomicilio');
            if (valorDomicilioInput) {
                valorDomicilioInput.value = valorDomicilio;
            }
        }

        console.log(' Mostrando modal del formulario');
        
        // Asegurar que el DOM est limpio antes de mostrar
        document.body.classList.remove('modal-open');
        const backdrops = document.querySelectorAll('.modal-backdrop');
        backdrops.forEach(backdrop => backdrop.remove());
        
        modal.style.display = 'block';
        document.body.style.overflow = 'hidden';
        document.body.classList.add('modal-open');
    }

    // Llenar formulario con datos del pedido
    llenarFormulario(pedido) {
        // Funcin auxiliar para formatear fecha para datetime-local input
        const formatearFechaParaInput = (fecha) => {
            if (!fecha) return '';
            // Si ya tiene el formato correcto con T, solo tomar los primeros 16 caracteres
            if (fecha.includes('T')) {
                return fecha.substring(0, 16);
            }
            // Si viene con espacio (formato PostgreSQL), reemplazar por T
            if (fecha.includes(' ')) {
                return fecha.replace(' ', 'T').substring(0, 16);
            }
            return fecha;
        };
        
        // Funcin auxiliar para llenar campo de forma segura
        const llenarCampo = (id, valor, esDatetime = false) => {
            const elemento = document.getElementById(id);
            if (elemento) {
                elemento.value = esDatetime ? formatearFechaParaInput(valor) : (valor || '');
            }
        };

        // Limpiar campos de novedades para evitar que se mezclen entre pedidos
        for (let i = 1; i <= 3; i++) {
            llenarCampo(`novedad${i}`, '');
            llenarCampo(`solucion${i}`, '');
        }

        llenarCampo('fechaHoraSubida', pedido.fechaHoraSubida, true);
        llenarCampo('fechaReparto', pedido.fechaReparto, true);
        llenarCampo('guia', pedido.guia);
        llenarCampo('cliente', pedido.cliente);
        llenarCampo('celular', pedido.celular);
        llenarCampo('direccion', pedido.direccion);
        
        // Manejo especial para el campo ciudad (dropdown)
        const ciudadDropdown = document.getElementById('ciudad');
        if (ciudadDropdown && pedido.ciudad) {
            // Verificar si la ciudad existe como opcin (comparacin insensible a maysculas)
            const opcionExiste = Array.from(ciudadDropdown.options).some(option => 
                option.value.toLowerCase() === pedido.ciudad.toLowerCase()
            );
            
            if (!opcionExiste) {
                // Agregar la ciudad como nueva opcin si no existe
                const nuevaOpcion = new Option(pedido.ciudad.charAt(0).toUpperCase() + pedido.ciudad.slice(1), pedido.ciudad);
                ciudadDropdown.appendChild(nuevaOpcion);
            }
            
            // Buscar la opcin correcta (insensible a maysculas)
            const opcionCorrecta = Array.from(ciudadDropdown.options).find(option => 
                option.value.toLowerCase() === pedido.ciudad.toLowerCase()
            );
            
            if (opcionCorrecta) {
                ciudadDropdown.value = opcionCorrecta.value;
            }
        }
        
        llenarCampo('producto', pedido.producto);
        llenarCampo('recaudo', pedido.recaudo || 0);
        llenarCampo('valorDomicilio', pedido.valorDomicilio || 0);
        llenarCampo('totalPagar', pedido.totalPagar || 0);
        llenarCampo('estado', pedido.estado);
        llenarCampo('programacion', pedido.programacion);

        // Cargar y mostrar select de mensajeros (solo para admin)
        if (this.sesionActual && this.sesionActual.esAdmin) {
            const mensajeroFormGroup = document.getElementById('mensajeroFormGroup');
            const mensajeroSelect = document.getElementById('mensajeroSelect');
            
            if (mensajeroFormGroup && mensajeroSelect) {
                mensajeroFormGroup.style.display = 'block';
                
                // Cargar mensajeros si no están cargados
                this.cargarMensajerosParaFormulario(pedido.mensajero_id, pedido.ciudad);
            }
        }

        // Llenar novedades (preferir las de BD si existen)
        const novedadesParaMostrar = (Array.isArray(pedido.novedades_bd) && pedido.novedades_bd.length > 0)
            ? pedido.novedades_bd
            : (Array.isArray(pedido.novedades) ? pedido.novedades : []);

        novedadesParaMostrar.slice(0, 3).forEach((novedad, index) => {
            const numero = novedad.numero_novedad || (index + 1);
            if (numero <= 3) {
                llenarCampo(`novedad${numero}`, novedad.novedad || '');
                llenarCampo(`solucion${numero}`, novedad.solucion || '');
            }
        });

        // Cargar novedades desde la base de datos para tener datos actualizados
        this.cargarNovedadesDelPedido(pedido.id || pedido.guia);
    }

    // Cargar novedades desde la BD para un pedido especfico
    async cargarNovedadesDelPedido(pedidoId) {
        try {
            const response = await fetch(`http://localhost:3000/api/novedades/pedido/${pedidoId}`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            
            if (response.ok) {
                const novedadesBD = await response.json();
                console.log(' Novedades cargadas de BD:', novedadesBD);

                // Normalizar novedades por nmero para mantener coherencia local
                const novedadesNormalizadas = [];
                novedadesBD.forEach((novedad) => {
                    const numero = novedad.numero_novedad || 1;
                    if (numero <= 3) {
                        novedadesNormalizadas[numero - 1] = {
                            novedad: novedad.novedad || '',
                            solucion: novedad.solucion || '',
                            fechaNovedad: novedad.fecha || novedad.fecha_novedad || null,
                            fechaSolucion: novedad.fecha_solucion || null
                        };
                    }
                });

                // Completar espacios vacos hasta 3
                for (let i = 0; i < 3; i++) {
                    if (!novedadesNormalizadas[i]) {
                        novedadesNormalizadas[i] = { novedad: '', solucion: '' };
                    }
                }

                // Actualizar el pedido en memoria para evitar cruces entre pedidos
                for (const bodega in this.pedidosPorBodega) {
                    const idx = this.pedidosPorBodega[bodega].findIndex(p => p.id === pedidoId || p.guia === pedidoId);
                    if (idx !== -1) {
                        this.pedidosPorBodega[bodega][idx].novedades = novedadesNormalizadas;
                        this.pedidosPorBodega[bodega][idx].novedades_bd = novedadesBD;
                        break;
                    }
                }
                
                // Llenar los campos con las novedades de la BD
                novedadesBD.forEach((novedad) => {
                    const numero = novedad.numero_novedad || 1;
                    if (numero <= 3) {
                        const novedadInput = document.getElementById(`novedad${numero}`);
                        const solucionInput = document.getElementById(`solucion${numero}`);
                        
                        if (novedadInput) {
                            novedadInput.value = novedad.novedad || '';
                        }
                        if (solucionInput) {
                            solucionInput.value = novedad.solucion || '';
                        }
                    }
                });
            }
        } catch (error) {
            console.warn(' No se pudieron cargar novedades de BD:', error);
        }
    }

    // Cerrar modal de formulario
    cerrarModal() {
        console.log(' Cerrando modal principal...');
        
        const modal = document.getElementById('pedidoModal');
        if (modal) {
            modal.style.display = 'none';
            modal.classList.remove('show'); // Remover clase show si existe
        } else {
            console.warn(' Modal pedidoModal no encontrado para cerrar');
        }
        
        document.body.style.overflow = 'auto';
        document.body.classList.remove('modal-open'); // Remover clase modal-open si existe
        
        // Limpiar variables de estado
        this.pedidoEditando = null;
        
        // Remover cualquier backdrop si existe
        const backdrops = document.querySelectorAll('.modal-backdrop');
        backdrops.forEach(backdrop => backdrop.remove());
        
        console.log(' Modal principal cerrado completamente');
    }

    // Mostrar detalles del pedido
    async mostrarDetalles(pedidoId) {
        // Buscar pedido en todas las bodegas (igual que mostrarFormulario)
        let pedido = null;
        let bodegaEncontrada = null;
        
        for (const bodega in this.pedidosPorBodega) {
            const encontrado = this.pedidosPorBodega[bodega].find(p => p.id === pedidoId);
            if (encontrado) {
                pedido = encontrado;
                bodegaEncontrada = bodega;
                break;
            }
        }
        
        if (!pedido) {
            console.error(' Pedido no encontrado para detalles:', pedidoId);
            return;
        }

        const modal = document.getElementById('detalleModal');
        const content = document.getElementById('detalleContent');

        // Cargar pedido completo desde la BD para tener datos actualizados (novedades e historial)
        try {
            const response = await fetch(`http://localhost:3000/api/pedidos/${pedidoId}`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            if (response.ok) {
                const pedidoBD = await response.json();
                // Actualizar el pedido con datos de BD
                pedido = { ...pedido, ...pedidoBD };
                console.log(' Pedido cargado desde BD con historial:', pedido);
            }
        } catch (error) {
            console.warn(' No se pudieron cargar datos del pedido desde BD:', error);
        }

        // Usar novedades de BD si existen, si no usar las locales
        const novedadesActivas = (pedido.novedades_bd && pedido.novedades_bd.length > 0) 
            ? pedido.novedades_bd.filter(n => n.novedad && n.novedad.trim() !== '')
            : (pedido.novedades || []).filter(n => n.novedad && n.novedad.trim() !== '');

        content.innerHTML = `
            <div class="detalle-grid">
                <div class="detalle-item">
                    <strong>ID Pedido:</strong>
                    <span>${pedido.id}</span>
                </div>
                <div class="detalle-item">
                    <strong>Gua:</strong>
                    <span>${pedido.guia || 'Sin asignar'}</span>
                </div>
                <div class="detalle-item">
                    <strong>Fecha y Hora de Subida:</strong>
                    <span>${new Date(pedido.fechaHoraSubida).toLocaleString('es-CO')}</span>
                </div>
                <div class="detalle-item">
                    <strong>Fecha de Reparto:</strong>
                    <span>${pedido.fechaReparto ? this.formatearFecha(pedido.fechaReparto) : 'No programado'}</span>
                </div>
                <div class="detalle-item">
                    <strong>Cliente:</strong>
                    <span>${pedido.cliente}</span>
                </div>
                <div class="detalle-item">
                    <strong>Celular:</strong>
                    <span>${pedido.celular}</span>
                </div>
                <div class="detalle-item full-width">
                    <strong>Direccin:</strong>
                    <span>${pedido.direccion}</span>
                </div>
                <div class="detalle-item">
                    <strong>Ciudad:</strong>
                    <span>${pedido.ciudad ? pedido.ciudad.charAt(0).toUpperCase() + pedido.ciudad.slice(1) : 'N/A'}</span>
                </div>
                <div class="detalle-item full-width">
                    <strong>Producto:</strong>
                    <span>${pedido.producto}</span>
                </div>
                <div class="detalle-item">
                    <strong>Recaudo:</strong>
                    <span>$${this.formatearNumero(pedido.recaudo || 0)}</span>
                </div>
                <div class="detalle-item">
                    <strong>Valor Domicilio:</strong>
                    <span>$${this.formatearNumero(pedido.valorDomicilio || 0)}</span>
                </div>
                <div class="detalle-item">
                    <strong>Total a Pagar:</strong>
                    <span style="font-weight: bold; color: #28a745;">$${this.formatearNumero(pedido.totalPagar || 0)}</span>
                </div>
                <div class="detalle-item">
                    <strong>Estado:</strong>
                    <span class="estado-badge estado-${pedido.estado}">${this.obtenerTextoEstado(pedido.estado)}</span>
                </div>
                <div class="detalle-item">
                    <strong>ltimo Cambio:</strong>
                    <span>${pedido.fechaCambioEstado ? new Date(pedido.fechaCambioEstado).toLocaleString('es-CO') : 'N/A'}</span>
                </div>
            </div>
            
            ${pedido.programacion ? `
                <div style="margin: 20px 0;">
                    <strong>Programacin:</strong>
                    <p style="margin-top: 5px; padding: 10px; background-color: #f8f9fa; border-radius: 5px;">${pedido.programacion}</p>
                </div>
            ` : ''}

            ${novedadesActivas.length > 0 ? `
                <div style="margin-top: 20px;">
                    <h3 style="margin-bottom: 15px; color: #fd7e14;"><i class="fas fa-exclamation-triangle"></i> Historial de Novedades y Soluciones</h3>
                    ${novedadesActivas.map((novedad, index) => `
                        <div style="background-color: ${novedad.solucion ? '#d4edda' : '#fff3cd'}; padding: 15px; border-radius: 8px; margin-bottom: 10px; border-left: 4px solid ${novedad.solucion ? '#28a745' : '#ffc107'};">
                            <h4 style="color: ${novedad.solucion ? '#155724' : '#856404'}; margin-bottom: 10px;">
                                <i class="fas fa-flag"></i> Novedad ${novedad.numero_novedad || index + 1}
                                ${novedad.solucion ? '<span style="background: #28a745; color: white; padding: 2px 8px; border-radius: 10px; font-size: 0.7em; margin-left: 10px;">SOLUCIONADA</span>' : '<span style="background: #ffc107; color: #856404; padding: 2px 8px; border-radius: 10px; font-size: 0.7em; margin-left: 10px;">PENDIENTE</span>'}
                            </h4>
                            <p><strong> Novedad:</strong> ${novedad.novedad}</p>
                            <small style="color: #666; font-style: italic;">
                                <i class="fas fa-clock"></i> Registrada: ${novedad.fecha ? new Date(novedad.fecha).toLocaleString('es-CO') : (novedad.fecha_novedad ? new Date(novedad.fecha_novedad).toLocaleString('es-CO') : (novedad.fechaNovedad ? new Date(novedad.fechaNovedad).toLocaleString('es-CO') : 'Sin fecha'))}
                            </small>
                            ${novedad.solucion ? `
                                <div style="margin-top: 12px; padding-top: 12px; border-top: 1px dashed #28a745;">
                                    <p><strong> Solucin:</strong> ${novedad.solucion}</p>
                                    <small style="color: #666; font-style: italic;">
                                        <i class="fas fa-check-circle"></i> Solucionada: ${novedad.fecha_solucion ? new Date(novedad.fecha_solucion).toLocaleString('es-CO') : (novedad.fechaSolucion ? new Date(novedad.fechaSolucion).toLocaleString('es-CO') : 'Sin fecha')}
                                    </small>
                                </div>
                            ` : ''}
                        </div>
                    `).join('')}
                </div>
            ` : ''}

            ${pedido.historial_estados && pedido.historial_estados.length > 0 ? `
                <div style="margin-top: 20px;">
                    <h3 style="margin-bottom: 15px; color: #495057;"><i class="fas fa-history"></i> Historial de Estados</h3>
                    <div style="background-color: #f8f9fa; padding: 15px; border-radius: 8px;">
                            ${this.filtrarHistorialEstados(pedido.historial_estados).slice().reverse().map((estado, index) => `
                            <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 0; ${index > 0 ? 'border-top: 1px solid #dee2e6;' : ''}">
                                <div style="display: flex; align-items: center; gap: 10px;">
                                    <i class="fas fa-arrow-right" style="color: #6c757d;"></i>
                                    <span class="estado-badge estado-${estado.estado_nuevo}">
                                        ${this.obtenerTextoEstado(estado.estado_nuevo)}
                                    </span>
                                    <small style="color: #666;">por ${estado.usuario || 'Sistema'}</small>
                                </div>
                                <small style="color: #666; font-weight: 500;">
                                    <i class="fas fa-calendar-alt"></i> ${this.formatearFechaHora(estado.fecha)}
                                </small>
                            </div>
                        `).join('')}
                    </div>
                </div>
            ` : ''}

            <div style="margin-top: 20px; display: flex; gap: 10px; flex-wrap: wrap;">
                <button class="btn btn-secondary btn-action-modal" data-action="cerrar">
                    <i class="fas fa-times"></i> Cerrar
                </button>
            </div>
        `;

        modal.style.display = 'block';
        document.body.style.overflow = 'hidden';
    }

    // Cerrar modal de detalles
    cerrarDetalleModal() {
        const modal = document.getElementById('detalleModal');
        modal.style.display = 'none';
        document.body.style.overflow = 'auto';
    }

    // Eliminar pedido
    eliminarPedido(pedidoId) {
        if (confirm('Ests seguro de que deseas eliminar este pedido?')) {
            this.pedidosPorBodega[this.bodegaActual] = this.pedidosPorBodega[this.bodegaActual]
                .filter(p => p.id !== pedidoId);
            this.guardarPedidos();
            this.actualizarEstadisticas();
            this.renderizarTabla();
            this.cerrarDetalleModal();
            this.mostrarNotificacion('Pedido eliminado exitosamente', 'warning');
        }
    }

    // Marcar pedido como entregado - abrir modal para seleccionar fecha
    marcarComoEntregado(pedidoId) {
        this.pedidoParaEntregar = pedidoId;
        
        // Establecer fecha actual por defecto
        const ahora = new Date();
        const fechaHoy = ahora.toISOString().split('T')[0];
        
        document.getElementById('fechaEntrega').value = fechaHoy;
        
        // Mostrar modal
        document.getElementById('fechaEntregaModal').style.display = 'block';
        document.body.style.overflow = 'hidden';
    }

    // Actualizar estadsticas
    actualizarEstadisticas() {
        const pedidosBodega = this.obtenerPedidosBodegaActual();
        
        // Calcular estadsticas por estado
        const stats = {
            gestionada: pedidosBodega.filter(p => p.estado === 'gestionada').length,
            reparto: pedidosBodega.filter(p => p.estado === 'reparto' || p.estado === 'en_ruta').length,
            entregada: pedidosBodega.filter(p => p.estado === 'entregada').length,
            novedad: pedidosBodega.filter(p => p.estado === 'novedad').length,
            aplazada: pedidosBodega.filter(p => p.estado === 'aplazada').length,
            devuelta: pedidosBodega.filter(p => p.estado === 'devuelta').length,
            devolucion: pedidosBodega.filter(p => p.estado === 'devolucion').length,
            cancelado: pedidosBodega.filter(p => p.estado === 'cancelado').length,
            pagado: pedidosBodega.filter(p => p.estado === 'pagado').length,
            solucionado: pedidosBodega.filter(p => p.estado === 'solucionado').length,
            total: pedidosBodega.length
        };

        // Actualizar las mtricas en la interfaz
        const updateElement = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.textContent = value;
        };
        
        updateElement('gestionadaCount', stats.gestionada);
        updateElement('repartoCount', stats.reparto);
        updateElement('entregadaCount', stats.entregada);
        updateElement('novedadCount', stats.novedad);
        updateElement('aplazadaCount', stats.aplazada);
        updateElement('devueltaCount', stats.devuelta);
        updateElement('devolucionCount', stats.devolucion);
        updateElement('canceladoCount', stats.cancelado);
        updateElement('pagadoCount', stats.pagado);
        updateElement('solucionadoCount', stats.solucionado);
        updateElement('totalCount', stats.total);

        const total = stats.total;
        const setPct = (id, value) => {
            const el = document.getElementById(id);
            if (!el) return;
            const pct = total > 0 ? Math.round((value / total) * 100) : 0;
            el.textContent = `${pct}%`;
        };
        setPct('gestionadaPct', stats.gestionada);
        setPct('repartoPct', stats.reparto);
        setPct('entregadaPct', stats.entregada);
        setPct('novedadPct', stats.novedad);
        setPct('aplazadaPct', stats.aplazada);
        setPct('devueltaPct', stats.devuelta);
        setPct('devolucionPct', stats.devolucion);
        setPct('canceladoPct', stats.cancelado);
        setPct('pagadoPct', stats.pagado);
        setPct('solucionadoPct', stats.solucionado);
        const totalPctEl = document.getElementById('totalPct');
        if (totalPctEl) totalPctEl.textContent = total > 0 ? '100%' : '0%';
    }

    // Renderizar tabla de pedidos
    renderizarTabla(pedidosFiltrados = null) {
        const tbody = document.getElementById('pedidosTableBody');
        let todosLosPedidos = pedidosFiltrados || this.obtenerPedidosBodegaActual();
        
        // Guardar los pedidos actuales para la paginacin
        this.pedidosActuales = todosLosPedidos;
        
        // Calcular paginacin
        this.calcularTotalPaginas();
        
        // Obtener solo los pedidos de la pgina actual
        const inicio = (this.paginaActual - 1) * this.pedidosPorPagina;
        const fin = inicio + this.pedidosPorPagina;
        const pedidosPagina = todosLosPedidos.slice(inicio, fin);

        // Limpiar selecciones al renderizar nueva tabla
        this.selectedPedidos.clear();
        this.updateBatchOperationButton();
        
        // Resetear checkbox de seleccionar todos
        const selectAllCheckbox = document.getElementById('selectAll');
        if (selectAllCheckbox) {
            selectAllCheckbox.checked = false;
            selectAllCheckbox.indeterminate = false;
        }

        if (todosLosPedidos.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="14" style="text-align: center; padding: 40px; color: #666;">
                        <i class="fas fa-inbox" style="font-size: 3rem; margin-bottom: 10px; display: block;"></i>
                        No hay pedidos para mostrar
                    </td>
                </tr>
            `;
            this.actualizarControlesPaginacion();
            return;
        }

        tbody.innerHTML = pedidosPagina.map(pedido => {
            // Validar que pedido.novedades exista y sea un array
            const novedades = Array.isArray(pedido.novedades) ? pedido.novedades : [];
            const novedadesCount = novedades.filter(n => n.novedad && n.novedad.trim() !== '').length;
            const solucionesCount = novedades.filter(n => n.solucion && n.solucion.trim() !== '').length;
            const ciudadFormateada = pedido.ciudad ? pedido.ciudad.charAt(0).toUpperCase() + pedido.ciudad.slice(1) : 'N/A';
            const colorClass = pedido.colorTag ? `color-${pedido.colorTag}` : '';
            
            // Obtener ltima novedad y ltima solucin por separado
            const ultimaNovedad = this.obtenerUltimaNovedad(pedido);
            const ultimaSolucion = this.obtenerUltimaSolucion(pedido);
            
            return `
                <tr class="fade-in ${colorClass}" data-pedido-id="${pedido.id}">
                    <td style="text-align: center;">
                        <input type="checkbox" class="pedido-checkbox" data-pedido-id="${pedido.id}">
                    </td>
                    <td>
                        <strong>${pedido.id}</strong><br>
                        ${pedido.guia ? `<small style="color: #666;">Gua: ${pedido.guia}</small>` : '<small style="color: #999;">Sin gua</small>'}
                    </td>
                    <td>
                        <div><strong>${pedido.cliente}</strong></div>
                        <small style="color: #666;"><i class="fas fa-phone"></i> ${pedido.celular || 'N/A'}</small><br>
                        <small style="color: #666;"><i class="fas fa-map-marker-alt"></i> ${(pedido.direccion || '').substring(0, 30)}${pedido.direccion && pedido.direccion.length > 30 ? '...' : ''}</small>
                    </td>
                    <td>
                        <div><strong>${pedido.tiendaNombre || pedido.tienda_nombre || 'Sin tienda'}</strong></div>
                        ${pedido.tiendaCedula ? `<small style="color: #666;">${pedido.tiendaCedula}</small>` : ''}
                    </td>
                    <td>
                        <div>${(pedido.producto || '').substring(0, 40)}${pedido.producto && pedido.producto.length > 40 ? '...' : ''}</div>
                        <small style="color: #666;">${this.calcularTiempoTranscurrido(pedido.fechaHoraSubida)}</small>
                    </td>
                    <td>
                        <div><strong>${ciudadFormateada}</strong></div>
                        ${pedido.fechaReparto ? `<small style="color: #666;">Reparto: ${this.formatearFecha(pedido.fechaReparto)}</small>` : ''}
                    </td>
                    <td>
                        ${pedido.mensajero_nombre ? 
                            `<div style="display: flex; align-items: center; gap: 5px;">
                                <i class="fas fa-motorcycle" style="color: #8b5cf6;"></i>
                                <span style="font-weight: 500; color: #374151;">${pedido.mensajero_nombre}</span>
                            </div>` : 
                            '<small style="color: #999;"><i class="fas fa-user-slash"></i> Sin asignar</small>'
                        }
                    </td>
                    <td>
                        <div>Recaudo: <strong>$${this.formatearNumero(pedido.recaudo || 0)}</strong></div>
                        <div>Domicilio: <span style="color: #dc3545;">$${this.formatearNumero(pedido.valorDomicilio || 0)}</span></div>
                        <div style="border-top: 1px solid #eee; padding-top: 2px; margin-top: 2px;">
                            Total: <strong style="color: #28a745;">$${this.formatearNumero(pedido.totalPagar || 0)}</strong>
                        </div>
                    </td>
                    <td>
                        <span class="estado-badge estado-${pedido.estado}">
                            ${this.obtenerTextoEstado(pedido.estado)}
                        </span>
                        ${pedido.fechaCambioEstado ? `<br><small style="color: #666; font-size: 11px;">${this.formatearFechaColombia(pedido.fechaCambioEstado)}</small>` : ''}
                    </td>
                    <td>
                        ${pedido.estado === 'entregada' && pedido.fechaEntrega ? 
                            `<span style="color: #28a745; font-weight: bold;">${new Date(pedido.fechaEntrega).toLocaleDateString('es-CO', {
                                day: '2-digit', month: '2-digit', year: 'numeric'
                            })}</span>` : 
                            '<small style="color: #999;">-</small>'
                        }
                    </td>
                    <td>
                        <div style="max-width: 150px; overflow: hidden; text-overflow: ellipsis;">
                            ${pedido.programacion ? 
                                `<small style="color: #666;">${this.formatearProgramacion(pedido.programacion)}</small>` : 
                                '<small style="color: #999;">Sin programacin</small>'
                            }
                        </div>
                    </td>
                    <td>
                        <div style="max-width: 180px; overflow: hidden; text-overflow: ellipsis;" title="${ultimaNovedad}">
                            ${ultimaNovedad && ultimaNovedad !== 'Sin novedades' ? 
                                `<small style="color: #fd7e14;"><i class="fas fa-exclamation-triangle"></i> ${ultimaNovedad.substring(0, 40)}${ultimaNovedad.length > 40 ? '...' : ''}</small>` : 
                                '<small style="color: #999;">-</small>'
                            }
                        </div>
                    </td>
                    <td>
                        <div style="max-width: 180px; overflow: hidden; text-overflow: ellipsis;" title="${ultimaSolucion}">
                            ${ultimaSolucion && ultimaSolucion !== 'Sin solucin' ? 
                                `<small style="color: #28a745;"><i class="fas fa-check-circle"></i> ${ultimaSolucion.substring(0, 40)}${ultimaSolucion.length > 40 ? '...' : ''}</small>` : 
                                '<small style="color: #999;">-</small>'
                            }
                        </div>
                    </td>
                    <td style="text-align: center;">
                        ${novedadesCount > 0 || solucionesCount > 0 ? 
                            `<span class="novedades-count" style="background: #6c757d; color: white;" title="${novedadesCount} novedad(es), ${solucionesCount} solucin(es)">${novedadesCount}/${solucionesCount}</span>` : 
                            '<span style="color: #999;">0/0</span>'
                        }
                    </td>
                    <td>
                        <div style="display: inline-flex; gap: 8px; justify-content: center; align-items: center;">
                            <button data-pedido-id="${pedido.id}" data-action="detalle" title="Ver detalles" style="width: 38px; height: 38px; border: none; border-radius: 10px; cursor: pointer; display: flex; align-items: center; justify-content: center; background: linear-gradient(135deg, #3b82f6, #2563eb); color: white; box-shadow: 0 4px 12px rgba(59, 130, 246, 0.4); transition: all 0.2s ease;">
                                <i class="fas fa-eye"></i>
                            </button>
                            ${(this.sesionActual && this.sesionActual.esAdmin) ? 
                                `<button data-pedido-id="${pedido.id}" data-action="editar" title="Editar pedido" style="width: 38px; height: 38px; border: none; border-radius: 10px; cursor: pointer; display: flex; align-items: center; justify-content: center; background: linear-gradient(135deg, #f59e0b, #f97316); color: white; box-shadow: 0 4px 12px rgba(245, 158, 11, 0.4); transition: all 0.2s ease;">
                                    <i class="fas fa-edit"></i>
                                </button>` : ''
                            }
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
        
        // Renderizar cards móviles
        const cardsContainer = document.getElementById('cardsPedidosMobile');
        if (cardsContainer) {
            if (todosLosPedidos.length === 0) {
                cardsContainer.innerHTML = `
                    <div class="card-mobile-empty">
                        <i class="fas fa-inbox"></i>
                        <p>No hay pedidos para mostrar</p>
                    </div>
                `;
            } else {
                cardsContainer.innerHTML = pedidosPagina.map(pedido => {
                    const recaudo = parseFloat(pedido.recaudo || 0);
                    const domicilio = parseFloat(pedido.valorDomicilio || 0);
                    const totalPagar = parseFloat(pedido.totalPagar || 0);
                    const ciudadFormateada = pedido.ciudad ? pedido.ciudad.charAt(0).toUpperCase() + pedido.ciudad.slice(1) : 'N/A';
                    
                    return `
                    <div class="pedido-card-mobile estado-${pedido.estado}">
                        <div class="card-mobile-header">
                            <div class="card-mobile-guia">
                                <strong>#${pedido.id}</strong>
                                ${pedido.guia ? `<small>Guía: ${pedido.guia}</small>` : '<small>Sin guía</small>'}
                            </div>
                            <span class="estado-badge estado-${pedido.estado}">${this.obtenerTextoEstado(pedido.estado)}</span>
                        </div>
                        <div class="card-mobile-body">
                            <div class="card-mobile-row">
                                <i class="fas fa-user"></i>
                                <span><strong>${pedido.cliente || 'N/A'}</strong></span>
                            </div>
                            <div class="card-mobile-row">
                                <i class="fas fa-phone"></i>
                                <span>${pedido.celular || 'Sin teléfono'}</span>
                            </div>
                            <div class="card-mobile-row">
                                <i class="fas fa-store"></i>
                                <span>${pedido.tiendaNombre || pedido.tienda_nombre || 'Sin tienda'}</span>
                            </div>
                            <div class="card-mobile-row">
                                <i class="fas fa-map-marker-alt"></i>
                                <span>${ciudadFormateada}</span>
                            </div>
                            <div class="card-mobile-row">
                                <i class="fas fa-box"></i>
                                <span>${(pedido.producto || 'Sin producto').substring(0, 50)}${pedido.producto && pedido.producto.length > 50 ? '...' : ''}</span>
                            </div>
                            ${pedido.mensajero_nombre ? `
                            <div class="card-mobile-row">
                                <i class="fas fa-motorcycle"></i>
                                <span>${pedido.mensajero_nombre}</span>
                            </div>
                            ` : ''}
                            <div class="card-mobile-valores">
                                <div class="card-mobile-valor recaudo">
                                    <label>Recaudo</label>
                                    <span>$${this.formatearNumero(recaudo)}</span>
                                </div>
                                <div class="card-mobile-valor domicilio">
                                    <label>Domicilio</label>
                                    <span>$${this.formatearNumero(domicilio)}</span>
                                </div>
                                <div class="card-mobile-valor pagar">
                                    <label>A Pagar</label>
                                    <span>$${this.formatearNumero(totalPagar)}</span>
                                </div>
                            </div>
                        </div>
                        <div class="card-mobile-footer">
                            <button class="btn-ver" data-pedido-id="${pedido.id}" data-action="detalle">
                                <i class="fas fa-eye"></i> Ver
                            </button>
                            ${(this.sesionActual && this.sesionActual.esAdmin) ? 
                                `<button class="btn-editar" data-pedido-id="${pedido.id}" data-action="editar">
                                    <i class="fas fa-edit"></i> Editar
                                </button>` : ''
                            }
                        </div>
                    </div>
                    `;
                }).join('');
                
                // Configurar eventos de cards móviles
                this.configurarEventosCardsMobile();
            }
        }
        
        // Actualizar controles de paginacin
        this.actualizarControlesPaginacion();
        
        // Configurar eventos de la tabla despus de renderizar
        this.configurarEventosTabla();
    }
    
    // Configurar eventos de cards móviles
    configurarEventosCardsMobile() {
        const cardsContainer = document.getElementById('cardsPedidosMobile');
        if (!cardsContainer) return;
        
        cardsContainer.querySelectorAll('button[data-action="detalle"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const pedidoId = e.currentTarget.dataset.pedidoId;
                this.mostrarDetalles(pedidoId);
            });
        });
        
        cardsContainer.querySelectorAll('button[data-action="editar"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const pedidoId = e.currentTarget.dataset.pedidoId;
                this.mostrarFormulario(pedidoId);
            });
        });
    }

    // Funciones de paginacin
    calcularTotalPaginas() {
        this.totalPaginas = Math.ceil(this.pedidosActuales.length / this.pedidosPorPagina);
        if (this.totalPaginas < 1) this.totalPaginas = 1;
        
        // Asegurar que la pgina actual est en rango vlido
        if (this.paginaActual > this.totalPaginas) {
            this.paginaActual = this.totalPaginas;
        }
        if (this.paginaActual < 1) {
            this.paginaActual = 1;
        }
    }

    actualizarControlesPaginacion() {
        // Actualizar informacin de paginacin
        const totalPedidos = this.pedidosActuales.length;
        const inicio = totalPedidos === 0 ? 0 : (this.paginaActual - 1) * this.pedidosPorPagina + 1;
        const fin = Math.min(this.paginaActual * this.pedidosPorPagina, totalPedidos);
        
        const infoElement = document.getElementById('paginacionInfo');
        if (infoElement) {
            infoElement.textContent = `Mostrando ${inicio}-${fin} de ${totalPedidos} pedidos`;
        }

        // Actualizar botones anterior/siguiente
        const btnAnterior = document.getElementById('btnPaginaAnterior');
        const btnSiguiente = document.getElementById('btnPaginaSiguiente');
        
        if (btnAnterior) {
            btnAnterior.disabled = this.paginaActual <= 1;
        }
        if (btnSiguiente) {
            btnSiguiente.disabled = this.paginaActual >= this.totalPaginas;
        }

        // Actualizar input de ir a pgina
        const inputIrAPagina = document.getElementById('irAPaginaInput');
        if (inputIrAPagina) {
            inputIrAPagina.max = this.totalPaginas;
            inputIrAPagina.value = this.paginaActual;
        }

        // Generar nmeros de pgina
        this.generarNumerosPagina();
    }

    // Configurar eventos de la tabla despus de renderizar
    configurarEventosTabla() {
        // Event listeners para checkboxes de seleccin mltiple
        document.querySelectorAll('.pedido-checkbox').forEach(checkbox => {
            checkbox.addEventListener('change', (e) => {
                const pedidoId = e.target.dataset.pedidoId;
                this.togglePedidoSelection(pedidoId);
                console.log(' Checkbox cambiado para pedido:', pedidoId);
            });
        });

        // Event listeners para botones de accin
        document.querySelectorAll('.btn-accion[data-action="detalle"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const pedidoId = e.currentTarget.dataset.pedidoId;
                this.mostrarDetalles(pedidoId);
            });
        });

        document.querySelectorAll('.btn-accion[data-action="editar"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const pedidoId = e.currentTarget.dataset.pedidoId;
                this.mostrarFormulario(pedidoId);
            });
        });

        console.log(' Eventos de tabla configurados');
    }

    generarNumerosPagina() {
        const container = document.getElementById('numerosPaginas');
        if (!container) return;

        container.innerHTML = '';

        if (this.totalPaginas <= 1) return;

        const maxVisible = 7;
        let inicio = Math.max(1, this.paginaActual - Math.floor(maxVisible / 2));
        let fin = Math.min(this.totalPaginas, inicio + maxVisible - 1);

        // Ajustar si estamos cerca del final
        if (fin - inicio + 1 < maxVisible) {
            inicio = Math.max(1, fin - maxVisible + 1);
        }

        // Mostrar primera pgina si no est visible
        if (inicio > 1) {
            this.crearBotonPagina(1);
            if (inicio > 2) {
                this.crearPuntosSuspensivos();
            }
        }

        // Mostrar pginas del rango
        for (let i = inicio; i <= fin; i++) {
            this.crearBotonPagina(i);
        }

        // Mostrar ltima pgina si no est visible
        if (fin < this.totalPaginas) {
            if (fin < this.totalPaginas - 1) {
                this.crearPuntosSuspensivos();
            }
            this.crearBotonPagina(this.totalPaginas);
        }
    }

    crearBotonPagina(numeroPagina) {
        const container = document.getElementById('numerosPaginas');
        const boton = document.createElement('button');
        boton.className = `numero-pagina ${numeroPagina === this.paginaActual ? 'activo' : ''}`;
        boton.textContent = numeroPagina;
        boton.onclick = () => this.irAPagina(numeroPagina);
        container.appendChild(boton);
    }

    crearPuntosSuspensivos() {
        const container = document.getElementById('numerosPaginas');
        const span = document.createElement('span');
        span.className = 'numero-pagina puntos';
        span.textContent = '...';
        container.appendChild(span);
    }

    irAPagina(numeroPagina) {
        if (numeroPagina < 1 || numeroPagina > this.totalPaginas || numeroPagina === this.paginaActual) {
            return;
        }
        
        this.paginaActual = numeroPagina;
        this.renderizarTabla(this.pedidosActuales);
    }

    paginaAnterior() {
        this.irAPagina(this.paginaActual - 1);
    }

    paginaSiguiente() {
        this.irAPagina(this.paginaActual + 1);
    }

    cambiarRegistrosPorPagina(cantidad) {
        // Validar: mnimo 20, mximo 100
        cantidad = Math.max(20, Math.min(100, parseInt(cantidad) || 20));
        this.pedidosPorPagina = cantidad;
        localStorage.setItem('adminPedidosPorPagina', cantidad);
        this.paginaActual = 1;
        this.renderizarTabla(this.pedidosActuales);
        
        // Actualizar el selector
        const select = document.getElementById('selectRegistrosPorPagina');
        if (select) select.value = cantidad;
    }

    // Filtrar pedidos
    filtrarPedidos() {
        const searchTerm = document.getElementById('searchInput').value.toLowerCase();
        const filterTienda = (document.getElementById('filterTienda')?.value || '').toLowerCase().trim();
        const estadosSeleccionados = this.obtenerEstadosSeleccionadosFiltro();
        const filterFecha = document.getElementById('filterFecha').value;
        const colorSeleccionado = document.getElementById('filtroColor').value;
        const filtroMensajero = document.getElementById('filtroMensajero')?.value || '';

        const pedidosBodega = this.obtenerPedidosBodegaActual();
        const pedidosFiltrados = pedidosBodega.filter(pedido => {
            const matchSearch = !searchTerm || 
                (pedido.guia && pedido.guia.toLowerCase().includes(searchTerm)) ||
                (pedido.cliente && pedido.cliente.toLowerCase().includes(searchTerm)) ||
                (pedido.celular && pedido.celular.toLowerCase().includes(searchTerm));

            const matchTienda = !filterTienda ||
                (pedido.tiendaNombre || pedido.tienda_nombre || '').toLowerCase().includes(filterTienda);

            // Si no hay estados seleccionados, mostrar todos
            const matchEstado = estadosSeleccionados.length === 0 || estadosSeleccionados.includes(pedido.estado);

            // Filtro inteligente por fecha segn estado
            let matchFecha = true;
            if (filterFecha) {
                // Si hay un estado especfico seleccionado y fecha, filtrar por fecha del estado
                if (estadosSeleccionados.length === 1) {
                    const estadoSeleccionado = estadosSeleccionados[0];
                    matchFecha = this.pedidoCambioAEstadoEnFecha(pedido, estadoSeleccionado, filterFecha);
                } else {
                    // Si no hay estado especfico o hay mltiples, usar fecha de creacin
                    const fechaCreacion = this.convertirFechaAISO(pedido.fechaHoraSubida);
                    matchFecha = fechaCreacion === filterFecha;
                }
            }
            
            const matchColor = colorSeleccionado === '' || pedido.colorTag === colorSeleccionado;

            // Filtro por mensajero
            let matchMensajero = true;
            if (filtroMensajero === 'sin_asignar') {
                matchMensajero = !pedido.mensajero_id;
            } else if (filtroMensajero) {
                matchMensajero = String(pedido.mensajero_id) === filtroMensajero;
            }

            return matchSearch && matchTienda && matchEstado && matchFecha && matchColor && matchMensajero;
        });

        // Reiniciar paginacin al aplicar filtros
        this.paginaActual = 1;
        this.renderizarTabla(pedidosFiltrados);
    }

    // Funcin auxiliar para verificar si un pedido cambi a un estado en una fecha especfica
    pedidoCambioAEstadoEnFecha(pedido, estado, fecha) {
        console.log(' Verificando pedido:', pedido.id, 'Estado actual:', pedido.estado, 'Estado buscado:', estado, 'Fecha buscada:', fecha);
        
        // Primero verificar si el pedido est en el estado buscado
        if (pedido.estado !== estado) {
            console.log(' Pedido no est en estado', estado, '(est en', pedido.estado, ')');
            return false;
        }
        
        // Si el pedido est en el estado correcto, verificar la fecha
        console.log(' Pedido est en estado correcto, verificando fecha...');
        
        // ESPECIAL: Para estado "entregada", usar la columna fechaEntrega
        if (estado === 'entregada' && pedido.fechaEntrega) {
            const fechaEntrega = this.convertirFechaAISO(pedido.fechaEntrega);
            console.log(' Usando fecha de entrega especfica:', fechaEntrega, 'vs', fecha);
            console.log(' Fecha de entrega original:', pedido.fechaEntrega);
            const resultado = fechaEntrega === fecha;
            console.log(' Resultado de comparacin:', resultado);
            return resultado;
        }
        
        // 1. Verificar en el historial de estados (ms confiable)
        if (pedido.historialEstados && pedido.historialEstados.length > 0) {
            console.log(' Revisando historial:', pedido.historialEstados);
            
            // Buscar el ltimo cambio a este estado
            const cambiosAEstado = pedido.historialEstados.filter(h => h.estado === estado);
            if (cambiosAEstado.length > 0) {
                const ultimoCambio = cambiosAEstado[cambiosAEstado.length - 1]; // Tomar el ms reciente
                const fechaCambio = this.convertirFechaAISO(ultimoCambio.fecha);
                console.log(' Fecha del historial:', fechaCambio, 'vs', fecha);
                return fechaCambio === fecha;
            }
        }
        
        // 2. Fallback: usar fechaCambioEstado del pedido
        if (pedido.fechaCambioEstado) {
            const fechaCambio = this.convertirFechaAISO(pedido.fechaCambioEstado);
            console.log(' Fecha de cambio estado:', fechaCambio, 'vs', fecha);
            return fechaCambio === fecha;
        }
        
        // 3. Fallback final: usar fecha de creacin para estados iniciales
        if (estado === 'gestionada') {
            const fechaCreacion = this.convertirFechaAISO(pedido.fechaHoraSubida);
            console.log(' Fecha de creacin (para gestionada):', fechaCreacion, 'vs', fecha);
            return fechaCreacion === fecha;
        }
        
        console.log(' No se encontr fecha de cambio para el estado');
        return false;
    }

    // Convertir fecha a formato ISO (YYYY-MM-DD) para comparacin
    convertirFechaAISO(fecha) {
        if (!fecha) return null;
        
        const fechaObj = new Date(fecha);
        if (isNaN(fechaObj.getTime())) return null;
        
        // Convertir a formato YYYY-MM-DD
        return fechaObj.toISOString().split('T')[0];
    }

    obtenerEstadosSeleccionadosFiltro() {
        const checkboxes = document.querySelectorAll('#estadosFilterDropdown input[type="checkbox"]:checked');
        return Array.from(checkboxes).map(cb => cb.value);
    }

    // Exportar datos
    exportarDatos() {
        const bodegaCapitalizada = this.bodegaActual.charAt(0).toUpperCase() + 
            this.bodegaActual.slice(1).replace('-', '_');
        
        const pedidosBodega = this.obtenerPedidosBodegaActual();
        const dataStr = JSON.stringify(pedidosBodega, null, 2);
        const dataBlob = new Blob([dataStr], {type: 'application/json'});
        
        const link = document.createElement('a');
        link.href = URL.createObjectURL(dataBlob);
        link.download = `pedidos_${bodegaCapitalizada}_${new Date().toISOString().split('T')[0]}.json`;
        link.click();
        
        this.mostrarNotificacion(`Datos de ${bodegaCapitalizada} exportados exitosamente`, 'success');
    }

    // Exportar a Excel con filtros
    exportarAExcel(estadosSeleccionados = [], incluirFechaReparto = true, incluirHistorial = true, fechaEntrega = null, filtroTienda = '') {
        console.log(' Iniciando exportacin a Excel');
        console.log('Estados seleccionados:', estadosSeleccionados);
        console.log('Fecha de entrega para filtrar:', fechaEntrega);
        console.log('Filtro de tienda:', filtroTienda);
        
        let pedidos = this.obtenerPedidosBodegaActual();
        console.log('Todos los pedidos de la bodega:', pedidos);
        
        // Aplicar filtro de estados si se especifica
        if (estadosSeleccionados.length > 0) {
            pedidos = pedidos.filter(p => estadosSeleccionados.includes(p.estado));
            console.log('Pedidos despus del filtro de estado:', pedidos);
        }
        
        // Aplicar filtro de fecha de entrega solo para pedidos entregados
        if (fechaEntrega && estadosSeleccionados.includes('entregada')) {
            pedidos = pedidos.filter(p => {
                // Si es pedido entregado, verificar fecha
                if (p.estado === 'entregada') {
                    if (p.fechaEntrega) {
                        const fechaEntregaPedido = this.convertirFechaAISO(p.fechaEntrega);
                        console.log(`Pedido ${p.id}: fecha entrega ${fechaEntregaPedido} vs filtro ${fechaEntrega}`);
                        return fechaEntregaPedido === fechaEntrega;
                    }
                    // Si es entregado pero no tiene fechaEntrega, no incluir
                    return false;
                }
                // Mantener todos los otros estados sin filtro de fecha
                return true;
            });
            console.log('Pedidos despus del filtro de fecha de entrega:', pedidos);
        }

        // Aplicar filtro por tienda
        if (filtroTienda) {
            pedidos = pedidos.filter(p => {
                const nombre = (p.tiendaNombre || p.tienda_nombre || '').toLowerCase();
                const cedula = (p.tiendaCedula || p.tienda_cedula || '').toLowerCase();
                return nombre.includes(filtroTienda) || cedula.includes(filtroTienda);
            });
            console.log('Pedidos despus del filtro de tienda:', pedidos);
        }

        if (pedidos.length === 0) {
            console.log(' No hay pedidos para exportar');
            this.mostrarNotificacion('No hay pedidos para exportar con los filtros seleccionados', 'warning');
            return;
        }
        
        console.log(` Se exportarn ${pedidos.length} pedidos`);

        // Preparar datos bsicos para Excel
        console.log('Pedidos a exportar:', pedidos.length);
        
        const datosExcel = pedidos.map((pedido, index) => {
            console.log(`Procesando pedido ${index + 1}/${pedidos.length}:`, pedido.id);
            
            try {
                // Formatear fecha de forma segura
                let fechaFormateada = '';
                try {
                    if (pedido.fechaHoraSubida) {
                        const fecha = new Date(pedido.fechaHoraSubida);
                        if (!isNaN(fecha.getTime())) {
                            fechaFormateada = fecha.toLocaleDateString('es-CO') + ' ' + fecha.toLocaleTimeString('es-CO');
                        }
                    }
                } catch (e) {
                    console.warn('Error formateando fecha:', e);
                    fechaFormateada = pedido.fechaHoraSubida || '';
                }
                
                // Formatear fecha de entrega si existe
                let fechaEntregaFormateada = '';
                try {
                    if (pedido.estado === 'entregada' && pedido.fechaEntrega) {
                        const fechaEnt = new Date(pedido.fechaEntrega);
                        if (!isNaN(fechaEnt.getTime())) {
                            fechaEntregaFormateada = fechaEnt.toLocaleDateString('es-CO');
                        }
                    }
                } catch (e) {
                    console.warn('Error formateando fecha de entrega:', e);
                    fechaEntregaFormateada = '';
                }
                
                const fila = {
                    'ID': String(pedido.id || ''),
                    'Gua': String(pedido.guia || ''),
                    'Fecha Subida': fechaFormateada,
                    'Cliente': String(pedido.cliente || ''),
                    'Tienda': String(pedido.tiendaNombre || pedido.tienda_nombre || ''),
                    'Celular': String(pedido.celular || ''),
                    'Direccin': String(pedido.direccion || ''),
                    'Ciudad': String(pedido.ciudad || ''),
                    'Producto': String(pedido.producto || ''),
                    'Estado': String(pedido.estado || '').toUpperCase(),
                    'Fecha de Entrega': fechaEntregaFormateada || '-',
                    'ltima Novedad': this.obtenerUltimaNovedad(pedido),
                    'ltima Solucin': this.obtenerUltimaSolucion(pedido),
                    'Recaudo': `$${(pedido.recaudo || 0).toLocaleString('es-CO')}`,
                    'Valor Domicilio': `$${(pedido.valorDomicilio || 0).toLocaleString('es-CO')}`,
                    'Total a Pagar': `$${(pedido.totalPagar || 0).toLocaleString('es-CO')}`
                };
                
                console.log(` Fila ${index + 1} generada`);
                return fila;
                
            } catch (error) {
                console.error(` Error procesando pedido ${index + 1}:`, error);
                // Devolver fila bsica en caso de error
                return {
                    'ID': String(pedido.id || ''),
                    'Gua': String(pedido.guia || ''),
                    'Fecha Subida': String(pedido.fechaHoraSubida || ''),
                    'Cliente': String(pedido.cliente || ''),
                    'Tienda': String(pedido.tiendaNombre || pedido.tienda_nombre || ''),
                    'Celular': String(pedido.celular || ''),
                    'Direccin': String(pedido.direccion || ''),
                    'Ciudad': String(pedido.ciudad || ''),
                    'Producto': String(pedido.producto || ''),
                    'Estado': String(pedido.estado || '').toUpperCase(),
                    'Recaudo': '$0',
                    'Valor Domicilio': '$0',
                    'Total a Pagar': '$0'
                };
            }
        });
        
        console.log(' Datos Excel generados:', datosExcel.length, 'filas');

        // Crear libro de Excel
        const workbook = XLSX.utils.book_new();
        const worksheet = XLSX.utils.json_to_sheet(datosExcel);

        // Ajustar ancho de columnas para datos bsicos
        const columnWidths = [
            { wch: 10 }, // ID
            { wch: 20 }, // Gua
            { wch: 18 }, // Fecha Subida
            { wch: 25 }, // Cliente
            { wch: 25 }, // Tienda
            { wch: 15 }, // Celular
            { wch: 35 }, // Direccin
            { wch: 15 }, // Ciudad
            { wch: 30 }, // Producto
            { wch: 12 }, // Estado
            { wch: 15 }, // Recaudo
            { wch: 15 }, // Valor Domicilio
            { wch: 15 }, // Total a Pagar
        ];

        worksheet['!cols'] = columnWidths;

        // Agregar hoja al libro (mximo 31 caracteres)
        const bodegaCapitalizada = this.bodegaActual.charAt(0).toUpperCase() + 
            this.bodegaActual.slice(1);
        
        let nombreHoja = bodegaCapitalizada;
        if (estadosSeleccionados.length > 0) {
            if (estadosSeleccionados.length === 1) {
                const estadoCorto = estadosSeleccionados[0].substring(0, 10).toUpperCase();
                nombreHoja += `_${estadoCorto}`;
            } else if (estadosSeleccionados.length <= 3) {
                const estadosCortos = estadosSeleccionados.map(e => e.substring(0, 3).toUpperCase()).join('_');
                nombreHoja += `_${estadosCortos}`;
            } else {
                nombreHoja += `_${estadosSeleccionados.length}EST`;
            }
        }
        
        // Asegurar que no exceda 31 caracteres
        if (nombreHoja.length > 31) {
            nombreHoja = nombreHoja.substring(0, 31);
        }
        
        console.log(' Nombre de hoja Excel:', nombreHoja, `(${nombreHoja.length} caracteres)`);
        
        XLSX.utils.book_append_sheet(workbook, worksheet, nombreHoja);

        // Generar y descargar archivo
        const fecha = new Date().toISOString().split('T')[0];
        const bodegaLimpia = this.bodegaActual.replace(/[^a-zA-Z0-9]/g, '');
        let nombreArchivo = `pedidos_${bodegaLimpia}_${fecha}`;
        
        if (estadosSeleccionados.length > 0 && estadosSeleccionados.length <= 3) {
            const estadosLimpios = estadosSeleccionados.map(e => e.replace(/[^a-zA-Z0-9]/g, '')).join('_');
            nombreArchivo += `_${estadosLimpios}`;
        } else if (estadosSeleccionados.length > 3) {
            nombreArchivo += `_${estadosSeleccionados.length}estados`;
        }
        
        nombreArchivo += '.xlsx';

        console.log(' Generando archivo:', nombreArchivo);
        console.log(' Workbook:', workbook);
        
        try {
            XLSX.writeFile(workbook, nombreArchivo);
            console.log(' Archivo Excel generado exitosamente');
        } catch (error) {
            console.error(' Error al generar el archivo:', error);
            this.mostrarNotificacion('Error al generar el archivo Excel: ' + error.message, 'error');
            return;
        }

        // Mostrar notificacin de xito
        let mensaje = `${pedidos.length} pedidos de ${bodegaCapitalizada} exportados a Excel`;
        if (estadosSeleccionados.length > 0) {
            if (estadosSeleccionados.length === 1) {
                mensaje += ` (Estado: ${estadosSeleccionados[0].toUpperCase()})`;
            } else {
                mensaje += ` (Estados: ${estadosSeleccionados.map(e => e.toUpperCase()).join(', ')})`;
            }
        }
        this.mostrarNotificacion(mensaje, 'success');
    }

    // Exportar todas las bodegas
    exportarTodasBodegas() {
        const dataStr = JSON.stringify(this.pedidosPorBodega, null, 2);
        const dataBlob = new Blob([dataStr], {type: 'application/json'});
        
        const link = document.createElement('a');
        link.href = URL.createObjectURL(dataBlob);
        link.download = `pedidos_todas_bodegas_${new Date().toISOString().split('T')[0]}.json`;
        link.click();
        
        this.mostrarNotificacion('Datos de todas las bodegas exportados exitosamente', 'success');
    }

    // Mostrar modal de importacin
    mostrarImportar() {
        console.log(' Abriendo modal de importacin...');
        const modal = document.getElementById('importarModal');
        modal.style.display = 'block';
        document.body.style.overflow = 'hidden';
        
        // Limpiar formulario
        const fileInput = document.getElementById('fileInput');
        fileInput.value = '';
        document.getElementById('archivoInfo').style.display = 'none';
        document.getElementById('vistaPrevia').style.display = 'none';
        document.getElementById('btnImportar').disabled = true;
        
        console.log(' FileInput encontrado:', !!fileInput);
        
        // Reconfigurar event listener del fileInput para asegurar que funcione
        // Remover cualquier listener previo y agregar uno nuevo
        const newFileInput = fileInput.cloneNode(true);
        fileInput.parentNode.replaceChild(newFileInput, fileInput);
        newFileInput.addEventListener('change', manejarArchivoSeleccionado);
        
        // Tambin reconfigurar el uploadBox para que use el nuevo input
        const uploadBox = document.getElementById('uploadBox');
        if (uploadBox) {
            // Remover listeners previos del uploadBox
            const newUploadBox = uploadBox.cloneNode(true);
            uploadBox.parentNode.replaceChild(newUploadBox, uploadBox);
            newUploadBox.addEventListener('click', () => {
                console.log(' UploadBox clicked, abriendo selector de archivos...');
                document.getElementById('fileInput').click();
            });
        }
        
        console.log(' Modal de importacin abierto, event listeners reconfigurados');
    }

    // Cerrar modal de importacin
    cerrarImportarModal() {
        const modal = document.getElementById('importarModal');
        modal.style.display = 'none';
        document.body.style.overflow = 'auto';
    }

    // Procesar archivo importado
    procesarArchivoImportado(archivo, datosPreparados) {
        let pedidosImportados = 0;
        let errores = [];

        datosPreparados.forEach((fila, index) => {
            try {
                // Debug de datos de entrada
                console.log(` DEBUG: Fila ${index + 1}:`, fila);
                console.log(` DEBUG: Celular (fila[1]):`, fila[1]);
                console.log(` DEBUG: Recaudo (fila[5]):`, fila[5]);
                
                // Mapear columnas segn el formato esperado
                const pedido = {
                    fechaHoraSubida: pedidosManager.obtenerFechaHoraLocal(),
                    fechaReparto: '',
                    guia: fila[0] || '', // Domicilio (Gua)
                    cliente: fila[2] || '', // Cliente
                    celular: fila[1] || '', // Contacto (Celular)
                    direccion: fila[3] || '', // Direccin
                    ciudad: this.normalizarCiudad(fila[4]) || this.bodegaActual, // Ciudad
                    producto: fila[6] || '', // Contiene (Producto)
                    recaudo: this.parseNumber(fila[5]) || 0, // Recauda
                    valorDomicilio: this.obtenerValorDomicilio(this.normalizarCiudad(fila[4])),
                    totalPagar: 0, // Se calcular despus
                    estado: fila[7] ? fila[7].toLowerCase() : 'gestionada', // Estado (columna 8, opcional)
                    programacion: '',
                    usuario_id: this.sesionActual?.id || null, // ID del usuario que est creando el pedido
                    novedades: [
                        { novedad: '', solucion: '', fechaNovedad: '', fechaSolucion: '' },
                        { novedad: '', solucion: '', fechaNovedad: '', fechaSolucion: '' },
                        { novedad: '', solucion: '', fechaNovedad: '', fechaSolucion: '' }
                    ]
                };

                // Manejar fecha de estado personalizada (columna 9, opcional)
                let fechaEstado = null;
                if (fila[8] && fila[8].trim() !== '') {
                    // Intentar parsear la fecha del archivo
                    const fechaTexto = fila[8].trim();
                    console.log(' Parseando fecha del archivo:', fechaTexto);
                    
                    // Formatos soportados: YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY
                    const formatosFecha = [
                        /^(\d{4})-(\d{2})-(\d{2})$/, // 2025-11-25
                        /^(\d{2})\/(\d{2})\/(\d{4})$/, // 25/11/2025
                        /^(\d{2})-(\d{2})-(\d{4})$/ // 25-11-2025
                    ];
                    
                    for (const formato of formatosFecha) {
                        const match = fechaTexto.match(formato);
                        if (match) {
                            let year, month, day;
                            if (formato === formatosFecha[0]) {
                                // YYYY-MM-DD
                                [, year, month, day] = match;
                            } else {
                                // DD/MM/YYYY o DD-MM-YYYY
                                [, day, month, year] = match;
                            }
                            
                            const fechaObj = new Date(year, month - 1, day, 12, 0, 0); // 12:00 PM
                            if (!isNaN(fechaObj.getTime())) {
                                fechaEstado = fechaObj.toISOString();
                                console.log(' Fecha parseada correctamente:', fechaEstado);
                                break;
                            }
                        }
                    }
                    
                    if (!fechaEstado) {
                        console.warn(' No se pudo parsear la fecha:', fechaTexto, 'usando fecha actual');
                    }
                }

                // Calcular total
                pedido.totalPagar = pedido.recaudo - pedido.valorDomicilio;

                // Validar datos mnimos requeridos
                if (!pedido.cliente || !pedido.celular || !pedido.direccion) {
                    errores.push(`Fila ${index + 1}: Faltan datos obligatorios (Cliente, Celular o Direccin)`);
                    return;
                }

                // Usar la gua como ID en lugar de generar uno automtico
                pedido.id = pedido.guia || this.generarIdPedido();
                
                // Determinar bodega segn la ciudad del pedido
                let bodegaDestino = this.bodegaActual; // Por defecto
                
                if (pedido.ciudad) {
                    const ciudadNormalizada = pedido.ciudad.toLowerCase().replace(/\s+/g, '-');
                    // Verificar si existe una bodega para esta ciudad
                    if (this.bodegas.includes(ciudadNormalizada)) {
                        bodegaDestino = ciudadNormalizada;
                    }
                    // Para ciudades especficas, mapear a bodegas conocidas
                    else if (ciudadNormalizada.includes('cali') || ciudadNormalizada === 'jamundi' || ciudadNormalizada === 'palmira' || ciudadNormalizada === 'rozo') {
                        bodegaDestino = 'cali';
                    }
                }
                
                pedido.bodega = bodegaDestino;
                console.log(` Pedido ${pedido.id} (${pedido.ciudad})  Bodega: ${bodegaDestino}`);
                
                // Usar fecha personalizada si est disponible, sino fecha actual
                const fechaParaEstado = fechaEstado || new Date().toISOString();
                pedido.fechaCambioEstado = fechaParaEstado;
                
                // Si hay estado especfico en el archivo, crear historial con fecha personalizada
                pedido.historialEstados = [{
                    estado: pedido.estado,
                    fecha: fechaParaEstado,
                    usuario: fechaEstado ? 'Importacin con fecha' : 'Importacin'
                }];

                if (!this.pedidosPorBodega[bodegaDestino]) {
                    this.pedidosPorBodega[bodegaDestino] = [];
                }

                this.pedidosPorBodega[bodegaDestino].unshift(pedido);
                pedidosImportados++;

            } catch (error) {
                errores.push(`Fila ${index + 1}: Error al procesar - ${error.message}`);
            }
        });

        // Guardar y actualizar vista
        this.guardarPedidos();
        this.actualizarEstadisticas();
        this.renderizarTabla();
        this.cerrarImportarModal();

        // Mostrar resultado
        let mensaje = `Se importaron ${pedidosImportados} pedidos exitosamente`;
        if (errores.length > 0) {
            mensaje += `\n\nErrores encontrados:\n${errores.slice(0, 5).join('\n')}`;
            if (errores.length > 5) {
                mensaje += `\n... y ${errores.length - 5} errores ms`;
            }
        }

        this.mostrarNotificacion(mensaje, pedidosImportados > 0 ? 'success' : 'warning');
    }

    // Normalizar nombre de ciudad
    normalizarCiudad(ciudad) {
        if (!ciudad) return '';
        
        const ciudadOriginal = ciudad.trim();
        
        // Primero buscar si existe exactamente en las ciudades configuradas
        const ciudadConfigurada = this.ciudades.find(c => 
            c.nombre.toLowerCase() === ciudadOriginal.toLowerCase()
        );
        
        if (ciudadConfigurada) {
            return ciudadConfigurada.nombre; // Devolver el nombre exacto como est configurado
        }
        
        // Si no existe, normalizar y buscar coincidencias
        // Si no existe, normalizar y buscar coincidencias
        const ciudadLimpia = ciudadOriginal.toLowerCase()
            .replace(/[\u00e1\u00e0\u00e2\u00e4]/g, 'a')
            .replace(/[\u00e9\u00e8\u00ea\u00eb]/g, 'e')
            .replace(/[\u00ed\u00ec\u00ee\u00ef]/g, 'i')
            .replace(/[\u00f3\u00f2\u00f4\u00f6]/g, 'o')
            .replace(/[\u00fa\u00f9\u00fb\u00fc]/g, 'u')
            .replace(/[\u00f1]/g, 'n');

        // Mapear ciudades comunes solo si no estan configuradas
        const mapeoCiudades = {
            'cali': 'Cali',
            'bogota': 'Bogota',
            'bogot': 'Bogota',
            'medellin': 'Medellin',
            'medelln': 'Medellin',
            'barranquilla': 'Barranquilla',
            'cartagena': 'Cartagena',
            'bucaramanga': 'Bucaramanga',
            'pereira': 'Pereira',
            'ibague': 'Ibague',
            'ibagu': 'Ibague',
            'cucuta': 'Cucuta',
            'ccuta': 'Cucuta',
            'santa marta': 'Santa Marta',
            'santamarta': 'Santa Marta',
            'neiva': 'Neiva',
            'valledupar': 'Valledupar',
            'manizales': 'Manizales',
            'pasto': 'Pasto',
            'popayan': 'Popayan',
            'popayn': 'Popayan',
            'tunja': 'Tunja'
        };

        return mapeoCiudades[ciudadLimpia] || ciudadOriginal;
    }

    // Obtener valor de domicilio para una ciudad
    obtenerValorDomicilio(ciudad) {
        if (!ciudad) return 4000;
        
        // Buscar en las ciudades configuradas por nombre exacto
        const ciudadConfigurada = this.ciudades.find(c => 
            c.nombre.toLowerCase() === ciudad.toLowerCase()
        );
        
        if (ciudadConfigurada && ciudadConfigurada.valorDomicilio) {
            return ciudadConfigurada.valorDomicilio;
        }
        
        // Si no encuentra por nombre exacto, buscar por coincidencia parcial
        const ciudadParcial = this.ciudades.find(c => 
            c.nombre.toLowerCase().includes(ciudad.toLowerCase()) ||
            ciudad.toLowerCase().includes(c.nombre.toLowerCase())
        );
        
        if (ciudadParcial && ciudadParcial.valorDomicilio) {
            return ciudadParcial.valorDomicilio;
        }
        
        // Como ltima opcin, usar la funcin anterior
        const valorConfiguracion = this.obtenerValorDomicilioPorCiudad(ciudad);
        if (valorConfiguracion > 0) {
            return valorConfiguracion;
        }
        
        // Si no est en configuracin, usar valores por defecto
        return valoresDomicilio[ciudad] || 4000;
    }

    // Parsear nmero desde string
    parseNumber(valor) {
        if (!valor) return 0;
        
        // Convertir a string para procesamiento
        const valorStr = valor.toString().trim();
        
        // Si est vaco, retornar 0
        if (valorStr === '') return 0;
        
        console.log(' DEBUG: parseNumber entrada:', valorStr);
        
        // En Colombia se usa punto para miles y coma para decimales
        // Ejemplos: 40.000 = 40000, 40.000,50 = 40000.50
        let numeroLimpio;
        
        if (valorStr.includes(',')) {
            // Tiene decimales: 40.000,50 -> 40000.50
            const partes = valorStr.split(',');
            const entero = partes[0].replace(/\./g, ''); // Quitar puntos de miles
            const decimal = partes[1];
            numeroLimpio = `${entero}.${decimal}`;
        } else {
            // Solo entero con separador de miles: 40.000 -> 40000
            numeroLimpio = valorStr.replace(/\./g, '');
        }
        
        const resultado = parseFloat(numeroLimpio) || 0;
        console.log(' DEBUG: parseNumber salida:', resultado);
        return resultado;
    }

    // Obtener la novedad ms actualizada (prioriza soluciones sobre novedades)
    obtenerUltimaNovedadSolucion(pedido) {
        if (!pedido.novedades || !Array.isArray(pedido.novedades)) {
            return '';
        }

        // Buscar la solucin ms reciente (de la ltima hacia la primera)
        for (let i = pedido.novedades.length - 1; i >= 0; i--) {
            const novedad = pedido.novedades[i];
            if (novedad.solucion && novedad.solucion.trim() !== '') {
                return ` ${novedad.solucion}`;
            }
        }

        // Si no hay soluciones, buscar la novedad ms reciente
        for (let i = pedido.novedades.length - 1; i >= 0; i--) {
            const novedad = pedido.novedades[i];
            if (novedad.novedad && novedad.novedad.trim() !== '') {
                return ` ${novedad.novedad}`;
            }
        }

        return 'Sin novedades';
    }

    // Obtener solo la ltima novedad (para exportacin)
    obtenerUltimaNovedad(pedido) {
        if (!pedido.novedades || !Array.isArray(pedido.novedades)) {
            return 'Sin novedades';
        }

        // Buscar la novedad ms reciente (de la ltima hacia la primera)
        for (let i = pedido.novedades.length - 1; i >= 0; i--) {
            const novedad = pedido.novedades[i];
            if (novedad.novedad && novedad.novedad.trim() !== '') {
                return novedad.novedad.trim();
            }
        }

        return 'Sin novedades';
    }

    // Obtener solo la ltima solucin (para exportacin)
    obtenerUltimaSolucion(pedido) {
        if (!pedido.novedades || !Array.isArray(pedido.novedades)) {
            return 'Sin solucin';
        }

        // Buscar la solucin ms reciente (de la ltima hacia la primera)
        for (let i = pedido.novedades.length - 1; i >= 0; i--) {
            const novedad = pedido.novedades[i];
            if (novedad.solucion && novedad.solucion.trim() !== '') {
                return novedad.solucion.trim();
            }
        }

        return 'Sin solucin';
    }

    // Formatear programacin (puede ser texto o fecha)
    formatearProgramacion(programacion) {
        if (!programacion) return 'Sin programacin';
        
        // Si es una fecha ISO (contiene T y Z o +), formatearla
        if (programacion.includes('T') && (programacion.includes('Z') || programacion.includes('+'))) {
            try {
                const fecha = new Date(programacion);
                if (!isNaN(fecha.getTime())) {
                    return fecha.toLocaleDateString('es-CO', {
                        weekday: 'long',
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric'
                    });
                }
            } catch (e) {
                // Si falla, devolver el texto original
            }
        }
        
        // Si es texto normal, devolverlo tal cual
        return programacion;
    }

    // Utilidades
    formatearFecha(fecha) {
        const fechaObj = this.normalizarFecha(fecha);
        
        // Si la fecha incluye hora especfica (no es medianoche), mostrar fecha y hora
        if (fechaObj.getHours() !== 0 || fechaObj.getMinutes() !== 0) {
            return fechaObj.toLocaleDateString('es-ES', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        } else {
            // Si es medianoche, solo mostrar fecha
            return fechaObj.toLocaleDateString('es-ES', {
                year: 'numeric',
                month: 'short',
                day: 'numeric'
            });
        }
    }

    normalizarFecha(fecha) {
        if (!fecha) return new Date('');
        if (typeof fecha === 'string') {
            // Normalizar formato PostgreSQL "YYYY-MM-DD HH:mm:ss" -> "YYYY-MM-DDTHH:mm:ss"
            if (fecha.includes(' ') && !fecha.includes('T')) {
                return new Date(fecha.replace(' ', 'T'));
            }
        }
        return new Date(fecha);
    }

    formatearFechaHora(fecha) {
        const fechaObj = this.normalizarFecha(fecha);
        if (isNaN(fechaObj.getTime())) return 'Sin fecha';
        return fechaObj.toLocaleString('es-CO', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    filtrarHistorialEstados(historial) {
        if (!Array.isArray(historial)) return [];

        // Regla visual: si hay "aplazada" y "novedad" muy cercanas en tiempo,
        // mostrar solo "aplazada" (aplazada se maneja internamente como novedad).
        const resultado = [];
        const ventanaMs = 2 * 60 * 1000; // 2 minutos

        // Precalcular aplazadas
        const aplazadas = historial
            .filter(h => h.estado_nuevo === 'aplazada')
            .map(h => ({
                ...h,
                _ts: this.normalizarFecha(h.fecha).getTime(),
                _usuario: h.usuario || ''
            }))
            .filter(h => !isNaN(h._ts));

        historial.forEach((item) => {
            if (item.estado_nuevo === 'novedad') {
                const ts = this.normalizarFecha(item.fecha).getTime();
                const usuario = item.usuario || '';
                const hayAplazadaCercana = aplazadas.some(a => {
                    if (usuario && a._usuario && usuario !== a._usuario) return false;
                    return Math.abs(a._ts - ts) <= ventanaMs;
                });

                if (hayAplazadaCercana) {
                    return; // ocultar novedad duplicada
                }
            }

            resultado.push(item);
        });

        return resultado;
    }

    calcularTiempoTranscurrido(fecha) {
        if (!fecha) return 'Sin fecha';
        
        const ahora = new Date();
        const fechaCreacion = new Date(fecha);
        
        // Verificar si la fecha es vlida
        if (isNaN(fechaCreacion.getTime())) {
            return 'Fecha invlida';
        }
        
        const diff = ahora - fechaCreacion;
        const minutos = Math.floor(diff / (1000 * 60));
        const horas = Math.floor(diff / (1000 * 60 * 60));
        const dias = Math.floor(diff / (1000 * 60 * 60 * 24));
        
        // Si la diferencia es negativa, significa fecha futura
        if (diff < 0) {
            return 'Fecha futura';
        }
        
        if (minutos < 60) {
            if (minutos <= 0) return 'Ahora mismo';
            return `Hace ${minutos} minuto${minutos !== 1 ? 's' : ''}`;
        }
        
        if (horas < 24) {
            return `Hace ${horas} hora${horas !== 1 ? 's' : ''}`;
        }
        
        if (dias === 0) return 'Hoy';
        if (dias === 1) return 'Ayer';
        return `Hace ${dias} das`;
    }

    formatearNumero(numero) {
        return new Intl.NumberFormat('es-CO').format(numero);
    }

    // Funcin para obtener fecha y hora local en formato datetime-local
    obtenerFechaHoraLocal() {
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        const hours = String(now.getHours()).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        return `${year}-${month}-${day}T${hours}:${minutes}`;
    }

    obtenerTextoEstado(estado) {
        const estados = {
            devuelta: 'DEVUELTA',
            devolucion: 'DEVOLUCIN',
            cancelado: 'CANCELADO',
            gestionada: 'GESTIONADA',
            reparto: 'REPARTO',
            entregada: 'ENTREGADA',
            aplazada: 'APLAZADA',
            novedad: 'NOVEDAD',
            pagado: 'PAGADO',
            solucionado: 'SOLUCIONADO'
        };
        return estados[estado] || estado.toUpperCase();
    }

    mostrarNotificacion(mensaje, tipo = 'info') {
        // Crear elemento de notificacin
        const notification = document.createElement('div');
        notification.className = `notification notification-${tipo}`;
        
        // Colores segn el tipo
        const colores = {
            'success': '#28a745',
            'warning': '#ffc107', 
            'error': '#dc3545',
            'info': '#17a2b8'
        };
        
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 15px 20px;
            background-color: ${colores[tipo] || colores.info};
            color: ${tipo === 'warning' ? '#212529' : 'white'};
            border-radius: 5px;
            box-shadow: 0 4px 15px rgba(0,0,0,0.2);
            z-index: 10000;
            opacity: 0;
            transform: translateX(100%);
            transition: all 0.3s ease;
            font-weight: 500;
        `;
        notification.innerHTML = `
            <i class="fas fa-${tipo === 'success' ? 'check' : tipo === 'warning' ? 'exclamation-triangle' : tipo === 'error' ? 'times' : 'info-circle'}"></i>
            ${mensaje}
        `;

        document.body.appendChild(notification);

        // Mostrar notificacin
        setTimeout(() => {
            notification.style.opacity = '1';
            notification.style.transform = 'translateX(0)';
        }, 100);

        // Ocultar y eliminar despus de 3 segundos
        setTimeout(() => {
            notification.style.opacity = '0';
            notification.style.transform = 'translateX(100%)';
            setTimeout(() => {
                document.body.removeChild(notification);
            }, 300);
        }, 3000);
    }

    // === GESTIN DE CIUDADES ===
    
    async cargarCiudades() {
        try {
            // Admin ve todos los campos (costo_bodega y valor_domicilio)
            const response = await fetch('http://localhost:3000/api/ciudades?tipoUsuario=admin');
            if (response.ok) {
                this.ciudades = await response.json();
                console.log('Ciudades cargadas desde API:', this.ciudades);
            } else {
                throw new Error('Error al cargar ciudades desde API');
            }
        } catch (error) {
            console.error('Error al cargar ciudades:', error);
            this.ciudades = [];
        }
    }
    
    obtenerValorDomicilioPorCiudad(nombreCiudad) {
        if (!nombreCiudad) return 0;
        
        const ciudad = this.ciudades.find(c => 
            c.activa && c.nombre.toLowerCase() === nombreCiudad.toLowerCase()
        );
        
        return ciudad ? ciudad.valor_domicilio : 0;
    }
    
    actualizarOpcionesCiudades() {
        const ciudadSelect = document.getElementById('ciudad');
        if (!ciudadSelect) return;
        
        // Limpiar opciones existentes
        ciudadSelect.innerHTML = '';
        
        // Crear un Set para almacenar todas las ciudades nicas
        const ciudadesUnicas = new Set();
        
        // Agregar ciudades activas de la configuracin
        this.ciudades
            .filter(c => c.activa)
            .forEach(ciudad => {
                const nombreNormalizado = ciudad.nombre.toLowerCase().replace(/\s+/g, '-');
                ciudadesUnicas.add({
                    value: nombreNormalizado,
                    text: ciudad.nombre
                });
            });
        
        // Agregar ciudades que aparecen en los pedidos existentes
        Object.values(this.pedidosPorBodega).forEach(pedidos => {
            pedidos.forEach(pedido => {
                if (pedido.ciudad && pedido.ciudad.trim()) {
                    const ciudadNormalizada = pedido.ciudad.toLowerCase().trim();
                    const ciudadTexto = pedido.ciudad.charAt(0).toUpperCase() + pedido.ciudad.slice(1);
                    ciudadesUnicas.add({
                        value: ciudadNormalizada,
                        text: ciudadTexto
                    });
                }
            });
        });
        
        // Si no hay ciudades, usar las bodegas como opciones
        if (ciudadesUnicas.size === 0) {
            this.bodegas.forEach(bodega => {
                ciudadesUnicas.add({
                    value: bodega,
                    text: bodega.charAt(0).toUpperCase() + bodega.slice(1).replace('-', ' ')
                });
            });
        }
        
        // Convertir Set a Array y ordenar
        const ciudadesArray = Array.from(ciudadesUnicas).sort((a, b) => a.text.localeCompare(b.text));
        
        // Agregar opciones al select
        ciudadesArray.forEach(ciudad => {
            const option = document.createElement('option');
            option.value = ciudad.value;
            option.textContent = ciudad.text;
            ciudadSelect.appendChild(option);
        });
        
        console.log(' Opciones de ciudades actualizadas:', ciudadesArray.map(c => c.text));
    }
    
    configurarEventosConfiguracion() {
        // Botn de configuracin
        const btnConfiguracion = document.getElementById('btnConfiguracion');
        if (btnConfiguracion) {
            btnConfiguracion.addEventListener('click', () => this.abrirConfiguracion());
        }
        
        // Tabs de configuracin
        const tabBtns = document.querySelectorAll('.config-tab-btn');
        tabBtns.forEach(btn => {
            btn.addEventListener('click', () => this.cambiarTabConfiguracion(btn.dataset.tab));
        });
        
        // Modal de ciudades - cerrar al hacer clic fuera
        window.addEventListener('click', (e) => {
            const ciudadModal = document.getElementById('ciudadModal');
            if (e.target === ciudadModal) {
                this.cerrarCiudadModal();
            }
            
            const bodegaModal = document.getElementById('bodegaModal');
            if (e.target === bodegaModal) {
                cerrarBodegaModal();
            }

            const mensajeroModal = document.getElementById('mensajeroModal');
            if (e.target === mensajeroModal) {
                this.cerrarModalMensajero();
            }
        });
        
        // Botn agregar ciudad
        const btnAgregarCiudad = document.getElementById('btnAgregarCiudad');
        if (btnAgregarCiudad) {
            btnAgregarCiudad.addEventListener('click', () => this.mostrarFormularioCiudad());
        }
        
        // Botn cancelar edicin
        const btnCancelarCiudad = document.getElementById('btnCancelarCiudad');
        if (btnCancelarCiudad) {
            btnCancelarCiudad.addEventListener('click', () => this.cancelarEdicionCiudad());
        }
        
        // Import de ciudades
        const inputImportCiudades = document.getElementById('inputImportCiudades');
        if (inputImportCiudades) {
            inputImportCiudades.addEventListener('change', (e) => this.procesarArchivoCiudades(e));
        }

        // Mensajeros
        const btnCrearMensajero = document.getElementById('btnCrearMensajero');
        if (btnCrearMensajero) {
            btnCrearMensajero.addEventListener('click', () => this.mostrarModalMensajero());
        }

        const filtroMensajeros = document.getElementById('filtroMensajeros');
        if (filtroMensajeros) {
            filtroMensajeros.addEventListener('input', () => this.filtrarMensajeros());
        }

        const btnGuardarMensajeroModal = document.getElementById('btnGuardarMensajeroModal');
        if (btnGuardarMensajeroModal) {
            btnGuardarMensajeroModal.addEventListener('click', () => this.guardarMensajero());
        }

        const btnCancelarMensajeroModal = document.getElementById('btnCancelarMensajeroModal');
        if (btnCancelarMensajeroModal) {
            btnCancelarMensajeroModal.addEventListener('click', () => this.cerrarModalMensajero());
        }

        const cerrarMensajeroModalX = document.getElementById('cerrarMensajeroModalX');
        if (cerrarMensajeroModalX) {
            cerrarMensajeroModalX.addEventListener('click', () => this.cerrarModalMensajero());
        }
    }
    
    // Configurar eventos para el sistema de colores
    configurarEventosColores() {
        // Click derecho en filas de la tabla (solo para admin)
        document.addEventListener('contextmenu', (e) => {
            const fila = e.target.closest('tr');
            if (fila && fila.dataset.pedidoId && this.sesionActual && this.sesionActual.esAdmin) {
                e.preventDefault();
                this.mostrarMenuColores(e, fila.dataset.pedidoId);
            }
        });
        
        // Click en opciones del men de colores
        document.addEventListener('click', (e) => {
            const colorOption = e.target.closest('.color-option');
            if (colorOption && this.pedidoSeleccionado) {
                const color = colorOption.dataset.color;
                this.asignarColorPedido(this.pedidoSeleccionado, color);
                this.ocultarMenuColores();
            } else if (!e.target.closest('#colorContextMenu')) {
                this.ocultarMenuColores();
            }
        });
    }
    
    // Mostrar men contextual de colores
    mostrarMenuColores(event, pedidoId) {
        this.pedidoSeleccionado = pedidoId;
        const menu = document.getElementById('colorContextMenu');
        menu.style.display = 'block';
        menu.style.left = event.pageX + 'px';
        menu.style.top = event.pageY + 'px';
        
        // Asegurar que el men no se salga de la pantalla
        const rect = menu.getBoundingClientRect();
        if (rect.right > window.innerWidth) {
            menu.style.left = (event.pageX - rect.width) + 'px';
        }
        if (rect.bottom > window.innerHeight) {
            menu.style.top = (event.pageY - rect.height) + 'px';
        }
    }
    
    // Ocultar men contextual de colores
    ocultarMenuColores() {
        document.getElementById('colorContextMenu').style.display = 'none';
        this.pedidoSeleccionado = null;
    }
    
    // Asignar color a un pedido
    asignarColorPedido(pedidoId, color) {
        for (const bodega in this.pedidosPorBodega) {
            const pedido = this.pedidosPorBodega[bodega].find(p => p.id === pedidoId);
            if (pedido) {
                if (color) {
                    pedido.colorTag = color;
                } else {
                    delete pedido.colorTag;
                }
                this.guardarPedidos();
                this.renderizarTabla();
                break;
            }
        }
    }
    
    abrirConfiguracion() {
        this.renderizarTablaCiudades();
        document.getElementById('configuracionModal').style.display = 'flex';
        // Activar tab de ciudades por defecto
        this.cambiarTabConfiguracion('ciudades');
    }
    
    cambiarTabConfiguracion(tabName) {
        // Desactivar todos los tabs
        document.querySelectorAll('.config-tab-btn').forEach(btn => btn.classList.remove('active'));
        document.querySelectorAll('.config-tab-content').forEach(content => content.classList.remove('active'));
        
        // Activar tab seleccionado
        document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
        document.getElementById(`tab-${tabName}`).classList.add('active');
        
        // Cargar datos especficos del tab
        if (tabName === 'bodegas') {
            // Solo cargar bodegas si el usuario es admin
            if (this.sesionActual && this.sesionActual.esAdmin) {
                actualizarListaBodegas();
                document.getElementById('bodegasActions').style.display = 'block';
                
                // Configurar event listeners especficos para bodegas despus de cargar
                setTimeout(() => {
                    configurarEventListenersBodegas();
                }, 100);
            } else {
                document.getElementById('bodegasActions').style.display = 'none';
                document.getElementById('bodegasTableBody').innerHTML = `
                    <tr>
                        <td colspan="7" style="text-align: center; padding: 20px; color: #dc3545;">
                            <i class="fas fa-lock"></i> Solo los administradores pueden gestionar bodegas
                        </td>
                    </tr>
                `;
            }
        } else if (tabName === 'ciudades') {
            this.renderizarTablaCiudades();
        } else if (tabName === 'mensajeros') {
            this.cargarMensajeros();
            this.cargarBodegasSelectMensajero();
        } else if (tabName === 'general') {
            this.cargarMensajesAdmin();
        }
    }
    
    renderizarTablaCiudades() {
        const tbody = document.getElementById('ciudadesTableBody');
        const cardsCont = document.getElementById('cardsCiudadesMobile');
        if (!tbody) return;
        
        if (!this.ciudades || this.ciudades.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" class="text-center">No hay ciudades registradas</td></tr>';
            if (cardsCont) {
                cardsCont.innerHTML = '<div class="cards-modal-empty"><i class="fas fa-city"></i><p>No hay ciudades registradas</p></div>';
            }
            return;
        }
        
        tbody.innerHTML = this.ciudades.map((ciudad, index) => `
            <tr>
                <td>${index + 1}. ${ciudad.nombre}</td>
                <td>$${(ciudad.costo_bodega || ciudad.valor_domicilio || 0).toLocaleString()}</td>
                <td>$${(ciudad.valor_domicilio || 0).toLocaleString()}</td>
                <td>
                    <div class="btn-group">
                        <button class="btn btn-sm btn-warning" data-action="edit" data-ciudad-id="${ciudad.id}">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn btn-sm btn-danger" data-action="delete" data-ciudad-id="${ciudad.id}">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `).join('');
        
        // Configurar event listeners para los botones
        this.configurarEventosBotonesCiudades();

        // Renderizar cards para móvil
        if (cardsCont) {
            cardsCont.innerHTML = this.ciudades.map((ciudad, index) => `
                <div class="card-modal-item card-modal-cyan">
                    <div class="card-modal-header">
                        <span class="card-modal-title"><i class="fas fa-city"></i> ${index + 1}. ${ciudad.nombre}</span>
                    </div>
                    <div class="card-modal-body">
                        <div class="card-modal-row">
                            <span class="card-modal-label">Costo Bodega:</span>
                            <span class="card-modal-value">$${(ciudad.costo_bodega || ciudad.valor_domicilio || 0).toLocaleString()}</span>
                        </div>
                        <div class="card-modal-row">
                            <span class="card-modal-label">Valor Domicilio:</span>
                            <span class="card-modal-value">$${(ciudad.valor_domicilio || 0).toLocaleString()}</span>
                        </div>
                    </div>
                    <div class="card-modal-actions">
                        <button class="btn btn-sm btn-warning" data-ciudad-card="${ciudad.id}" title="Editar">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn btn-sm btn-danger" data-ciudad-delete-card="${ciudad.id}" title="Eliminar">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </div>
            `).join('');

            const self = this;
            cardsCont.querySelectorAll('[data-ciudad-card]').forEach(btn => {
                btn.addEventListener('click', () => self.editarCiudad(parseInt(btn.dataset.ciudadCard)));
            });
            cardsCont.querySelectorAll('[data-ciudad-delete-card]').forEach(btn => {
                btn.addEventListener('click', () => self.eliminarCiudad(parseInt(btn.dataset.ciudadDeleteCard)));
            });
        }
    }

    configurarEventosBotonesCiudades() {
        const tbody = document.getElementById('ciudadesTableBody');
        if (!tbody) return;
        
        // Eliminar listeners anteriores
        tbody.removeEventListener('click', this.handlerBotonesCiudades);
        
        // Crear handler y guardarlo para poder removerlo despus
        this.handlerBotonesCiudades = (e) => {
            if (e.target.closest('button[data-action]')) {
                e.preventDefault();
                const btn = e.target.closest('button[data-action]');
                const action = btn.dataset.action;
                const ciudadId = parseInt(btn.dataset.ciudadId);
                
                if (action === 'edit') {
                    this.editarCiudad(ciudadId);
                } else if (action === 'delete') {
                    this.eliminarCiudad(ciudadId);
                }
            }
        };
        
        // Agregar el event listener
        tbody.addEventListener('click', this.handlerBotonesCiudades);
    }
    
    mostrarFormularioCiudad() {
        this.editandoCiudadId = null;
        document.getElementById('tituloModalCiudad').innerHTML = '<i class="fas fa-plus"></i> Nueva Ciudad';
        document.getElementById('nombreCiudadModal').value = '';
        document.getElementById('costoBodegaCiudadModal').value = '';
        document.getElementById('valorDomicilioCiudadModal').value = '';
        document.getElementById('ciudadModal').style.display = 'block';
        document.body.style.overflow = 'hidden';
    }
    
    editarCiudad(id) {
        const ciudad = this.ciudades.find(c => c.id === id);
        if (!ciudad) return;
        
        this.editandoCiudadId = id;
        document.getElementById('tituloModalCiudad').innerHTML = '<i class="fas fa-edit"></i> Editar Ciudad';
        document.getElementById('nombreCiudadModal').value = ciudad.nombre;
        document.getElementById('costoBodegaCiudadModal').value = ciudad.costo_bodega || ciudad.valor_domicilio || 0;
        document.getElementById('valorDomicilioCiudadModal').value = ciudad.valor_domicilio || 0;
        document.getElementById('ciudadModal').style.display = 'block';
        document.body.style.overflow = 'hidden';
    }
    
    async guardarCiudad() {
        // Prevenir mltiples envos
        if (this.guardandoCiudad) {
            return;
        }
        
        const nombre = document.getElementById('nombreCiudadModal').value.trim();
        const costo_bodega = parseInt(document.getElementById('costoBodegaCiudadModal').value) || 0;
        const valor_domicilio = parseInt(document.getElementById('valorDomicilioCiudadModal').value) || 0;
        
        if (!nombre) {
            alert('Por favor ingrese el nombre de la ciudad');
            return;
        }
        
        // Deshabilitar botn de guardar
        const btnGuardar = document.querySelector('#ciudadModal .btn-primary');
        if (btnGuardar) {
            btnGuardar.disabled = true;
            btnGuardar.textContent = 'Guardando...';
        }
        
        this.guardandoCiudad = true;
        
        try {
            const url = this.editandoCiudadId 
                ? `http://localhost:3000/api/ciudades/${this.editandoCiudadId}`
                : 'http://localhost:3000/api/ciudades';
            
            const method = this.editandoCiudadId ? 'PUT' : 'POST';
            
            const response = await fetch(url, {
                method: method,
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify({ nombre, valor_domicilio, costo_bodega })
            });
            
            const result = await response.json();
            
            if (response.ok) {
                // Recargar ciudades desde la API
                await this.cargarCiudades();
                this.renderizarTablaCiudades();
                this.actualizarOpcionesCiudades();
                this.cerrarCiudadModal();
                
                alert(this.editandoCiudadId ? 'Ciudad actualizada correctamente' : 'Ciudad agregada correctamente');
            } else {
                alert(`Error: ${result.error}`);
            }
        } catch (error) {
            console.error('Error al guardar ciudad:', error);
            alert('Error de conexin al guardar la ciudad');
        } finally {
            // Re-habilitar botn de guardar
            if (btnGuardar) {
                btnGuardar.disabled = false;
                btnGuardar.textContent = this.editandoCiudadId ? 'Actualizar Ciudad' : 'Guardar Ciudad';
            }
            this.guardandoCiudad = false;
        }
    }
    
    cerrarCiudadModal() {
        document.getElementById('ciudadModal').style.display = 'none';
        document.body.style.overflow = 'auto';
        this.editandoCiudadId = null;
    }
    
    async eliminarCiudad(id) {
        const ciudad = this.ciudades.find(c => c.id === id);
        if (!ciudad) return;
        
        if (confirm(`Est seguro de eliminar la ciudad "${ciudad.nombre}"?`)) {
            try {
                const response = await fetch(`http://localhost:3000/api/ciudades/${id}`, {
                    method: 'DELETE',
                    headers: {
                        'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                    }
                });
                
                const result = await response.json();
                
                if (response.ok) {
                    // Recargar ciudades desde la API
                    await this.cargarCiudades();
                    this.renderizarTablaCiudades();
                    this.actualizarOpcionesCiudades();
                    alert('Ciudad eliminada correctamente');
                } else {
                    alert(`Error: ${result.error}`);
                }
            } catch (error) {
                console.error('Error al eliminar ciudad:', error);
                alert('Error de conexin al eliminar la ciudad');
            }
        }
    }

    // ===============================
    // GESTION DE MENSAJEROS
    // ===============================
    
    // Cargar mensajeros para el filtro de pedidos
    async cargarMensajerosParaFiltro() {
        try {
            const response = await fetch('http://localhost:3000/api/mensajeros?activo=true', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });

            if (!response.ok) return;

            const data = await response.json();
            this.mensajeros = Array.isArray(data) ? data : [];
            
            // Actualizar select del filtro
            const filtroSelect = document.getElementById('filtroMensajero');
            if (filtroSelect) {
                // Mantener las primeras dos opciones (Todos y Sin asignar)
                filtroSelect.innerHTML = `
                    <option value="">Todos los mensajeros</option>
                    <option value="sin_asignar">Sin asignar</option>
                    ${this.mensajeros.map(m => `<option value="${m.id}">${m.nombre} - ${m.bodega_nombre || 'Sin bodega'}</option>`).join('')}
                `;
            }

            // Actualizar select del modal de asignación
            const asignarSelect = document.getElementById('mensajeroAsignarSelect');
            if (asignarSelect) {
                asignarSelect.innerHTML = `
                    <option value="">Seleccionar mensajero...</option>
                    ${this.mensajeros.map(m => `<option value="${m.id}">${m.nombre} - ${m.bodega_nombre || 'Sin bodega'}</option>`).join('')}
                `;
            }
        } catch (error) {
            console.error('Error cargando mensajeros para filtro:', error);
        }
    }

    // Configurar eventos para asignación de mensajero
    configurarEventosAsignacionMensajero() {
        // Evento del filtro de mensajero
        const filtroMensajero = document.getElementById('filtroMensajero');
        if (filtroMensajero) {
            filtroMensajero.addEventListener('change', () => this.filtrarPedidos());
        }

        // Eventos del modal de asignación masiva
        const btnAsignarMensajero = document.getElementById('btnAsignarMensajero');
        if (btnAsignarMensajero) {
            btnAsignarMensajero.addEventListener('click', () => this.abrirModalAsignarMensajero());
        }

        const closeModal = document.getElementById('closeAsignarMensajeroModal');
        if (closeModal) {
            closeModal.addEventListener('click', () => this.cerrarModalAsignarMensajero());
        }

        const btnCancelar = document.getElementById('btnCancelarAsignarMensajero');
        if (btnCancelar) {
            btnCancelar.addEventListener('click', () => this.cerrarModalAsignarMensajero());
        }

        const btnConfirmar = document.getElementById('btnConfirmarAsignarMensajero');
        if (btnConfirmar) {
            btnConfirmar.addEventListener('click', () => this.confirmarAsignarMensajero());
        }

        // Cerrar modal al hacer clic fuera
        const modal = document.getElementById('asignarMensajeroModal');
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    this.cerrarModalAsignarMensajero();
                }
            });
        }
    }

    // Actualizar contador de pedidos seleccionados y mostrar/ocultar botón de asignación
    actualizarContadorSeleccionados() {
        const container = document.getElementById('batchActionsContainer');
        const countSpan = document.getElementById('selectedCount');
        const count = this.selectedPedidos.size;
        
        if (container) {
            container.style.display = count > 0 ? 'flex' : 'none';
        }
        if (countSpan) {
            countSpan.textContent = `${count} pedido${count !== 1 ? 's' : ''} seleccionado${count !== 1 ? 's' : ''}`;
        }
    }

    // Abrir modal de asignación de mensajero
    async abrirModalAsignarMensajero() {
        if (this.selectedPedidos.size === 0) {
            this.mostrarNotificacion('No hay pedidos seleccionados', 'warning');
            return;
        }

        // Recargar mensajeros para el modal
        await this.cargarMensajerosParaFiltro();

        const modal = document.getElementById('asignarMensajeroModal');
        const info = document.getElementById('asignarMensajeroInfo');
        
        if (info) {
            info.textContent = `Se asignarán ${this.selectedPedidos.size} pedido(s) al mensajero seleccionado.`;
        }
        
        if (modal) {
            modal.style.display = 'block';
        }
    }

    // Cerrar modal de asignación de mensajero
    cerrarModalAsignarMensajero() {
        const modal = document.getElementById('asignarMensajeroModal');
        if (modal) {
            modal.style.display = 'none';
        }
    }

    // Confirmar asignación de mensajero
    async confirmarAsignarMensajero() {
        const select = document.getElementById('mensajeroAsignarSelect');
        const mensajeroId = select ? select.value : '';
        
        if (!mensajeroId) {
            this.mostrarNotificacion('Selecciona un mensajero', 'warning');
            return;
        }

        const pedidoIds = Array.from(this.selectedPedidos);
        if (pedidoIds.length === 0) {
            this.mostrarNotificacion('No hay pedidos seleccionados', 'warning');
            return;
        }

        try {
            const response = await fetch('http://localhost:3000/api/mensajeros/asignar', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify({
                    mensajero_id: mensajeroId,
                    pedido_ids: pedidoIds
                })
            });

            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.error || 'Error asignando pedidos');
            }

            this.cerrarModalAsignarMensajero();
            
            // Recargar pedidos y actualizar vista
            await this.cargarPedidos();
            this.actualizarEstadisticas();
            this.renderizarTabla();

            // Limpiar selección
            this.selectedPedidos.clear();
            this.updateBatchOperationButton();
            this.actualizarContadorSeleccionados();

            this.mostrarNotificacion(`${pedidoIds.length} pedido(s) asignado(s) correctamente`, 'success');
        } catch (error) {
            console.error('Error asignando pedidos:', error);
            this.mostrarNotificacion(error.message || 'Error asignando pedidos', 'error');
        }
    }

    // Cargar mensajeros para el formulario de edición de pedido
    async cargarMensajerosParaFormulario(mensajeroIdActual, ciudadPedido) {
        try {
            const response = await fetch('http://localhost:3000/api/mensajeros?activo=true', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });

            if (!response.ok) return;

            const data = await response.json();
            const mensajeros = Array.isArray(data) ? data : [];
            
            // Filtrar mensajeros por la bodega de la ciudad del pedido si está disponible
            // Por ahora mostrar todos los mensajeros activos
            const mensajeroSelect = document.getElementById('mensajeroSelect');
            if (mensajeroSelect) {
                mensajeroSelect.innerHTML = `
                    <option value="">Sin asignar</option>
                    ${mensajeros.map(m => `
                        <option value="${m.id}" ${String(m.id) === String(mensajeroIdActual) ? 'selected' : ''}>
                            ${m.nombre} - ${m.bodega_nombre || 'Sin bodega'}
                        </option>
                    `).join('')}
                `;
            }
        } catch (error) {
            console.error('Error cargando mensajeros para formulario:', error);
        }
    }
    
    async cargarMensajeros() {
        try {
            const response = await fetch('http://localhost:3000/api/mensajeros', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });

            if (!response.ok) {
                throw new Error('Error cargando mensajeros');
            }

            const data = await response.json();
            this.mensajeros = Array.isArray(data) ? data : [];
            this.renderizarTablaMensajeros(this.mensajeros);
        } catch (error) {
            console.error('Error cargando mensajeros:', error);
            const tbody = document.querySelector('#tablaMensajeros tbody');
            if (tbody) {
                tbody.innerHTML = '<tr><td colspan="7" class="text-center">Error cargando mensajeros</td></tr>';
            }
        }
    }

    filtrarMensajeros() {
        const filtro = (document.getElementById('filtroMensajeros')?.value || '').toLowerCase().trim();
        if (!filtro) {
            this.renderizarTablaMensajeros(this.mensajeros);
            return;
        }

        const filtrados = (this.mensajeros || []).filter(m => {
            const texto = `${m.nombre || ''} ${m.cedula || ''} ${m.email || ''}`.toLowerCase();
            return texto.includes(filtro);
        });

        this.renderizarTablaMensajeros(filtrados);
    }

    renderizarTablaMensajeros(lista) {
        const tbody = document.querySelector('#tablaMensajeros tbody');
        const cardsCont = document.getElementById('cardsMensajerosMobile');
        if (!tbody) return;

        if (!lista || lista.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center">No hay mensajeros registrados</td></tr>';
            if (cardsCont) {
                cardsCont.innerHTML = '<div class="cards-modal-empty"><i class="fas fa-motorcycle"></i><p>No hay mensajeros registrados</p></div>';
            }
            return;
        }

        const esAdmin = this.sesionActual && this.sesionActual.esAdmin;
        tbody.innerHTML = lista.map(m => {
            const estado = m.activo ? 'Activo' : 'Inactivo';
            const acciones = esAdmin ? `
                <div class="action-buttons">
                    <button class="btn-icon btn-icon--edit" data-action="edit" data-id="${m.id}" title="Editar">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn-icon btn-icon--delete" data-action="delete" data-id="${m.id}" title="Eliminar">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            ` : '<span style="color:#94a3b8;">-</span>';

            return `
                <tr>
                    <td>${m.nombre || ''}</td>
                    <td>${m.cedula || ''}</td>
                    <td>${m.telefono || ''}</td>
                    <td>${m.email || ''}</td>
                    <td>${m.bodega_nombre || 'Sin bodega'}</td>
                    <td>${estado}</td>
                    <td>${acciones}</td>
                </tr>
            `;
        }).join('');

        if (esAdmin) {
            tbody.querySelectorAll('button[data-action="edit"]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.getAttribute('data-id');
                    const mensajero = (this.mensajeros || []).find(m => String(m.id) === String(id));
                    if (mensajero) {
                        this.mostrarModalMensajero(mensajero);
                    }
                });
            });

            tbody.querySelectorAll('button[data-action="delete"]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.getAttribute('data-id');
                    this.eliminarMensajero(id);
                });
            });
        }

        // Renderizar cards para móvil
        if (cardsCont) {
            cardsCont.innerHTML = lista.map(m => {
                const estadoClass = m.activo ? 'success' : 'danger';
                const estadoTexto = m.activo ? 'Activo' : 'Inactivo';
                
                return `
                    <div class="card-modal-item card-modal-orange">
                        <div class="card-modal-header">
                            <span class="card-modal-title"><i class="fas fa-motorcycle"></i> ${m.nombre || ''}</span>
                            <span class="card-modal-badge ${estadoClass}">${estadoTexto}</span>
                        </div>
                        <div class="card-modal-body">
                            <div class="card-modal-row">
                                <span class="card-modal-label">Cédula:</span>
                                <span class="card-modal-value">${m.cedula || '-'}</span>
                            </div>
                            <div class="card-modal-row">
                                <span class="card-modal-label">Teléfono:</span>
                                <span class="card-modal-value">${m.telefono || '-'}</span>
                            </div>
                            <div class="card-modal-row">
                                <span class="card-modal-label">Email:</span>
                                <span class="card-modal-value">${m.email || '-'}</span>
                            </div>
                            <div class="card-modal-row">
                                <span class="card-modal-label">Bodega:</span>
                                <span class="card-modal-value">${m.bodega_nombre || 'Sin bodega'}</span>
                            </div>
                        </div>
                        ${esAdmin ? `
                        <div class="card-modal-actions">
                            <button class="btn btn-sm btn-warning" data-mensajero-card="${m.id}" title="Editar">
                                <i class="fas fa-edit"></i>
                            </button>
                            <button class="btn btn-sm btn-danger" data-mensajero-delete-card="${m.id}" title="Eliminar">
                                <i class="fas fa-trash"></i>
                            </button>
                        </div>
                        ` : ''}
                    </div>
                `;
            }).join('');

            if (esAdmin) {
                const self = this;
                cardsCont.querySelectorAll('[data-mensajero-card]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const id = btn.dataset.mensajeroCard;
                        const mensajero = (self.mensajeros || []).find(m => String(m.id) === String(id));
                        if (mensajero) {
                            self.mostrarModalMensajero(mensajero);
                        }
                    });
                });
                cardsCont.querySelectorAll('[data-mensajero-delete-card]').forEach(btn => {
                    btn.addEventListener('click', () => self.eliminarMensajero(btn.dataset.mensajeroDeleteCard));
                });
            }
        }
    }

    async cargarBodegasSelectMensajero() {
        if (!this.bodegasData || this.bodegasData.length === 0) {
            try {
                const response = await fetch('http://localhost:3000/api/bodegas', {
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
                });
                if (response.ok) {
                    const bodegas = await response.json();
                    this.bodegasData = bodegas.filter(bodega => !bodega.es_admin && (bodega.estado === 'activa' || bodega.activo === true || bodega.activo === 1));
                }
            } catch (error) {
                console.error('Error cargando bodegas para mensajeros:', error);
            }
        }

        const select = document.getElementById('mensajeroBodegaModal');
        if (!select) return;

        select.innerHTML = '<option value="">Selecciona una bodega</option>';
        (this.bodegasData || []).forEach(b => {
            const option = document.createElement('option');
            option.value = b.id;
            option.textContent = b.nombre;
            select.appendChild(option);
        });
    }

    async mostrarModalMensajero(mensajero = null) {
        const modal = document.getElementById('mensajeroModal');
        if (!modal) return;

        document.getElementById('mensajeroIdModal').value = mensajero ? mensajero.id : '';
        document.getElementById('mensajeroNombreModal').value = mensajero ? mensajero.nombre || '' : '';
        document.getElementById('mensajeroCedulaModal').value = mensajero ? mensajero.cedula || '' : '';
        document.getElementById('mensajeroTelefonoModal').value = mensajero ? mensajero.telefono || '' : '';
        document.getElementById('mensajeroEmailModal').value = mensajero ? mensajero.email || '' : '';
        document.getElementById('mensajeroPasswordModal').value = '';
        document.getElementById('mensajeroPasswordTemporal').checked = false;
        document.getElementById('mensajeroActivo').checked = mensajero ? !!mensajero.activo : true;

        const titulo = document.getElementById('tituloModalMensajero');
        const hint = document.getElementById('mensajeroPasswordHint');
        if (titulo) {
            titulo.innerHTML = mensajero
                ? '<i class="fas fa-motorcycle"></i> Editar Mensajero'
                : '<i class="fas fa-motorcycle"></i> Nuevo Mensajero';
        }
        if (hint) {
            hint.style.display = mensajero ? 'block' : 'none';
        }

        await this.cargarBodegasSelectMensajero();
        const select = document.getElementById('mensajeroBodegaModal');
        if (select && mensajero && mensajero.bodega_id) {
            select.value = mensajero.bodega_id;
        }

        modal.style.display = 'block';
        document.body.style.overflow = 'hidden';
    }

    cerrarModalMensajero() {
        const modal = document.getElementById('mensajeroModal');
        if (modal) {
            modal.style.display = 'none';
            document.body.style.overflow = 'auto';
        }
    }

    async guardarMensajero() {
        const id = document.getElementById('mensajeroIdModal').value;
        const nombre = document.getElementById('mensajeroNombreModal').value.trim();
        const cedula = document.getElementById('mensajeroCedulaModal').value.trim();
        const telefono = document.getElementById('mensajeroTelefonoModal').value.trim();
        const email = document.getElementById('mensajeroEmailModal').value.trim();
        const bodegaId = document.getElementById('mensajeroBodegaModal').value;
        const password = document.getElementById('mensajeroPasswordModal').value;
        const passwordTemporal = document.getElementById('mensajeroPasswordTemporal').checked;
        const activo = document.getElementById('mensajeroActivo').checked;

        if (!nombre || !email || !bodegaId) {
            alert('Completa nombre, correo y bodega');
            return;
        }

        const payload = {
            nombre,
            cedula: cedula || null,
            telefono: telefono || null,
            email,
            bodega_id: bodegaId,
            activo,
            password_temporal: passwordTemporal
        };

        if (!id && !password) {
            alert('Debes ingresar una contrasena');
            return;
        }

        if (password) {
            payload.password = password;
        }

        try {
            const url = id
                ? `http://localhost:3000/api/mensajeros/${id}`
                : 'http://localhost:3000/api/mensajeros';

            const response = await fetch(url, {
                method: id ? 'PUT' : 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify(payload)
            });

            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.error || 'Error guardando mensajero');
            }

            this.cerrarModalMensajero();
            await this.cargarMensajeros();
        } catch (error) {
            console.error('Error guardando mensajero:', error);
            alert(error.message || 'Error guardando mensajero');
        }
    }

    async eliminarMensajero(id) {
        if (!confirm('Desactivar este mensajero?')) return;

        try {
            const response = await fetch(`http://localhost:3000/api/mensajeros/${id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.error || 'Error desactivando mensajero');
            }
            await this.cargarMensajeros();
        } catch (error) {
            console.error('Error desactivando mensajero:', error);
            alert(error.message || 'Error desactivando mensajero');
        }
    }
    
    cancelarEdicionCiudad() {
        this.editandoCiudadId = null;
        document.getElementById('formularioCiudad').style.display = 'none';
        document.getElementById('ciudadForm').reset();
    }
    
    procesarArchivoCiudades(event) {
        const archivo = event.target.files[0];
        if (!archivo) return;
        
        const lector = new FileReader();
        lector.onload = (e) => {
            try {
                let datos;
                
                if (archivo.name.endsWith('.csv')) {
                    // Procesar CSV
                    const texto = e.target.result;
                    const lineas = texto.split('\n').filter(linea => linea.trim());
                    const headers = lineas[0].split(',').map(h => h.trim());
                    
                    datos = lineas.slice(1).map(linea => {
                        const valores = linea.split(',');
                        const obj = {};
                        headers.forEach((header, index) => {
                            obj[header] = valores[index]?.trim() || '';
                        });
                        return obj;
                    });
                } else {
                    // Procesar Excel
                    const datos_binarios = new Uint8Array(e.target.result);
                    const libro = XLSX.read(datos_binarios, { type: 'array' });
                    const hoja = libro.Sheets[libro.SheetNames[0]];
                    datos = XLSX.utils.sheet_to_json(hoja);
                }
                
                this.importarCiudadesDesdeArchivo(datos);
                
            } catch (error) {
                console.error('Error al procesar archivo:', error);
                alert('Error al procesar el archivo. Verifique el formato.');
            }
        };
        
        if (archivo.name.endsWith('.csv')) {
            lector.readAsText(archivo);
        } else {
            lector.readAsArrayBuffer(archivo);
        }
        
        // Limpiar input
        event.target.value = '';
    }
    
    importarCiudadesDesdeArchivo(datos) {
        if (!Array.isArray(datos) || datos.length === 0) {
            alert('El archivo no contiene datos vlidos');
            return;
        }
        
        let ciudadesImportadas = 0;
        let ciudadesActualizadas = 0;
        
        datos.forEach(fila => {
            const nombre = this.obtenerValorCampo(fila, ['nombre', 'ciudad', 'name', 'city']);
            const valorDomicilio = this.obtenerValorNumerico(fila, ['valor_domicilio', 'valorDomicilio', 'precio', 'valor', 'price']);
            const activa = this.obtenerValorBoolean(fila, ['activa', 'active', 'estado']);
            
            if (nombre && valorDomicilio) {
                const ciudadExistente = this.ciudades.find(c => 
                    c.nombre.toLowerCase() === nombre.toLowerCase()
                );
                
                if (ciudadExistente) {
                    // Actualizar ciudad existente
                    ciudadExistente.valorDomicilio = valorDomicilio;
                    ciudadExistente.activa = activa !== undefined ? activa : ciudadExistente.activa;
                    ciudadesActualizadas++;
                } else {
                    // Agregar nueva ciudad
                    const nuevoId = Math.max(...this.ciudades.map(c => c.id), 0) + 1;
                    this.ciudades.push({
                        id: nuevoId,
                        nombre: nombre,
                        valorDomicilio: valorDomicilio,
                        activa: activa !== undefined ? activa : true
                    });
                    ciudadesImportadas++;
                }
            }
        });
        
        if (ciudadesImportadas > 0 || ciudadesActualizadas > 0) {
            this.renderizarTablaCiudades();
            this.actualizarOpcionesCiudades();
            alert(`Importacin completada:\n- ${ciudadesImportadas} ciudades nuevas\n- ${ciudadesActualizadas} ciudades actualizadas`);
        } else {
            alert('No se encontraron datos vlidos para importar');
        }
    }
    
    obtenerValorBoolean(objeto, campos) {
        for (const campo of campos) {
            if (objeto.hasOwnProperty(campo)) {
                const valor = objeto[campo];
                if (typeof valor === 'boolean') return valor;
                if (typeof valor === 'string') {
                    const valorLower = valor.toLowerCase();
                    return valorLower === 'true' || valorLower === 'activa' || valorLower === 'active' || valorLower === '1' || valorLower === 'si' || valorLower === 'yes';
                }
                if (typeof valor === 'number') return valor > 0;
            }
        }
        return undefined;
    }

    // ===============================
    // FUNCIONALIDAD MULTI-SELECT
    // ===============================
    
    // Toggle seleccin de un pedido individual
    togglePedidoSelection(pedidoId) {
        const row = document.querySelector(`tr[data-pedido-id="${pedidoId}"]`);
        
        if (this.selectedPedidos.has(pedidoId)) {
            this.selectedPedidos.delete(pedidoId);
            if (row) row.classList.remove('selected');
        } else {
            this.selectedPedidos.add(pedidoId);
            if (row) row.classList.add('selected');
        }
        this.updateSelectAllCheckbox();
        this.updateBatchOperationButton();
    }
    
    // Toggle seleccionar todos los pedidos
    toggleSelectAll() {
        const checkboxes = document.querySelectorAll('.pedido-checkbox');
        const selectAllCheckbox = document.getElementById('selectAll');
        
        if (selectAllCheckbox.checked) {
            // Seleccionar todos
            checkboxes.forEach(checkbox => {
                const pedidoId = checkbox.getAttribute('data-pedido-id');
                this.selectedPedidos.add(pedidoId);
                checkbox.checked = true;
                
                // Agregar clase visual
                const row = document.querySelector(`tr[data-pedido-id="${pedidoId}"]`);
                if (row) row.classList.add('selected');
            });
        } else {
            // Deseleccionar todos
            this.selectedPedidos.clear();
            checkboxes.forEach(checkbox => {
                checkbox.checked = false;
                
                // Quitar clase visual
                const pedidoId = checkbox.getAttribute('data-pedido-id');
                const row = document.querySelector(`tr[data-pedido-id="${pedidoId}"]`);
                if (row) row.classList.remove('selected');
            });
        }
        this.updateBatchOperationButton();
    }
    
    // Actualizar estado del checkbox "Seleccionar todos"
    updateSelectAllCheckbox() {
        const checkboxes = document.querySelectorAll('.pedido-checkbox');
        const selectAllCheckbox = document.getElementById('selectAll');
        const totalCheckboxes = checkboxes.length;
        const selectedCount = this.selectedPedidos.size;
        
        if (selectedCount === 0) {
            selectAllCheckbox.indeterminate = false;
            selectAllCheckbox.checked = false;
        } else if (selectedCount === totalCheckboxes) {
            selectAllCheckbox.indeterminate = false;
            selectAllCheckbox.checked = true;
        } else {
            selectAllCheckbox.indeterminate = true;
            selectAllCheckbox.checked = false;
        }
    }
    
    // Actualizar botn de operaciones en lote
    updateBatchOperationButton() {
        let batchContainer = document.getElementById('batchOperationContainer');
        const selectedCount = this.selectedPedidos.size;
        
        if (selectedCount > 0 && !batchContainer) {
            this.createBatchOperationButton();
        } else if (selectedCount === 0 && batchContainer) {
            batchContainer.remove();
        } else if (batchContainer) {
            batchContainer.querySelectorAll('.selected-count').forEach(span => {
                span.textContent = selectedCount;
            });
        }
    }
    
    // Crear botn de operaciones en lote
    createBatchOperationButton() {
        console.log(' DEBUG: Creando botn batch');
        console.log(' DEBUG: sesionActual:', this.sesionActual);
        console.log(' DEBUG: esAdmin:', this.sesionActual?.esAdmin);
        
        const puedeEntregar = !!(this.sesionActual && this.sesionActual.esAdmin);
        const puedeAsignar = !!(this.sesionActual && (this.sesionActual.esAdmin || this.sesionActual.tipo === 'bodega'));

        if (!puedeEntregar && !puedeAsignar) {
            console.log(' DEBUG: No hay permisos para operaciones en lote');
            return;
        }
        
        const filterSection = document.querySelector('.filters-section');
        if (!filterSection) return;
        
        const batchButtonContainer = document.createElement('div');
        batchButtonContainer.className = 'batch-operation-container';
        batchButtonContainer.id = 'batchOperationContainer';
        batchButtonContainer.innerHTML = `
            ${puedeEntregar ? `
                <button id="batchOperationButton" class="btn btn-success batch-btn btn-action-batch" data-action="batch-delivery">
                    <i class="fas fa-check-circle"></i>
                    Marcar <span class="selected-count">${this.selectedPedidos.size}</span> como entregados
                </button>
            ` : ''}
            ${puedeAsignar ? `
                <button id="batchAssignButton" class="btn btn-primary batch-btn btn-action-batch" data-action="batch-assign">
                    <i class="fas fa-motorcycle"></i>
                    Asignar <span class="selected-count">${this.selectedPedidos.size}</span> a mensajero
                </button>
            ` : ''}
        `;
        
        filterSection.appendChild(batchButtonContainer);
        
        // Agregar event listener al botn recin creado
        const batchButton = document.getElementById('batchOperationButton');
        if (batchButton) {
            batchButton.addEventListener('click', (e) => {
                console.log(' DEBUG: Click en botn batch delivery');
                this.showBatchDeliveryModal();
            });
            console.log(' DEBUG: Event listener agregado al botn batch');
        }

        const batchAssignButton = document.getElementById('batchAssignButton');
        if (batchAssignButton) {
            batchAssignButton.addEventListener('click', () => {
                this.showBatchAssignModal();
            });
        }
    }

    async showBatchAssignModal() {
        if (this.selectedPedidos.size === 0) {
            this.mostrarNotificacion('No hay pedidos seleccionados', 'warning');
            return;
        }

        await this.cargarMensajeros();
        const mensajerosActivos = (this.mensajeros || []).filter(m => m.activo);
        if (mensajerosActivos.length === 0) {
            this.mostrarNotificacion('No hay mensajeros disponibles', 'warning');
            return;
        }

        const modal = document.createElement('div');
        modal.className = 'modal';
        modal.id = 'batchAssignModal';
        modal.style.display = 'block';
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3><i class="fas fa-motorcycle"></i> Asignar pedidos a mensajero</h3>
                    <span class="close modal-close" data-action="close-modal">&times;</span>
                </div>
                <div class="modal-body">
                    <p>Pedidos seleccionados: <strong>${this.selectedPedidos.size}</strong></p>
                    <div class="form-group">
                        <label for="batchMensajeroSelect">Mensajero:</label>
                        <select id="batchMensajeroSelect" class="form-control">
                            <option value="">Selecciona un mensajero</option>
                            ${mensajerosActivos.map(m => `<option value="${m.id}">${m.nombre} - ${m.bodega_nombre || 'Sin bodega'}</option>`).join('')}
                        </select>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-secondary modal-close" data-action="close-modal">Cancelar</button>
                    <button class="btn btn-primary btn-action-batch" data-action="process-assign">
                        <i class="fas fa-check"></i> Asignar
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        modal.addEventListener('click', (e) => {
            if (e.target.dataset.action === 'close-modal' || e.target === modal) {
                modal.remove();
                document.body.style.overflow = 'auto';
            } else if (e.target.dataset.action === 'process-assign') {
                this.processBatchAssign();
            }
        });
    }

    async processBatchAssign() {
        const select = document.getElementById('batchMensajeroSelect');
        const mensajeroId = select ? select.value : '';
        if (!mensajeroId) {
            this.mostrarNotificacion('Selecciona un mensajero', 'warning');
            return;
        }

        const pedidoIds = Array.from(this.selectedPedidos || []);
        if (pedidoIds.length === 0) {
            this.mostrarNotificacion('No hay pedidos seleccionados', 'warning');
            return;
        }

        try {
            const response = await fetch('http://localhost:3000/api/mensajeros/asignar', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify({
                    mensajero_id: mensajeroId,
                    pedido_ids: pedidoIds
                })
            });

            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.error || 'Error asignando pedidos');
            }

            const modal = document.getElementById('batchAssignModal');
            if (modal) modal.remove();

            await this.cargarPedidos();
            this.actualizarEstadisticas();
            this.renderizarTabla();

            this.selectedPedidos.clear();
            this.updateBatchOperationButton();

            this.mostrarNotificacion('Pedidos asignados correctamente', 'success');
        } catch (error) {
            console.error('Error asignando pedidos:', error);
            this.mostrarNotificacion(error.message || 'Error asignando pedidos', 'error');
        }
    }
    
    // Mostrar modal para fecha de entrega en lote
    showBatchDeliveryModal() {
        if (this.selectedPedidos.size === 0) {
            this.mostrarNotificacion('No hay pedidos seleccionados', 'warning');
            return;
        }
        
        // Crear modal dinmicamente
        const modal = document.createElement('div');
        modal.className = 'modal';
        modal.id = 'batchDeliveryModal';
        modal.style.display = 'block';
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3><i class="fas fa-check-circle"></i> Marcar pedidos como entregados</h3>
                    <span class="close modal-close" data-action="close-modal">&times;</span>
                </div>
                <div class="modal-body">
                    <p>Ests seguro de marcar <strong>${this.selectedPedidos.size}</strong> pedidos como entregados?</p>
                    <div class="form-group">
                        <label for="batchDeliveryDate">Fecha de entrega:</label>
                        <input type="date" id="batchDeliveryDate" class="form-control" 
                               value="${new Date().toISOString().split('T')[0]}" required>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-secondary modal-close" data-action="close-modal">Cancelar</button>
                    <button class="btn btn-success btn-action-batch" data-action="process-batch">
                        <i class="fas fa-check"></i> Confirmar entrega
                    </button>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Conservar referencia de this para el event listener
        const self = this;
        
        // Agregar event listeners al modal
        modal.addEventListener('click', (e) => {
            console.log(' DEBUG: Click detectado en modal:', e.target);
            console.log(' DEBUG: data-action:', e.target.dataset.action);
            
            if (e.target.dataset.action === 'close-modal' || e.target === modal) {
                console.log(' DEBUG: Cerrando modal');
                modal.style.display = 'none';
                modal.remove();
                document.body.style.overflow = 'auto';
                document.body.classList.remove('modal-open');
            } else if (e.target.dataset.action === 'process-batch') {
                console.log(' DEBUG: Click en Confirmar entrega');
                console.log(' DEBUG: self context:', self);
                self.processBatchDelivery();
            }
        });
    }
    
    // Procesar entrega en lote
    processBatchDelivery() {
        console.log(' Procesando entrega en lote...');
        console.log(' Pedidos seleccionados:', Array.from(this.selectedPedidos));
        
        const dateInput = document.getElementById('batchDeliveryDate');
        if (!dateInput || !dateInput.value) {
            this.mostrarNotificacion('Por favor selecciona una fecha de entrega', 'warning');
            return;
        }
        
        const fechaEntrega = dateInput.value;
        const [year, month, day] = fechaEntrega.split('-');
        const fechaEntregaISO = `${year}-${month}-${day}T12:00:00.000Z`;
        const pedidosActualizados = [];
        
        // Actualizar cada pedido seleccionado
        this.selectedPedidos.forEach(pedidoId => {
            console.log(' Buscando pedido con ID:', pedidoId);
            const pedido = this.buscarPedidoPorId(pedidoId);
            if (pedido && pedido.estado !== 'entregada') {
                console.log(' Pedido encontrado, marcando como entregado:', pedido);
                
                // Fecha de cambio de estado = HOY usando zona horaria Colombia
                const fechaCambioAhora = this.obtenerFechaActualColombia();
                
                pedido.estado = 'entregada';
                pedido.fechaCambioEstado = fechaCambioAhora;  // Usar la misma fecha para ambos
                pedido.fechaEntrega = fechaEntregaISO;        // Fecha seleccionada
                
                console.log(` Pedido ${pedidoId}:`);
                console.log(`   - Fecha cambio estado: ${fechaCambioAhora}`);
                console.log(`   - Fecha entrega: ${fechaEntregaISO}`);
                
                // Agregar al historial
                if (!pedido.historialEstados) {
                    pedido.historialEstados = [];
                }
                
                pedido.historialEstados.push({
                    estado: 'entregada',
                    fecha: fechaCambioAhora, // Usar fecha de cambio de estado, no fecha de entrega
                    usuario: this.sesionActual.nombre || 'Usuario'
                });
                
                pedidosActualizados.push(pedido);
            }
        });
        
        // Guardar cambios y actualizar interfaz
        this.guardarPedidos();
        
        // Cerrar modal ANTES de las actualizaciones pesadas
        const modal = document.querySelector('#batchDeliveryModal');
        if (modal) {
            modal.style.display = 'none';
            modal.remove();
            console.log(' Modal de entrega masiva cerrado');
        }
        document.body.style.overflow = 'auto';
        document.body.classList.remove('modal-open');
        
        this.actualizarEstadisticas();
        this.renderizarTabla();
        
        // Sincronizar con BD
        this.sincronizarPedidosConDB();
        
        // Limpiar seleccin
        this.selectedPedidos.clear();
        this.updateBatchOperationButton();
        
        this.mostrarNotificacion(
            `${pedidosActualizados.length} pedidos marcados como entregados el ${fechaEntrega}`, 
            'success'
        );
    }
}

// Funciones globales para compatibilidad con HTML

function mostrarFormulario(pedidoId = null) {
    if (window.pedidosManager) {
        window.pedidosManager.mostrarFormulario(pedidoId);
    }
}

function cerrarModal() {
    if (window.pedidosManager) {
        window.pedidosManager.cerrarModal();
    }
}

function cerrarDetalleModal() {
    if (window.pedidosManager) {
        window.pedidosManager.cerrarDetalleModal();
    }
}

function filtrarPedidos() {
    if (window.pedidosManager) {
        window.pedidosManager.filtrarPedidos();
    }
}

function exportarDatos() {
    if (window.pedidosManager) {
        window.pedidosManager.exportarDatos();
    }
}

function exportarTodasBodegas() {
    if (window.pedidosManager) {
        window.pedidosManager.exportarTodasBodegas();
    }
}

function mostrarImportar() {
    if (window.pedidosManager) {
        window.pedidosManager.mostrarImportar();
    }
}

function cerrarImportarModal() {
    if (window.pedidosManager) {
        window.pedidosManager.cerrarImportarModal();
    }
}

function toggleExportDropdown() {
    // Verificar que sesionActual existe
    if (!window.pedidosManager || !window.pedidosManager.sesionActual) {
        console.error('Sesin no inicializada');
        return;
    }
    
    const esAdmin = pedidosManager.sesionActual.esAdmin;
    
    // Si no es admin, abrir directamente el modal de exportar
    if (!esAdmin) {
        mostrarModalExportarExcel();
        return;
    }
    
    // Para admin, mostrar dropdown con opciones
    const dropdown = document.getElementById('exportDropdown');
    
    // Configurar opciones segn tipo de usuario
    configurarOpcionesExport();
    
    dropdown.classList.toggle('show');
}

function configurarOpcionesExport() {
    // Verificar que sesionActual existe
    if (!window.pedidosManager || !window.pedidosManager.sesionActual) {
        return;
    }
    
    const esAdmin = window.pedidosManager.sesionActual.esAdmin;
    
    // Botones del dropdown
    const btnJSON = document.querySelector('button[onclick="exportarDatos()"]');
    const btnExcel = document.querySelector('button[onclick="mostrarModalExportarExcel()"]');
    const btnTodasBodegas = document.querySelector('button[onclick="exportarTodasBodegas()"]');
    
    // Ocultar JSON para todos
    if (btnJSON) {
        btnJSON.style.display = 'none';
    }
    
    // Excel siempre visible
    if (btnExcel) {
        btnExcel.style.display = 'block';
    }
    
    // "Exportar Todas las Bodegas" solo para admin
    if (btnTodasBodegas) {
        btnTodasBodegas.style.display = esAdmin ? 'block' : 'none';
    }
}

// Variables globales para importacin
let archivoSeleccionado = null;
let datosArchivo = null;

// Manejar archivo seleccionado
function manejarArchivoSeleccionado() {
    console.log(' manejarArchivoSeleccionado ejecutado');
    
    const fileInput = document.getElementById('fileInput');
    const archivo = fileInput.files[0];
    
    console.log(' Archivo seleccionado:', archivo ? archivo.name : 'ninguno');
    
    if (!archivo) {
        console.warn(' No se seleccion archivo');
        return;
    }
    
    archivoSeleccionado = archivo;
    
    // Mostrar informacin del archivo
    const archivoInfo = document.getElementById('archivoInfo');
    const nombreArchivo = document.getElementById('nombreArchivo');
    const tamanoArchivo = document.getElementById('tamanoArchivo');
    
    nombreArchivo.textContent = archivo.name;
    tamanoArchivo.textContent = `(${formatearTamano(archivo.size)})`;
    archivoInfo.style.display = 'block';
    
    console.log(' Informacin del archivo mostrada, iniciando lectura...');
    
    // Leer y procesar el archivo
    leerArchivo(archivo);
}

// Formatear tamao de archivo
function formatearTamano(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// Leer archivo Excel o CSV
function leerArchivo(archivo) {
    const reader = new FileReader();
    
    reader.onload = function(e) {
        try {
            let datos = [];
            
            if (archivo.name.toLowerCase().endsWith('.csv')) {
                // Procesar CSV
                const separador = document.getElementById('separadorCSV').value;
                const texto = e.target.result;
                const lineas = texto.split('\n');
                
                lineas.forEach(linea => {
                    if (linea.trim()) {
                        const columnas = linea.split(separador);
                        datos.push(columnas.map(col => col.trim().replace(/"/g, '')));
                    }
                });
            } else {
                // Procesar Excel
                const workbook = XLSX.read(e.target.result, { type: 'binary' });
                const nombreHoja = workbook.SheetNames[0];
                const hoja = workbook.Sheets[nombreHoja];
                const datosExcel = XLSX.utils.sheet_to_json(hoja, { header: 1 });
                datos = datosExcel.filter(fila => fila.some(celda => celda !== undefined && celda !== ''));
            }
            
            datosArchivo = datos;
            mostrarVistaPrevia(datos);
            
        } catch (error) {
            alert('Error al leer el archivo: ' + error.message);
        }
    };
    
    if (archivo.name.toLowerCase().endsWith('.csv')) {
        reader.readAsText(archivo);
    } else {
        reader.readAsBinaryString(archivo);
    }
}

// Mostrar vista previa de los datos
function mostrarVistaPrevia(datos) {
    const vistaPrevia = document.getElementById('vistaPrevia');
    const tablaPrevia = document.getElementById('tablaPrevia');
    const totalFilas = document.getElementById('totalFilas');
    const filasValidas = document.getElementById('filasValidas');
    const btnImportar = document.getElementById('btnImportar');
    
    if (datos.length === 0) {
        vistaPrevia.style.display = 'none';
        btnImportar.disabled = true;
        return;
    }
    
    // Determinar si omitir primera fila (encabezados)
    const tieneEncabezados = document.getElementById('tieneEncabezados').checked;
    const datosParaVista = tieneEncabezados ? datos.slice(0, 6) : datos.slice(0, 5);
    const datosParaProcesar = tieneEncabezados ? datos.slice(1) : datos;
    
    // Crear tabla de vista previa
    let tablaHTML = '<table class="tabla-vista-previa"><thead><tr>';
    tablaHTML += '<th>Domicilio (Gua)</th><th>Contacto (Celular)</th><th>Cliente</th><th>Direccin</th><th>Ciudad</th><th>Recauda</th><th>Contiene (Producto)</th>';
    tablaHTML += '</tr></thead><tbody>';
    
    datosParaVista.forEach((fila, index) => {
        if (tieneEncabezados && index === 0) {
            // Mostrar encabezados del archivo
            tablaHTML += '<tr style="background-color: #fff3cd;">';
            fila.forEach(celda => {
                tablaHTML += `<td><em>${celda || ''}</em></td>`;
            });
            tablaHTML += '</tr>';
        } else {
            tablaHTML += '<tr>';
            for (let i = 0; i < 7; i++) {
                tablaHTML += `<td>${fila[i] || ''}</td>`;
            }
            tablaHTML += '</tr>';
        }
    });
    
    tablaHTML += '</tbody></table>';
    tablaPrevia.innerHTML = tablaHTML;
    
    // Contar filas vlidas
    const filasValidasCount = datosParaProcesar.filter(fila => 
        fila[2] && fila[1] && fila[3] // Cliente, Celular, Direccin
    ).length;
    
    totalFilas.textContent = `Total de filas: ${datosParaProcesar.length}`;
    filasValidas.textContent = `Filas vlidas: ${filasValidasCount}`;
    
    vistaPrevia.style.display = 'block';
    btnImportar.disabled = filasValidasCount === 0;
}

// Procesar importacin
function procesarImportacion() {
    if (!datosArchivo || datosArchivo.length === 0) {
        alert('No hay datos para importar');
        return;
    }
    
    const tieneEncabezados = document.getElementById('tieneEncabezados').checked;
    const datosParaProcesar = tieneEncabezados ? datosArchivo.slice(1) : datosArchivo;
    
    if (confirm(`Ests seguro de importar ${datosParaProcesar.length} filas a la bodega ${pedidosManager.bodegaActual.toUpperCase()}?`)) {
        pedidosManager.procesarArchivoImportado(archivoSeleccionado, datosParaProcesar);
    }
}

// Cerrar dropdown al hacer clic fuera
document.addEventListener('click', function(event) {
    const dropdown = document.getElementById('exportDropdown');
    const dropdownToggle = document.querySelector('.dropdown-toggle');
    
    if (dropdown && !dropdown.contains(event.target) && !dropdownToggle.contains(event.target)) {
        dropdown.classList.remove('show');
    }
});

// Actualizar vista previa cuando cambie configuracin
document.addEventListener('DOMContentLoaded', function() {
    // Evento para actualizar vista previa al cambiar configuraciones
    const tieneEncabezados = document.getElementById('tieneEncabezados');
    const separadorCSV = document.getElementById('separadorCSV');
    
    if (tieneEncabezados) {
        tieneEncabezados.addEventListener('change', function() {
            if (datosArchivo) {
                mostrarVistaPrevia(datosArchivo);
            }
        });
    }
    
    if (separadorCSV) {
        separadorCSV.addEventListener('change', function() {
            if (archivoSeleccionado && archivoSeleccionado.name.toLowerCase().endsWith('.csv')) {
                leerArchivo(archivoSeleccionado);
            }
        });
    }
});

// Tabla de valores de domicilio por ciudad
const valoresDomicilio = {
    'cali': 4000,
    'barranquilla': 5000,
    'bogota': 6000,
    'pereira': 3500,
    'bucaramanga': 4500,
    'ibague': 3000,
    'neiva': 3500,
    'cartagena': 5500,
    'santa-marta': 5000,
    'cucuta': 4000,
    'valledupar': 4500,
    'manizales': 3500,
    'medellin': 4500,
    'pasto': 3000,
    'popayan': 3500,
    'tunja': 3000
};

// Funcin para actualizar valor de domicilio segn ciudad
function actualizarValorDomicilio() {
    const ciudadSelect = document.getElementById('ciudad');
    const valorDomicilioInput = document.getElementById('valorDomicilio');
    
    if (ciudadSelect && valorDomicilioInput) {
        const ciudadSeleccionada = ciudadSelect.value;
        if (ciudadSeleccionada && valoresDomicilio[ciudadSeleccionada]) {
            valorDomicilioInput.value = valoresDomicilio[ciudadSeleccionada];
            calcularTotal();
        }
    }
}

// Funcin para calcular el total a pagar  
function calcularTotal() {
    const recaudoInput = document.getElementById('recaudo');
    const valorDomicilioInput = document.getElementById('valorDomicilio');
    const totalPagarInput = document.getElementById('totalPagar');
    
    if (recaudoInput && valorDomicilioInput && totalPagarInput) {
        const recaudo = parseFloat(recaudoInput.value) || 0;
        const valorDomicilio = parseFloat(valorDomicilioInput.value) || 0;
        const total = recaudo - valorDomicilio;
        
        totalPagarInput.value = total.toFixed(2);
    }
}

// Funcin para actualizar fecha de reparto automticamente
function actualizarFechaReparto() {
    const estadoSelect = document.getElementById('estado');
    const fechaRepartoInput = document.getElementById('fechaReparto');
    
    if (estadoSelect && fechaRepartoInput) {
        if (estadoSelect.value === 'reparto') {
            // Si se cambia a estado REPARTO y no hay fecha, usar fecha y hora actual
            if (!fechaRepartoInput.value) {
                const now = new Date();
                const year = now.getFullYear();
                const month = String(now.getMonth() + 1).padStart(2, '0');
                const day = String(now.getDate()).padStart(2, '0');
                const hours = String(now.getHours()).padStart(2, '0');
                const minutes = String(now.getMinutes()).padStart(2, '0');
                fechaRepartoInput.value = `${year}-${month}-${day}T${hours}:${minutes}`;
            }
        }
    }
}

// Funciones globales para configuracin
function mostrarConfiguracion() {
    if (window.pedidosManager) {
        window.pedidosManager.abrirConfiguracion();
    }
}

function cerrarConfiguracionModal() {
    const modal = document.getElementById('configuracionModal');
    if (modal) {
        modal.style.display = 'none';
        document.body.style.overflow = 'auto';
    }
}

function cambiarTabConfig(tabName) {
    if (window.pedidosManager) {
        window.pedidosManager.cambiarTabConfiguracion(tabName);
    }
}

function mostrarFormularioCiudad() {
    pedidosManager.mostrarFormularioCiudad();
}

function cerrarCiudadModal() {
    pedidosManager.cerrarCiudadModal();
}

function guardarCiudadModal() {
    pedidosManager.guardarCiudad();
}

function mostrarImportarCiudades() {
    // Mostrar la seccin de importar ciudades
    document.getElementById('importarCiudades').style.display = 'block';
}

function cancelarImportarCiudades() {
    document.getElementById('importarCiudades').style.display = 'none';
}

function manejarArchivoCiudades() {
    const fileInput = document.getElementById('fileInputCiudades');
    const file = fileInput.files[0];
    
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            let data;
            if (file.name.endsWith('.csv')) {
                // Procesar CSV
                const csv = e.target.result;
                const lines = csv.split('\n');
                data = lines.slice(1).map(line => line.split(',').map(cell => cell.trim()));
            } else {
                // Procesar Excel
                const workbook = XLSX.read(e.target.result, { type: 'binary' });
                const sheetName = workbook.SheetNames[0];
                const worksheet = workbook.Sheets[sheetName];
                data = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
                data = data.slice(1); // Quitar encabezados
            }
            
            // Procesar datos de ciudades
            let ciudadesImportadas = 0;
            let errores = [];
            
            data.forEach((row, index) => {
                if (row.length >= 2 && row[0] && row[1]) {
                    const ciudad = {
                        id: pedidosManager.ciudades.length + ciudadesImportadas + 1,
                        nombre: row[0].toString().trim(),
                        valorDomicilio: parseFloat(row[1]) || 0,
                        activa: true
                    };
                    
                    pedidosManager.ciudades.push(ciudad);
                    ciudadesImportadas++;
                } else {
                    errores.push(`Fila ${index + 2}: Datos incompletos`);
                }
            });
            
            if (ciudadesImportadas > 0) {
                pedidosManager.renderizarTablaCiudades();
                cancelarImportarCiudades();
                alert(`Se importaron ${ciudadesImportadas} ciudades exitosamente`);
            } else {
                alert('No se pudieron importar ciudades. Verifique el formato del archivo.');
            }
            
        } catch (error) {
            alert('Error al procesar el archivo: ' + error.message);
        }
    };
    
    if (file.name.endsWith('.csv')) {
        reader.readAsText(file);
    } else {
        reader.readAsBinaryString(file);
    }
}

// Funciones para filtro de estados con checkboxes
function toggleEstadosDropdown() {
    const dropdown = document.getElementById('estadosFilterDropdown');
    const header = document.querySelector('.estados-filter-header');
    
    if (dropdown.classList.contains('show')) {
        dropdown.classList.remove('show');
        header.classList.remove('active');
    } else {
        dropdown.classList.add('show');
        header.classList.add('active');
    }
}

function actualizarFiltroEstados() {
    const checkboxes = document.querySelectorAll('#estadosFilterDropdown input[type="checkbox"]');
    const seleccionados = Array.from(checkboxes).filter(cb => cb.checked);
    const textoElement = document.getElementById('estadosSeleccionadosTexto');
    const fechaHelpText = document.getElementById('fechaHelpText');
    
    if (seleccionados.length === 0) {
        textoElement.textContent = 'Todos los estados';
        if (fechaHelpText) fechaHelpText.textContent = 'Filtra por fecha de creacin';
    } else if (seleccionados.length === 1) {
        const estado = seleccionados[0].value;
        textoElement.textContent = estado.toUpperCase();
        
        // Actualizar texto de ayuda segn el estado seleccionado
        if (fechaHelpText) {
            const textosAyuda = {
                'gestionada': 'Filtra por fecha de creacin del pedido',
                'reparto': 'Filtra por fecha cuando se marc en reparto',
                'entregada': 'Filtra por fecha de entrega',
                'novedad': 'Filtra por fecha cuando se registr la novedad',
                'aplazada': 'Filtra por fecha cuando se aplaz',
                'devuelta': 'Filtra por fecha de devolucin'
            };
            fechaHelpText.textContent = textosAyuda[estado] || `Filtra por fecha del estado ${estado}`;
        }
    } else if (seleccionados.length <= 3) {
        textoElement.textContent = seleccionados.map(cb => cb.value.toUpperCase()).join(', ');
        if (fechaHelpText) fechaHelpText.textContent = 'Filtra por fecha de creacin (mltiples estados)';
    } else {
        textoElement.textContent = `${seleccionados.length} estados seleccionados`;
        if (fechaHelpText) fechaHelpText.textContent = 'Filtra por fecha de creacin (mltiples estados)';
    }
    
    // Filtrar pedidos automticamente
    pedidosManager.filtrarPedidos();
}

// Cerrar dropdown al hacer clic fuera
document.addEventListener('click', function(event) {
    const container = document.querySelector('.estados-filter-container');
    const dropdown = document.getElementById('estadosFilterDropdown');
    const header = document.querySelector('.estados-filter-header');
    
    if (container && !container.contains(event.target)) {
        if (dropdown && dropdown.classList.contains('show')) {
            dropdown.classList.remove('show');
            header.classList.remove('active');
        }
    }
});

// Funciones para modal de exportar a Excel
function mostrarModalExportarExcel() {
    console.log('Abriendo modal de exportar Excel...');
    
    // Actualizar nombre de bodega en el modal
    const bodegaCapitalizada = pedidosManager.bodegaActual.charAt(0).toUpperCase() + 
        pedidosManager.bodegaActual.slice(1).replace('-', ' ');
    document.getElementById('bodegaExportacion').textContent = bodegaCapitalizada;
    
    // Actualizar contador de pedidos
    actualizarContadorExportacion();
    
    // Mostrar modal
    document.getElementById('exportarExcelModal').style.display = 'block';
    console.log('Modal abierto');
}

function cerrarModalExportarExcel() {
    document.getElementById('exportarExcelModal').style.display = 'none';
}

function actualizarContadorExportacion() {
    const estadosSeleccionados = obtenerEstadosSeleccionados();
    const fechaEntrega = document.getElementById('fechaExportacionEntrega')?.value;
    const filtroTienda = (document.getElementById('filterTiendaExport')?.value || '').toLowerCase().trim();
    
    console.log(' DEBUG EXPORTACIN:');
    console.log('Estados seleccionados:', estadosSeleccionados);
    console.log('Fecha seleccionada:', fechaEntrega);
    
    let pedidos = pedidosManager.obtenerPedidosBodegaActual();
    console.log('Total pedidos en bodega:', pedidos.length);
    
    // Aplicar filtro de estados
    if (estadosSeleccionados.length > 0) {
        pedidos = pedidos.filter(p => estadosSeleccionados.includes(p.estado));
        console.log('Despus de filtro de estado:', pedidos.length);
        console.log('Pedidos filtrados por estado:', pedidos.map(p => `${p.id} (${p.estado})`));
    }

    // Aplicar filtro por tienda
    if (filtroTienda) {
        pedidos = pedidos.filter(p => {
            const nombre = (p.tiendaNombre || p.tienda_nombre || '').toLowerCase();
            const cedula = (p.tiendaCedula || p.tienda_cedula || '').toLowerCase();
            return nombre.includes(filtroTienda) || cedula.includes(filtroTienda);
        });
        console.log('Despus de filtro de tienda:', pedidos.length);
    }
    
    // Aplicar filtro de fecha de entrega para pedidos entregados
    if (fechaEntrega && estadosSeleccionados.includes('entregada')) {
        console.log(' Aplicando filtro de fecha de entrega...');
        
        // Ver todos los pedidos entregados y sus fechas
        const entregados = pedidos.filter(p => p.estado === 'entregada');
        console.log('Pedidos entregados encontrados:', entregados.length);
        entregados.forEach(p => {
            console.log(`Pedido ${p.id}: fechaEntrega = ${p.fechaEntrega}, convertida = ${pedidosManager.convertirFechaAISO(p.fechaEntrega)}`);
        });
        
        pedidos = pedidos.filter(p => {
            // Si es pedido entregado, verificar fecha
            if (p.estado === 'entregada') {
                if (p.fechaEntrega) {
                    const fechaEntregaPedido = pedidosManager.convertirFechaAISO(p.fechaEntrega);
                    const coincide = fechaEntregaPedido === fechaEntrega;
                    console.log(`Pedido ${p.id}: ${fechaEntregaPedido} vs ${fechaEntrega} = ${coincide}`);
                    return coincide;
                }
                // Si es entregado pero no tiene fechaEntrega, no incluir
                console.log(`Pedido ${p.id}: entregado pero sin fechaEntrega`);
                return false;
            }
            // Mantener todos los otros estados sin filtro de fecha
            console.log(`Pedido ${p.id}: manteniendo (estado: ${p.estado})`);
            return true;
        });
        console.log('Despus de filtro de fecha:', pedidos.length);
    }
    
    let texto = '';
    if (estadosSeleccionados.length === 0) {
        texto = `Se exportarn ${pedidos.length} pedidos de todos los estados`;
    } else {
        texto = `Se exportarn ${pedidos.length} pedidos (Estados: ${estadosSeleccionados.map(e => e.toUpperCase()).join(', ')})`;
        if (fechaEntrega && estadosSeleccionados.includes('entregada')) {
            texto += ` - Entregados el: ${fechaEntrega}`;
        }
    }
    if (filtroTienda) {
        texto += ` - Tienda: ${filtroTienda}`;
    }
    
    console.log('Texto final:', texto);
    document.getElementById('contadorPedidos').textContent = texto;
}

function obtenerEstadosSeleccionados() {
    const checkboxes = document.querySelectorAll('#estadosCheckboxes input[type="checkbox"]:checked');
    const seleccionados = Array.from(checkboxes).map(checkbox => checkbox.value);
    return seleccionados;
}

function ejecutarExportacionExcel() {
    console.log(' Ejecutando exportacin Excel');
    
    const estadosSeleccionados = obtenerEstadosSeleccionados();
    const fechaEntrega = document.getElementById('fechaExportacionEntrega').value;
    const filtroTienda = (document.getElementById('filterTiendaExport')?.value || '').toLowerCase().trim();
    
    console.log('Estados obtenidos:', estadosSeleccionados);
    console.log('Fecha de entrega seleccionada:', fechaEntrega);
    
    // Exportar con los filtros seleccionados
    pedidosManager.exportarAExcel(estadosSeleccionados, false, false, fechaEntrega, filtroTienda);
    cerrarModalExportarExcel();
}

// Funciones para modal de actualizaciones
function mostrarImportarActualizaciones() {
    document.getElementById('actualizacionesModal').style.display = 'block';
}

function cerrarActualizacionesModal() {
    document.getElementById('actualizacionesModal').style.display = 'none';
    document.getElementById('archivoActualizaciones').value = '';
    document.getElementById('previewActualizaciones').style.display = 'none';
    document.getElementById('btnActualizar').disabled = true;
}

function validarArchivoActualizaciones() {
    const archivo = document.getElementById('archivoActualizaciones').files[0];
    if (!archivo) return;

    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            let data;
            const extension = archivo.name.split('.').pop().toLowerCase();
            
            if (extension === 'csv') {
                // Procesar CSV
                const lines = e.target.result.split('\n');
                const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));
                data = lines.slice(1).filter(line => line.trim()).map(line => {
                    const values = line.split(',').map(v => v.trim().replace(/"/g, ''));
                    const row = {};
                    headers.forEach((header, index) => {
                        row[header] = values[index] || '';
                    });
                    return row;
                });
                
                // Tambin procesar fechas en CSV por si hay nmeros seriales
                data = data.map(row => {
                    const convertedRow = { ...row };
                    Object.keys(convertedRow).forEach(key => {
                        if (key.toLowerCase().includes('fecha') && 
                            convertedRow[key] && 
                            !isNaN(convertedRow[key]) && 
                            Number(convertedRow[key]) > 1000) {
                            // Si es un nmero grande, probablemente es un serial de Excel
                            convertedRow[key] = convertirNumeroExcelAFecha(Number(convertedRow[key]));
                        }
                    });
                    return convertedRow;
                });
            } else {
                // Procesar Excel
                const workbook = XLSX.read(e.target.result, { type: 'binary' });
                const sheetName = workbook.SheetNames[0];
                const sheet = workbook.Sheets[sheetName];
                data = XLSX.utils.sheet_to_json(sheet);
                
                // Convertir nmeros seriales de Excel a fechas legibles
                data = data.map(row => {
                    const convertedRow = { ...row };
                    Object.keys(convertedRow).forEach(key => {
                        if (key.toLowerCase().includes('fecha') && typeof convertedRow[key] === 'number') {
                            // Convertir nmero serial de Excel a fecha
                            convertedRow[key] = convertirNumeroExcelAFecha(convertedRow[key]);
                        }
                    });
                    return convertedRow;
                });
            }

            mostrarPreviewActualizaciones(data);
        } catch (error) {
            alert('Error al procesar el archivo: ' + error.message);
        }
    };

    if (archivo.name.toLowerCase().endsWith('.csv')) {
        reader.readAsText(archivo);
    } else {
        reader.readAsBinaryString(archivo);
    }
}

// Funcin para convertir nmero serial de Excel a fecha legible
function convertirNumeroExcelAFecha(numeroSerial) {
    // Usar la funcin nativa de XLSX para conversin precisa
    try {
        // XLSX.SSF.parse_date_code convierte nmeros seriales de Excel correctamente
        const fechaExcel = XLSX.SSF.parse_date_code(numeroSerial);
        
        if (fechaExcel) {
            // Crear fecha usando los componentes exactos de Excel
            const fechaResultado = new Date(fechaExcel.y, fechaExcel.m - 1, fechaExcel.d);
            
            // Formatear como YYYY-MM-DD
            const year = fechaResultado.getFullYear();
            const month = String(fechaResultado.getMonth() + 1).padStart(2, '0');
            const day = String(fechaResultado.getDate()).padStart(2, '0');
            
            const resultado = `${year}-${month}-${day}`;
            console.log(`Conversin Excel (XLSX): ${numeroSerial}  ${resultado}`);
            return resultado;
        }
    } catch (error) {
        console.warn('Error con XLSX.SSF.parse_date_code, usando mtodo alternativo:', error);
    }
    
    // Mtodo alternativo si falla XLSX
    // Excel epoch: 1 de enero de 1900 (pero Excel piensa que 1900 es bisiesto cuando no lo es)
    const fechaBase = new Date(1900, 0, 1);
    let diasAAgregar = numeroSerial - 1;
    
    // Corregir el error del ao bisiesto de Excel
    if (numeroSerial >= 60) {
        diasAAgregar = diasAAgregar - 1;
    }
    
    const fechaResultado = new Date(fechaBase.getTime() + diasAAgregar * 24 * 60 * 60 * 1000);
    
    const year = fechaResultado.getFullYear();
    const month = String(fechaResultado.getMonth() + 1).padStart(2, '0');
    const day = String(fechaResultado.getDate()).padStart(2, '0');
    
    const resultado = `${year}-${month}-${day}`;
    console.log(`Conversin Excel (alternativa): ${numeroSerial}  ${resultado}`);
    return resultado;
}

function mostrarPreviewActualizaciones(data) {
    if (data.length === 0) {
        alert('El archivo est vaco');
        return;
    }

    // Validar que tenga las columnas necesarias
    const primeraFila = data[0];
    const columnasNecesarias = ['guia', 'estado'];
    const columnasEncontradas = Object.keys(primeraFila).map(k => k.toLowerCase());
    
    const columnasFaltantes = columnasNecesarias.filter(col => 
        !columnasEncontradas.some(found => found.includes(col))
    );

    if (columnasFaltantes.length > 0) {
        alert(`Faltan columnas necesarias: ${columnasFaltantes.join(', ')}\nColumnas encontradas: ${Object.keys(primeraFila).join(', ')}`);
        return;
    }

    // Mostrar preview
    let html = '<table class="preview-table"><thead><tr>';
    Object.keys(primeraFila).forEach(key => {
        html += `<th>${key}</th>`;
    });
    html += '</tr></thead><tbody>';

    const filasMostrar = Math.min(5, data.length);
    for (let i = 0; i < filasMostrar; i++) {
        html += '<tr>';
        Object.keys(primeraFila).forEach(key => {
            html += `<td>${data[i][key] || ''}</td>`;
        });
        html += '</tr>';
    }
    html += '</tbody></table>';

    document.getElementById('tablaPreviewActualizaciones').innerHTML = html;
    document.getElementById('infoActualizaciones').innerHTML = `Se encontraron ${data.length} filas. ${filasMostrar < data.length ? `Mostrando las primeras ${filasMostrar}.` : ''}`;
    document.getElementById('previewActualizaciones').style.display = 'block';
    document.getElementById('btnActualizar').disabled = false;

    // Guardar datos para procesamiento (ya convertidos)
    window.datosActualizacion = data;
}

function procesarActualizaciones() {
    if (!window.datosActualizacion) {
        alert('No hay datos para procesar');
        return;
    }

    const datos = window.datosActualizacion;
    let procesados = 0;
    let errores = 0;
    let noEncontrados = 0;
    let detallesErrores = [];
    let detallesProcesados = [];

    console.log('Iniciando procesamiento de actualizaciones:', datos);

    datos.forEach((fila, index) => {
        try {
            // Buscar columnas de gua, estado, novedad y fecha
            const guiaCol = Object.keys(fila).find(k => k.toLowerCase().includes('guia'));
            const estadoCol = Object.keys(fila).find(k => k.toLowerCase().includes('estado'));
            const novedadCol = Object.keys(fila).find(k => k.toLowerCase().includes('novedad'));
            const fechaCol = Object.keys(fila).find(k => k.toLowerCase().includes('fecha'));

            console.log(`Fila ${index + 1}:`, fila);
            console.log(`Columnas encontradas - Gua: ${guiaCol}, Estado: ${estadoCol}, Novedad: ${novedadCol}, Fecha: ${fechaCol}`);

            const guia = fila[guiaCol]?.toString().trim();
            const nuevoEstado = fila[estadoCol]?.toString().trim().toLowerCase();
            const novedad = novedadCol ? fila[novedadCol]?.toString().trim() : '';
            const fechaPersonalizada = fechaCol ? fila[fechaCol]?.toString().trim() : '';

            console.log(`Valores - Gua: "${guia}", Estado: "${nuevoEstado}", Novedad: "${novedad}", Fecha: "${fechaPersonalizada}"`);
            console.log(`Procesando fecha personalizada para ${guia}: "${fechaPersonalizada}" (tipo: ${typeof fechaPersonalizada})`);

            if (!guia || !guia.startsWith('DOM-')) {
                console.log(`Fila ${index + 1}: Gua invlida o vaca`);
                return;
            }

            // Buscar el pedido por gua
            const pedido = pedidosManager.buscarPedidoPorGuia(guia);
            console.log(`Pedido encontrado para ${guia}:`, pedido);
            
            if (!pedido) {
                noEncontrados++;
                detallesErrores.push(`Fila ${index + 1}: Pedido ${guia} no encontrado`);
                return;
            }

            // Validar estado
            const estadosValidos = ['devuelta', 'gestionada', 'reparto', 'entregada', 'aplazada', 'novedad'];
            if (!estadosValidos.includes(nuevoEstado)) {
                errores++;
                detallesErrores.push(`Fila ${index + 1}: Estado "${nuevoEstado}" no vlido. Estados vlidos: ${estadosValidos.join(', ')}`);
                return;
            }

            // Actualizar estado
            const actualizado = pedidosManager.actualizarEstadoPedido(pedido.id, nuevoEstado, fechaPersonalizada);
            console.log(`Estado actualizado para ${guia}: ${actualizado}`);

            // Agregar novedad si existe
            if (novedad && novedad !== '') {
                const novedadAgregada = pedidosManager.agregarNovedadAPedido(pedido.id, novedad, fechaPersonalizada);
                console.log(`Novedad agregada para ${guia}: ${novedadAgregada}`);
            }

            procesados++;
            const fechaInfo = fechaPersonalizada ? ` (fecha: ${fechaPersonalizada})` : '';
            detallesProcesados.push(`${guia}  ${nuevoEstado}${novedad ? ' + novedad' : ''}${fechaInfo}`);
        } catch (error) {
            console.error('Error procesando fila:', error);
            errores++;
            detallesErrores.push(`Fila ${index + 1}: Error - ${error.message}`);
        }
    });

    // Mostrar resumen detallado
    let mensaje = `Actualizaciones procesadas:\n\n`;
    mensaje += ` Procesados exitosamente: ${procesados}\n`;
    if (procesados > 0) {
        mensaje += `   ${detallesProcesados.slice(0, 3).join('\n   ')}\n`;
        if (detallesProcesados.length > 3) {
            mensaje += `   ... y ${detallesProcesados.length - 3} ms\n`;
        }
        mensaje += `\n`;
    }
    
    if (noEncontrados > 0) mensaje += ` Pedidos no encontrados: ${noEncontrados}\n`;
    if (errores > 0) {
        mensaje += ` Errores: ${errores}\n`;
        mensaje += `   ${detallesErrores.slice(0, 2).join('\n   ')}\n`;
        if (detallesErrores.length > 2) {
            mensaje += `   ... y ${detallesErrores.length - 2} ms errores\n`;
        }
    }

    console.log('Resumen completo:', { procesados, errores, noEncontrados, detallesErrores, detallesProcesados });
    
    alert(mensaje);

    // Actualizar vista y cerrar modal
    if (procesados > 0) {
        pedidosManager.renderizarTabla();
        pedidosManager.actualizarEstadisticas();
    }
    cerrarActualizacionesModal();
}

// Inicializar aplicacin cuando se carga el DOM
document.addEventListener('DOMContentLoaded', function() {
    window.pedidosManager = new PedidosManager();
    
    // Establecer fecha y hora actual al cargar
    const fechaHoraInput = document.getElementById('fechaHoraSubida');
    if (fechaHoraInput) {
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        const hours = String(now.getHours()).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        fechaHoraInput.value = `${year}-${month}-${day}T${hours}:${minutes}`;
    }

    // Event listeners ya estn configurados en las funciones onchange del HTML
    
    // Event listeners para modal de fecha de entrega
    const fechaEntregaModal = document.getElementById('fechaEntregaModal');
    if (fechaEntregaModal) {
        // Cerrar modal al hacer clic fuera
        fechaEntregaModal.addEventListener('click', function(e) {
            if (e.target === fechaEntregaModal) {
                cerrarModalFechaEntrega();
            }
        });
        
        // Cerrar modal con Escape
        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape' && fechaEntregaModal.style.display === 'block') {
                cerrarModalFechaEntrega();
            }
        });
    }
});

// Funcin global para cerrar sesin
function cerrarSesion() {
    abrirModalCerrarSesionAdmin();
}

function abrirModalCerrarSesionAdmin() {
    const modal = document.getElementById('modalCerrarSesionAdmin');
    if (modal) modal.style.display = 'block';
}

function cerrarModalCerrarSesionAdmin() {
    const modal = document.getElementById('modalCerrarSesionAdmin');
    if (modal) modal.style.display = 'none';
}

function confirmarCerrarSesionAdmin() {
    localStorage.removeItem('sesionActual');
    window.location.href = 'index.html';
}

// === FUNCIONES PARA MODAL DE FECHA DE ENTREGA ===

// Funcin global para cerrar modal de fecha de entrega
function cerrarModalFechaEntrega() {
    const modal = document.getElementById('fechaEntregaModal');
    if (modal) {
        modal.style.display = 'none';
        modal.classList.remove('show'); // Remover clase show si existe
    }
    document.body.style.overflow = 'auto';
    document.body.classList.remove('modal-open'); // Remover clase modal-open si existe
    
    // Limpiar variables y formulario
    if (window.pedidosManager) {
        window.pedidosManager.pedidoParaEntregar = null;
    }
    
    const fechaInput = document.getElementById('fechaEntrega');
    if (fechaInput) {
        fechaInput.value = '';
    }
    
    // Remover cualquier backdrop si existe
    const backdrops = document.querySelectorAll('.modal-backdrop');
    backdrops.forEach(backdrop => backdrop.remove());
    
    console.log(' Modal de fecha de entrega cerrado completamente');
}

// === FUNCIONES PARA IMPORTAR CIUDADES ===

function mostrarImportarCiudades() {
    document.getElementById('importarCiudades').style.display = 'block';
}

function cancelarImportarCiudades() {
    document.getElementById('importarCiudades').style.display = 'none';
    document.getElementById('fileInputCiudades').value = '';
}

async function manejarArchivoCiudades() {
    const fileInput = document.getElementById('fileInputCiudades');
    const file = fileInput.files[0];
    
    if (!file) return;

    try {
        let ciudades = [];
        
        if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
            // Procesar archivo Excel
            const arrayBuffer = await file.arrayBuffer();
            const workbook = XLSX.read(arrayBuffer, { type: 'array' });
            
            // Obtener la primera hoja
            const firstSheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[firstSheetName];
            
            // Convertir a JSON
            const data = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
            
            // Procesar datos (saltar la primera fila si es encabezado)
            for (let i = 1; i < data.length; i++) {
                const row = data[i];
                if (row && row.length >= 2) {
                    const ciudad = String(row[0] || '').trim();
                    const costo = row[1];
                    
                    if (ciudad && costo !== undefined && costo !== null && !isNaN(costo)) {
                        ciudades.push({
                            nombre: ciudad,
                            valor_domicilio: parseFloat(costo)
                        });
                    }
                }
            }
        } else if (file.name.endsWith('.csv')) {
            // Procesar CSV
            const text = await file.text();
            const lines = text.split('\n').filter(line => line.trim());
            for (let i = 1; i < lines.length; i++) { // Saltar header
                const [nombre, valor_domicilio] = lines[i].split(',').map(str => str.trim());
                if (nombre && valor_domicilio && !isNaN(valor_domicilio)) {
                    ciudades.push({
                        nombre: nombre.replace(/"/g, ''),
                        valor_domicilio: parseFloat(valor_domicilio)
                    });
                }
            }
        } else {
            alert('Formato de archivo no soportado. Use .xlsx, .xls o .csv');
            return;
        }
        
        if (ciudades.length === 0) {
            alert('No se encontraron datos vlidos en el archivo');
            return;
        }

        console.log('Ciudades extradas:', ciudades);

        // Enviar a la API
        const response = await fetch('http://localhost:3000/api/ciudades/import', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            },
            body: JSON.stringify({ ciudades })
        });

        const result = await response.json();
        
        if (response.ok) {
            // Recargar ciudades
            await window.pedidosManager.cargarCiudades();
            window.pedidosManager.renderizarTablaCiudades();
            window.pedidosManager.actualizarOpcionesCiudades();
            
            cancelarImportarCiudades();
            alert(`Importacin exitosa: ${result.message}`);
        } else {
            alert(`Error al importar: ${result.error}`);
        }
    } catch (error) {
        console.error('Error al procesar archivo:', error);
        alert('Error al procesar el archivo. Verifique el formato.');
    }
}

// Funcin global para confirmar entrega con fecha seleccionada
async function confirmarEntrega() {
    const fechaEntrega = document.getElementById('fechaEntrega').value;
    
    if (!fechaEntrega) {
        alert('Por favor selecciona la fecha de entrega');
        return;
    }
    
    // Usar la fecha seleccionada sin cambio de zona horaria
    const [year, month, day] = fechaEntrega.split('-');
    const fechaEntregaISO = `${year}-${month}-${day}T12:00:00.000Z`;
    
    // Buscar el pedido y actualizar
    const pedidoId = pedidosManager.pedidoParaEntregar;
    let pedidoEncontrado = null;
    let bodegaPedido = null;
    let indexPedido = -1;
    
    for (const bodega in pedidosManager.pedidosPorBodega) {
        const index = pedidosManager.pedidosPorBodega[bodega].findIndex(p => p.id === pedidoId);
        if (index !== -1) {
            pedidoEncontrado = pedidosManager.pedidosPorBodega[bodega][index];
            bodegaPedido = bodega;
            indexPedido = index;
            break;
        }
    }
    
    if (pedidoEncontrado && bodegaPedido !== null && indexPedido !== -1) {
        // Actualizar estado
        pedidoEncontrado.estado = 'entregada';
        
        // Fecha de cambio de estado = AHORA (cuando se est haciendo el cambio) usando zona Colombia
        const fechaCambioAhora = pedidosManager.obtenerFechaActualColombia();
        pedidoEncontrado.fechaCambioEstado = fechaCambioAhora;
        
        // Fecha de entrega = fecha seleccionada por el usuario
        pedidoEncontrado.fechaEntrega = fechaEntregaISO;
        
        console.log(` Pedido ${pedidoId}:`);
        console.log(`   - Fecha de cambio de estado: ${fechaCambioAhora}`);
        console.log(`   - Fecha de entrega real: ${fechaEntregaISO}`);
        
        // Agregar al historial si no existe
        if (!pedidoEncontrado.historialEstados) {
            pedidoEncontrado.historialEstados = [];
        }
        
        pedidoEncontrado.historialEstados.push({
            estado: 'entregada',
            fecha: fechaCambioAhora, // Usar fecha de cambio de estado, no fecha de entrega
            usuario: 'Usuario'
        });
        
        pedidosManager.guardarPedidos();
        pedidosManager.actualizarEstadisticas();
        pedidosManager.renderizarTabla();
        
        // Sincronizar con BD antes de cerrar modal
        await pedidosManager.sincronizarPedidosConDB();
        
        pedidosManager.mostrarNotificacion(`Pedido marcado como entregado el ${fechaEntrega}`, 'success');
        
        // Cerrar modal con delay para asegurar sincronizacin
        setTimeout(() => {
            cerrarModalFechaEntrega();
        }, 100);
    } else {
        console.error(' Pedido no encontrado:', pedidoId);
        pedidosManager.mostrarNotificacion('Error: No se pudo encontrar el pedido', 'error');
    }
}

// ==================== GESTIN DE BODEGAS ====================

// Variables globales para gestin de bodegas
let bodegasData = [];
let editandoBodega = null;

// Funcin para cargar ciudades SIN asignar en el dropdown del modal de cobertura
async function cargarCiudadesSinAsignar() {
    try {
        const response = await fetch('http://localhost:3000/api/bodegas/ciudades/sin-asignar', {
            headers: {
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            }
        });

        if (response.ok) {
            const ciudades = await response.json();
            const select = document.getElementById('selectCiudadCobertura');
            
            // Limpiar opciones existentes excepto la primera
            select.innerHTML = '<option value="">Selecciona una ciudad...</option>';
            
            // Agregar cada ciudad como opcin
            ciudades.forEach(ciudad => {
                const option = document.createElement('option');
                option.value = ciudad.id_ciudad;
                option.textContent = `${ciudad.nombre} - $${ciudad.valor_domicilio.toLocaleString()}`;
                select.appendChild(option);
            });
        } else {
            console.error('Error al cargar ciudades sin asignar:', response.statusText);
        }
    } catch (error) {
        console.error('Error al cargar ciudades sin asignar:', error);
    }
}

// Funcin para renderizar la lista de cobertura actual de una bodega
function renderizarCoberturaActual(ciudadesCobertura) {
    const container = document.getElementById('listaCoberturaActual');
    
    if (!ciudadesCobertura || ciudadesCobertura.length === 0) {
        container.innerHTML = '<p style="color: #6c757d; font-style: italic;">Sin ciudades asignadas</p>';
        return;
    }
    
    container.innerHTML = ciudadesCobertura.map(ciudad => `
        <div class="cobertura-item" style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; margin: 5px 0; background: #f8f9fa; border-radius: 6px; border: 1px solid #e9ecef;">
            <span style="font-weight: 500;">${ciudad.nombre} <span style="color: #6c757d; font-size: 0.85em;">- $${ciudad.valor_domicilio.toLocaleString()}</span></span>
            <button type="button" class="btn-quitar-cobertura" data-ciudad-id="${ciudad.id}" style="background: #dc3545; color: white; border: none; border-radius: 4px; padding: 4px 8px; cursor: pointer; font-size: 0.8em;">
                <i class="fas fa-times"></i> Quitar
            </button>
        </div>
    `).join('');
    
    // Agregar event listeners a los botones de quitar
    container.querySelectorAll('.btn-quitar-cobertura').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const ciudadId = e.currentTarget.dataset.ciudadId;
            const bodegaId = document.getElementById('bodegaIdModal').value;
            await quitarCoberturaDeCity(bodegaId, ciudadId);
        });
    });
}

// Funcin para agregar ciudad a la cobertura
async function agregarCiudadACobertura() {
    const bodegaId = document.getElementById('bodegaIdModal').value;
    const ciudadId = document.getElementById('selectCiudadCobertura').value;
    
    if (!ciudadId) {
        alert('Selecciona una ciudad para agregar');
        return;
    }
    
    try {
        const response = await fetch(`http://localhost:3000/api/bodegas/${bodegaId}/cobertura`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            },
            body: JSON.stringify({ ciudad_id: ciudadId })
        });
        
        if (response.ok) {
            pedidosManager.mostrarNotificacion('Ciudad agregada a cobertura', 'success');
            // Recargar la informacin de la bodega
            await recargarCoberturaModal(bodegaId);
        } else {
            const error = await response.json();
            alert('Error: ' + (error.mensaje || 'No se pudo agregar la ciudad'));
        }
    } catch (error) {
        console.error('Error al agregar cobertura:', error);
        alert('Error al agregar la ciudad a la cobertura');
    }
}

// Funcin para quitar ciudad de la cobertura
async function quitarCoberturaDeCity(bodegaId, ciudadId) {
    if (!confirm('Ests seguro de quitar esta ciudad de la cobertura?')) {
        return;
    }
    
    try {
        const response = await fetch(`http://localhost:3000/api/bodegas/${bodegaId}/cobertura/${ciudadId}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            }
        });
        
        if (response.ok) {
            pedidosManager.mostrarNotificacion('Ciudad removida de cobertura', 'success');
            await recargarCoberturaModal(bodegaId);
        } else {
            const error = await response.json();
            alert('Error: ' + (error.mensaje || 'No se pudo quitar la ciudad'));
        }
    } catch (error) {
        console.error('Error al quitar cobertura:', error);
        alert('Error al quitar la ciudad de la cobertura');
    }
}

// Funcin para recargar la cobertura en el modal
async function recargarCoberturaModal(bodegaId) {
    try {
        const response = await fetch(`http://localhost:3000/api/bodegas/${bodegaId}`, {
            headers: {
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            }
        });
        
        if (response.ok) {
            const bodega = await response.json();
            renderizarCoberturaActual(bodega.ciudades_cobertura || []);
            await cargarCiudadesSinAsignar();
        }
    } catch (error) {
        console.error('Error al recargar cobertura:', error);
    }
}

// Funcin para mostrar el formulario de nueva bodega
async function mostrarFormularioBodega() {
    editandoBodega = null;
    document.getElementById('tituloModalBodega').innerHTML = '<i class="fas fa-warehouse"></i> Nueva Bodega';
    document.getElementById('bodegaModalForm').reset();
    document.getElementById('bodegaIdModal').value = '';
    
    // Ocultar seccin de cobertura (solo se muestra al editar)
    document.getElementById('seccionCobertura').style.display = 'none';
    
    // Ocultar hint de contrasea
    const passwordHint = document.getElementById('passwordHint');
    if (passwordHint) passwordHint.style.display = 'none';
    
    // Hacer el campo de contrasea requerido
    document.getElementById('passwordBodegaModal').required = true;
    
    document.getElementById('bodegaModal').style.display = 'block';
}

// Funcin para cerrar el modal de bodega
function cerrarBodegaModal() {
    document.getElementById('bodegaModal').style.display = 'none';
    editandoBodega = null;
}

// Funcin para configurar event listeners especficos de bodegas
function configurarEventListenersBodegas() {
    // Botn Nueva Bodega
    const btnMostrarFormularioBodega = document.getElementById('btnMostrarFormularioBodega');
    if (btnMostrarFormularioBodega) {
        btnMostrarFormularioBodega.removeEventListener('click', mostrarFormularioBodega);
        btnMostrarFormularioBodega.addEventListener('click', mostrarFormularioBodega);
    }

    // Modal - botn X para cerrar
    const cerrarBodegaModalX = document.getElementById('cerrarBodegaModalX');
    if (cerrarBodegaModalX) {
        cerrarBodegaModalX.removeEventListener('click', cerrarBodegaModal);
        cerrarBodegaModalX.addEventListener('click', cerrarBodegaModal);
    }

    // Modal - botn Cancelar
    const btnCancelarBodegaModal = document.getElementById('btnCancelarBodegaModal');
    if (btnCancelarBodegaModal) {
        btnCancelarBodegaModal.removeEventListener('click', cerrarBodegaModal);
        btnCancelarBodegaModal.addEventListener('click', cerrarBodegaModal);
    }

    // Modal - botn Guardar
    const btnGuardarBodegaModal = document.getElementById('btnGuardarBodegaModal');
    if (btnGuardarBodegaModal) {
        btnGuardarBodegaModal.removeEventListener('click', guardarBodegaModal);
        btnGuardarBodegaModal.addEventListener('click', guardarBodegaModal);
    }
    
    // Modal - botn Agregar Cobertura
    const btnAgregarCobertura = document.getElementById('btnAgregarCobertura');
    if (btnAgregarCobertura) {
        btnAgregarCobertura.removeEventListener('click', agregarCiudadACobertura);
        btnAgregarCobertura.addEventListener('click', agregarCiudadACobertura);
    }

    // Cerrar modal al hacer clic fuera
    const bodegaModal = document.getElementById('bodegaModal');
    if (bodegaModal) {
        bodegaModal.removeEventListener('click', cerrarModalFuera);
        bodegaModal.addEventListener('click', cerrarModalFuera);
    }
}

// Funcin para cerrar modal al hacer clic fuera
function cerrarModalFuera(event) {
    if (event.target === event.currentTarget) {
        cerrarBodegaModal();
    }
}

// Funcin para guardar bodega (nueva o editada)
async function guardarBodegaModal() {
    console.log('=== DEBUG: guardarBodegaModal iniciada ===');
    
    const nombre = document.getElementById('nombreBodegaModal').value.trim();
    const email = document.getElementById('emailBodegaModal').value.trim();
    const password = document.getElementById('passwordBodegaModal').value.trim();
    const prefijo = document.getElementById('prefijoBodegaModal').value.trim().toUpperCase();
    const bodegaId = document.getElementById('bodegaIdModal').value;

    console.log('DEBUG: Valores del formulario:');
    console.log('- nombre:', nombre);
    console.log('- email:', email);
    console.log('- password:', password ? '[PRESENTE]' : '[VACO]');
    console.log('- prefijo:', prefijo);
    console.log('- bodegaId (edicin):', bodegaId);

    // Validaciones
    if (!nombre || !email || !prefijo) {
        console.log('DEBUG: Faltan campos requeridos');
        alert('Nombre, email y prefijo son obligatorios');
        return;
    }
    
    // Validar prefijo (2-5 letras maysculas)
    if (!/^[A-Z]{2,5}$/.test(prefijo)) {
        alert('El prefijo debe tener entre 2 y 5 letras (sin nmeros ni smbolos)');
        return;
    }
    
    // En modo crear, password es obligatorio
    if (!bodegaId && !password) {
        alert('La contrasea es obligatoria para crear una nueva bodega');
        return;
    }

    // Validar formato de email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
        alert('Por favor, ingresa un email vlido');
        return;
    }

    const bodegaData = {
        nombre: nombre,
        email: email,
        prefijo_guia: prefijo,
        es_admin: false
    };
    
    // Solo incluir password si se proporcion
    if (password) {
        bodegaData.password = password;
    }

    try {
        let response;
        let successMessage;

        if (bodegaId) {
            // Editar bodega existente
            response = await fetch(`http://localhost:3000/api/bodegas/${bodegaId}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify(bodegaData)
            });
            successMessage = 'Bodega actualizada exitosamente';
        } else {
            // Crear nueva bodega
            response = await fetch('http://localhost:3000/api/bodegas', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify(bodegaData)
            });
            successMessage = 'Bodega creada exitosamente';
        }

        const result = await response.json();

        if (response.ok) {
            // Mostrar notificacin de xito
            if (window.pedidosManager && window.pedidosManager.mostrarNotificacion) {
                window.pedidosManager.mostrarNotificacion(successMessage, 'success');
            } else {
                alert(successMessage);
            }
            
            cerrarBodegaModal();
            
            // Actualizar la lista automticamente
            await actualizarListaBodegas();
            
            // Reconfigurar event listeners despus de actualizar
            setTimeout(() => {
                configurarEventListenersBodegas();
            }, 100);
            
            // Si es nueva bodega, abrir el modal de edicin para agregar cobertura
            if (!bodegaId && result.id) {
                setTimeout(() => {
                    alert('Ahora puedes agregar las ciudades de cobertura para esta bodega');
                    editarBodega(result.id);
                }, 600);
            }
            
        } else {
            alert(result.error || result.mensaje || 'Error al guardar bodega');
        }
    } catch (error) {
        console.error('Error al guardar bodega:', error);
        alert('Error de conexin. Verifica que el servidor est funcionando.');
    }
}

// Funcin para actualizar la lista de bodegas
async function actualizarListaBodegas() {
    try {
        // Intentar obtener bodegas del backend
        const response = await fetch('http://localhost:3000/api/bodegas', {
            headers: {
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            }
        });

        if (response.ok) {
            bodegasData = await response.json();
            console.log('Bodegas cargadas desde backend:', bodegasData);
            
            // Recargar las pestaas dinmicamente si el pedidosManager existe
            if (window.pedidosManager && window.pedidosManager.cargarBodegas) {
                await window.pedidosManager.cargarBodegas();
                // Las pestaas ya se regeneran en cargarBodegas(), no necesitamos llamar configurarEventosPestanas() adicional
            }
        } else {
            throw new Error(`Error al obtener bodegas: ${response.status}`);
        }
    } catch (error) {
        console.warn('Error en backend, no hay datos disponibles:', error);
        
        // No crear datos de ejemplo - empezar completamente vaco
        bodegasData = [];
        
        // Guardar estado vaco
        localStorage.setItem('bodegasLocales', JSON.stringify([]));
    }

    renderizarTablaBodegas();
}

// Funcin para renderizar la tabla de bodegas
function renderizarTablaBodegas() {
    const tbody = document.getElementById('bodegasTableBody');
    if (!tbody) return;

    tbody.innerHTML = '';

    if (bodegasData.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align: center; padding: 20px; color: #666;">
                    No hay bodegas registradas
                </td>
            </tr>
        `;
        const cardsCont = document.getElementById('cardsBodegasMobile');
        if (cardsCont) cardsCont.innerHTML = '<div class="cards-modal-empty"><i class="fas fa-warehouse"></i><p>No hay bodegas registradas</p></div>';
        return;
    }

    bodegasData.forEach(bodega => {
        // Determinar estado
        const estado = bodega.activo !== undefined ? 
            (bodega.activo ? 'ACTIVO' : 'INACTIVO') : 
            (bodega.estado === 'activa' || bodega.estado === true ? 'ACTIVO' : 'INACTIVO');
        
        const estadoClass = estado === 'ACTIVO' ? 'activo' : 'inactivo';
        
        // Contar ciudades de cobertura
        const coberturaCount = bodega.ciudades_cobertura ? bodega.ciudades_cobertura.length : 0;
        const coberturaTexto = coberturaCount === 0 ? 
            '<span style="color: #dc3545;">Sin cobertura</span>' : 
            `<span style="color: #28a745;">${coberturaCount} ciudad(es)</span>`;
        
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${bodega.id || 'N/A'}</td>
            <td><strong>${bodega.nombre}</strong></td>
            <td><span class="badge" style="background: #667eea; color: white; padding: 4px 8px; border-radius: 4px;">${bodega.prefijo_guia || 'N/A'}</span></td>
            <td>${coberturaTexto}</td>
            <td>${bodega.email}</td>
            <td><span class="estado-${estadoClass}">${estado}</span></td>
            <td>
                <div class="btn-group">
                    <button class="btn btn-sm btn-warning" data-bodega-id="${bodega.id}" data-action="editar" title="Editar y gestionar cobertura">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn btn-sm btn-danger" data-bodega-id="${bodega.id}" data-action="eliminar" title="Eliminar">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);

        // Agregar event listeners a los botones
        const btnEditar = tr.querySelector('[data-action="editar"]');
        const btnEliminar = tr.querySelector('[data-action="eliminar"]');
        
        if (btnEditar) {
            btnEditar.addEventListener('click', () => editarBodega(bodega.id));
        }
        
        if (btnEliminar) {
            btnEliminar.addEventListener('click', () => eliminarBodega(bodega.id));
        }
    });

    // Renderizar cards para móvil
    const cardsCont = document.getElementById('cardsBodegasMobile');
    if (cardsCont) {
        cardsCont.innerHTML = bodegasData.map(bodega => {
            const estado = bodega.activo !== undefined ? 
                (bodega.activo ? 'ACTIVO' : 'INACTIVO') : 
                (bodega.estado === 'activa' || bodega.estado === true ? 'ACTIVO' : 'INACTIVO');
            const badgeClass = estado === 'ACTIVO' ? 'activo' : 'inactivo';
            const cardColor = estado === 'ACTIVO' ? 'card-green' : 'card-red';
            const coberturaCount = bodega.ciudades_cobertura ? bodega.ciudades_cobertura.length : 0;
            return `
            <div class="card-modal-item ${cardColor}">
                <div class="card-modal-header">
                    <span class="card-modal-title">${bodega.nombre}</span>
                    <span class="card-modal-badge ${badgeClass}">${estado}</span>
                </div>
                <div class="card-modal-body">
                    <div class="card-modal-row"><span class="label">ID:</span><span class="value">${bodega.id || 'N/A'}</span></div>
                    <div class="card-modal-row"><span class="label">Prefijo:</span><span class="value">${bodega.prefijo_guia || 'N/A'}</span></div>
                    <div class="card-modal-row"><span class="label">Cobertura:</span><span class="value">${coberturaCount} ciudad(es)</span></div>
                    <div class="card-modal-row"><span class="label">Correo:</span><span class="value">${bodega.email || '-'}</span></div>
                </div>
                <div class="card-modal-actions">
                    <button class="btn-edit" data-bodega-card="${bodega.id}"><i class="fas fa-edit"></i> Editar</button>
                    <button class="btn-delete" data-bodega-delete-card="${bodega.id}"><i class="fas fa-trash"></i></button>
                </div>
            </div>
        `;
        }).join('');

        cardsCont.querySelectorAll('button[data-bodega-card]').forEach(btn => {
            btn.addEventListener('click', () => editarBodega(btn.getAttribute('data-bodega-card')));
        });
        cardsCont.querySelectorAll('button[data-bodega-delete-card]').forEach(btn => {
            btn.addEventListener('click', () => eliminarBodega(btn.getAttribute('data-bodega-delete-card')));
        });
    }
}

// Funcin para formatear fecha
function formatearFecha(fechaISO) {
    const fecha = new Date(fechaISO);
    return fecha.toLocaleDateString('es-ES', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit'
    });
}

// Funcin para eliminar bodega
async function eliminarBodega(id) {
    if (!confirm('Ests seguro de que quieres eliminar esta bodega?')) {
        return;
    }

    try {
        // Intentar eliminar en el backend
        const response = await fetch(`http://localhost:3000/api/bodegas/${id}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            }
        });

        if (response.ok) {
            pedidosManager.mostrarNotificacion('Bodega eliminada exitosamente', 'success');
            actualizarListaBodegas();
        } else {
            throw new Error('Error al eliminar bodega');
        }
    } catch (error) {
        console.warn('Error en backend, eliminando localmente:', error);
        
        // Fallback: eliminar localmente
        const bodegas = JSON.parse(localStorage.getItem('bodegasLocales') || '[]');
        const index = bodegas.findIndex(b => b.id == id);
        
        if (index !== -1) {
            bodegas.splice(index, 1);
            localStorage.setItem('bodegasLocales', JSON.stringify(bodegas));
            pedidosManager.mostrarNotificacion('Bodega eliminada localmente', 'success');
            actualizarListaBodegas();
        }
    }
}

// Funcin para editar bodega
async function editarBodega(id) {
    try {
        // Obtener datos actualizados de la bodega desde el servidor
        const response = await fetch(`http://localhost:3000/api/bodegas/${id}`, {
            headers: {
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            }
        });
        
        if (!response.ok) {
            throw new Error('No se pudo obtener la informacin de la bodega');
        }
        
        const bodega = await response.json();
        
        editandoBodega = id;
        document.getElementById('tituloModalBodega').innerHTML = '<i class="fas fa-edit"></i> Editar Bodega';
        document.getElementById('bodegaIdModal').value = bodega.id;
        document.getElementById('nombreBodegaModal').value = bodega.nombre;
        document.getElementById('emailBodegaModal').value = bodega.email;
        document.getElementById('passwordBodegaModal').value = ''; // No mostrar contrasea por seguridad
        document.getElementById('prefijoBodegaModal').value = bodega.prefijo_guia || '';
        
        // Mostrar hint de contrasea
        const passwordHint = document.getElementById('passwordHint');
        if (passwordHint) passwordHint.style.display = 'block';
        
        // Hacer el campo de contrasea no requerido (al editar es opcional)
        document.getElementById('passwordBodegaModal').required = false;
        
        // Mostrar seccin de cobertura
        document.getElementById('seccionCobertura').style.display = 'block';
        
        // Renderizar cobertura actual
        renderizarCoberturaActual(bodega.ciudades_cobertura || []);
        
        // Cargar ciudades disponibles (sin asignar)
        await cargarCiudadesSinAsignar();
        
        document.getElementById('bodegaModal').style.display = 'block';
        
    } catch (error) {
        console.error('Error al cargar bodega para editar:', error);
        alert('Error al cargar los datos de la bodega');
    }
}

// Configurar todos los event listeners para cumplir con CSP
function configurarEventListeners() {
    console.log(' Configurando event listeners principales...');
    
    // Botones principales
    const btnMostrarFormulario = document.getElementById('btnMostrarFormulario');
    if (btnMostrarFormulario) {
        console.log(' Configurando botn Nuevo Pedido');
        btnMostrarFormulario.addEventListener('click', () => {
            console.log(' Click en Nuevo Pedido');
            mostrarFormulario();
        });
    } else {
        console.error(' Botn btnMostrarFormulario no encontrado');
    }

    const btnMostrarImportar = document.getElementById('btnMostrarImportar');
    if (btnMostrarImportar) {
        console.log(' Configurando botn Importar');
        btnMostrarImportar.addEventListener('click', () => {
            console.log(' Click en Importar');
            mostrarImportar();
        });
    } else {
        console.error(' Botn btnMostrarImportar no encontrado');
    }

    const btnMostrarImportarActualizaciones = document.getElementById('btnMostrarImportarActualizaciones');
    if (btnMostrarImportarActualizaciones) {
        console.log(' Configurando botn Actualizar Estados');
        btnMostrarImportarActualizaciones.addEventListener('click', () => {
            console.log(' Click en Actualizar Estados');
            mostrarImportarActualizaciones();
        });
    } else {
        console.error(' Botn btnMostrarImportarActualizaciones no encontrado');
    }

    const btnActualizarDatosAdmin = document.getElementById('btnActualizarDatosAdmin');
    if (btnActualizarDatosAdmin) {
        console.log(' Configurando botn Actualizar Datos');
        btnActualizarDatosAdmin.addEventListener('click', async () => {
            console.log(' Click en Actualizar Datos');
            if (window.pedidosManager) {
                await window.pedidosManager.actualizarDatosAdmin();
            }
        });
    } else {
        console.error(' Botn btnActualizarDatosAdmin no encontrado');
    }

    const btnMostrarConfiguracion = document.getElementById('btnMostrarConfiguracion');
    if (btnMostrarConfiguracion) {
        console.log(' Configurando botn Configuracin');
        btnMostrarConfiguracion.addEventListener('click', () => {
            console.log(' Click en Configuracin');
            mostrarConfiguracion();
        });
    } else {
        console.error(' Botn btnMostrarConfiguracion no encontrado');
    }

    const btnMostrarLiquidacion = document.getElementById('btnMostrarLiquidacion');
    if (btnMostrarLiquidacion && !btnMostrarLiquidacion._listenerAdded) {
        btnMostrarLiquidacion._listenerAdded = true;
        console.log(' Configurando botn Liquidacin');
        btnMostrarLiquidacion.addEventListener('click', async (e) => {
            e.stopPropagation();
            console.log(' Click en Liquidacin');
            if (window.pedidosManager) {
                await window.pedidosManager.abrirLiquidacionModal();
            }
        });
    }

    const btnMostrarPagos = document.getElementById('btnMostrarPagos');
    if (btnMostrarPagos) {
        console.log(' Configurando botn Pagos');
        btnMostrarPagos.addEventListener('click', async () => {
            console.log(' Click en Pagos');
            if (window.pedidosManager) {
                await window.pedidosManager.abrirPagosModal();
            }
        });
    }

    const btnMostrarWallet = document.getElementById('btnMostrarWallet');
    if (btnMostrarWallet) {
        console.log(' Configurando botn Wallet');
        btnMostrarWallet.addEventListener('click', async () => {
            console.log(' Click en Wallet');
            if (window.pedidosManager) {
                await window.pedidosManager.abrirWalletModal();
            }
        });
    }

    // ===== BOTN RETIROS =====
    const btnMostrarRetiros = document.getElementById('btnMostrarRetiros');
    if (btnMostrarRetiros) {
        console.log(' Configurando botn Retiros');
        btnMostrarRetiros.addEventListener('click', async () => {
            console.log(' Click en Retiros');
            if (window.pedidosManager) {
                await window.pedidosManager.abrirRetirosModal();
            }
        });
    }

    // ===== BOTN ANULACIONES =====
    const btnMostrarAnulaciones = document.getElementById('btnMostrarAnulaciones');
    if (btnMostrarAnulaciones) {
        console.log(' Configurando botn Anulaciones');
        btnMostrarAnulaciones.addEventListener('click', async () => {
            console.log(' Click en Anulaciones');
            if (window.pedidosManager) {
                await window.pedidosManager.abrirAnulacionesModal();
            }
        });
    }

    // ===== BOTN PRODUCTOS ADMIN =====
    const btnMostrarProductosAdmin = document.getElementById('btnMostrarProductosAdmin');
    if (btnMostrarProductosAdmin) {
        console.log(' Configurando botn Productos Admin');
        btnMostrarProductosAdmin.addEventListener('click', async () => {
            console.log(' Click en Productos Admin');
            if (window.pedidosManager) {
                await window.pedidosManager.abrirProductosAdminModal();
            }
        });
    }
    
    const closeProductosAdmin = document.getElementById('closeProductosAdmin');
    if (closeProductosAdmin) {
        closeProductosAdmin.addEventListener('click', () => {
            document.getElementById('modalProductosAdmin').style.display = 'none';
        });
    }
    
    const btnCerrarProductosAdmin = document.getElementById('btnCerrarProductosAdmin');
    if (btnCerrarProductosAdmin) {
        btnCerrarProductosAdmin.addEventListener('click', () => {
            document.getElementById('modalProductosAdmin').style.display = 'none';
        });
    }
    
    const buscarProductoAdmin = document.getElementById('buscarProductoAdmin');
    if (buscarProductoAdmin) {
        buscarProductoAdmin.addEventListener('input', () => {
            window.pedidosManager?.filtrarProductosAdmin();
        });
    }
    
    const filtroTiendaProductos = document.getElementById('filtroTiendaProductos');
    if (filtroTiendaProductos) {
        filtroTiendaProductos.addEventListener('change', () => {
            window.pedidosManager?.filtrarProductosAdmin();
        });
    }

    const closeAnulaciones = document.getElementById('closeAnulaciones');
    if (closeAnulaciones) {
        closeAnulaciones.addEventListener('click', () => {
            document.getElementById('modalAnulaciones').style.display = 'none';
        });
    }

    const btnCerrarAnulaciones = document.getElementById('btnCerrarAnulaciones');
    if (btnCerrarAnulaciones) {
        btnCerrarAnulaciones.addEventListener('click', () => {
            document.getElementById('modalAnulaciones').style.display = 'none';
        });
    }

    // ===== TABS ANULACIONES =====
    const tabAnulacionesPendientes = document.getElementById('tabAnulacionesPendientes');
    if (tabAnulacionesPendientes) {
        tabAnulacionesPendientes.addEventListener('click', () => {
            window.pedidosManager?.cambiarTabAnulaciones('pendientes');
        });
    }

    const tabAnulacionesHistorial = document.getElementById('tabAnulacionesHistorial');
    if (tabAnulacionesHistorial) {
        tabAnulacionesHistorial.addEventListener('click', () => {
            window.pedidosManager?.cambiarTabAnulaciones('historial');
        });
    }

    const tablaAnulacionesPendientes = document.getElementById('tablaAnulacionesPendientes');
    if (tablaAnulacionesPendientes) {
        tablaAnulacionesPendientes.addEventListener('click', (e) => {
            const btnAprobar = e.target.closest('.btn-anulacion-approve');
            const btnRechazar = e.target.closest('.btn-anulacion-reject');

            if (btnAprobar) {
                const anulacionId = btnAprobar.dataset.anulacionId;
                if (anulacionId) {
                    window.pedidosManager?.aprobarAnulacion(anulacionId);
                }
            }

            if (btnRechazar) {
                const anulacionId = btnRechazar.dataset.anulacionId;
                if (anulacionId) {
                    window.pedidosManager?.abrirRechazoAnulacion(anulacionId);
                }
            }
        });
    }

    const closeRechazoAnulacion = document.getElementById('closeRechazoAnulacion');
    if (closeRechazoAnulacion) {
        closeRechazoAnulacion.addEventListener('click', () => {
            window.pedidosManager?.cerrarModalRechazoAnulacion();
        });
    }

    const btnCancelarRechazoAnulacion = document.getElementById('btnCancelarRechazoAnulacion');
    if (btnCancelarRechazoAnulacion) {
        btnCancelarRechazoAnulacion.addEventListener('click', () => {
            window.pedidosManager?.cerrarModalRechazoAnulacion();
        });
    }

    const btnConfirmarRechazoAnulacion = document.getElementById('btnConfirmarRechazoAnulacion');
    if (btnConfirmarRechazoAnulacion) {
        btnConfirmarRechazoAnulacion.addEventListener('click', () => {
            window.pedidosManager?.confirmarRechazoAnulacion();
        });
    }

    const closeCerrarSesionAdmin = document.getElementById('closeCerrarSesionAdmin');
    if (closeCerrarSesionAdmin) {
        closeCerrarSesionAdmin.addEventListener('click', () => cerrarModalCerrarSesionAdmin());
    }

    const btnCancelarCerrarSesionAdmin = document.getElementById('btnCancelarCerrarSesionAdmin');
    if (btnCancelarCerrarSesionAdmin) {
        btnCancelarCerrarSesionAdmin.addEventListener('click', () => cerrarModalCerrarSesionAdmin());
    }

    const btnConfirmarCerrarSesionAdmin = document.getElementById('btnConfirmarCerrarSesionAdmin');
    if (btnConfirmarCerrarSesionAdmin) {
        btnConfirmarCerrarSesionAdmin.addEventListener('click', () => confirmarCerrarSesionAdmin());
    }
    
    const editProductoDropshipping = document.getElementById('editProductoDropshipping');
    if (editProductoDropshipping) {
        editProductoDropshipping.addEventListener('change', (e) => {
            document.getElementById('editPrecioDropContainer').style.display = e.target.checked ? 'block' : 'none';
        });
    }
    
    const closeRetirosModal = document.getElementById('closeRetirosModal');
    if (closeRetirosModal) {
        closeRetirosModal.addEventListener('click', () => {
            document.getElementById('retirosAdminModal').style.display = 'none';
        });
    }
    
    const btnCerrarRetiros = document.getElementById('btnCerrarRetiros');
    if (btnCerrarRetiros) {
        btnCerrarRetiros.addEventListener('click', () => {
            document.getElementById('retirosAdminModal').style.display = 'none';
        });
    }
    
    const btnRefrescarRetiros = document.getElementById('btnRefrescarRetiros');
    if (btnRefrescarRetiros) {
        btnRefrescarRetiros.addEventListener('click', async () => {
            await window.pedidosManager?.cargarRetirosAdmin();
        });
    }
    
    const filtroEstadoRetiro = document.getElementById('filtroEstadoRetiro');
    if (filtroEstadoRetiro) {
        filtroEstadoRetiro.addEventListener('change', () => {
            window.pedidosManager?.filtrarRetiros(filtroEstadoRetiro.value);
        });
    }

    const closeLiquidacionModal = document.getElementById('closeLiquidacionModal');
    if (closeLiquidacionModal) {
        closeLiquidacionModal.addEventListener('click', () => {
            window.pedidosManager?.cerrarLiquidacionModal();
        });
    }

    const btnCerrarLiquidacion = document.getElementById('btnCerrarLiquidacion');
    if (btnCerrarLiquidacion) {
        btnCerrarLiquidacion.addEventListener('click', () => {
            window.pedidosManager?.cerrarLiquidacionModal();
        });
    }

    const btnProcesarLiquidacion = document.getElementById('btnProcesarLiquidacion');
    if (btnProcesarLiquidacion) {
        btnProcesarLiquidacion.addEventListener('click', async () => {
            await window.pedidosManager?.procesarLiquidacion();
        });
    }

    const btnSubirSoporte = document.getElementById('btnSubirSoporte');
    const liqSoporteArchivo = document.getElementById('liqSoporteArchivo');
    if (btnSubirSoporte && liqSoporteArchivo && !btnSubirSoporte._listenerAdded) {
        btnSubirSoporte._listenerAdded = true;
        liqSoporteArchivo._listenerAdded = true;
        
        btnSubirSoporte.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            console.log(' Click en Subir soporte');
            liqSoporteArchivo.value = ''; // Limpiar antes de abrir
            liqSoporteArchivo.click();
        });
        
        liqSoporteArchivo.addEventListener('change', async (e) => {
            console.log(' Archivo seleccionado:', e.target.files?.[0]?.name);
            e.stopPropagation();
            const file = e.target.files?.[0];
            if (!file) {
                console.log(' No se seleccion archivo');
                return;
            }
            await window.pedidosManager?.cargarSoporteLiquidacion(file);
        });
    }

    const closePagosModal = document.getElementById('closePagosModal');
    if (closePagosModal) {
        closePagosModal.addEventListener('click', () => {
            window.pedidosManager?.cerrarPagosModal();
        });
    }

    const btnCerrarPagos = document.getElementById('btnCerrarPagos');
    if (btnCerrarPagos) {
        btnCerrarPagos.addEventListener('click', () => {
            window.pedidosManager?.cerrarPagosModal();
        });
    }

    const closeSoporteModal = document.getElementById('closeSoporteModal');
    if (closeSoporteModal) {
        closeSoporteModal.addEventListener('click', () => {
            const modal = document.getElementById('soporteModal');
            if (modal) modal.style.display = 'none';
        });
    }

    const btnCerrarSoporte = document.getElementById('btnCerrarSoporte');
    if (btnCerrarSoporte) {
        btnCerrarSoporte.addEventListener('click', () => {
            const modal = document.getElementById('soporteModal');
            if (modal) modal.style.display = 'none';
        });
    }

    const pagosFiltroBodega = document.getElementById('pagosFiltroBodega');
    if (pagosFiltroBodega) {
        pagosFiltroBodega.addEventListener('input', () => {
            window.pedidosManager?.aplicarFiltroPagos();
        });
    }

    const closeWalletModal = document.getElementById('closeWalletModal');
    if (closeWalletModal) {
        closeWalletModal.addEventListener('click', () => {
            window.pedidosManager?.cerrarWalletModal();
        });
    }

    const btnCerrarWallet = document.getElementById('btnCerrarWallet');
    if (btnCerrarWallet) {
        btnCerrarWallet.addEventListener('click', () => {
            window.pedidosManager?.cerrarWalletModal();
        });
    }

    const btnAdminWalletIngreso = document.getElementById('btnAdminWalletIngreso');
    if (btnAdminWalletIngreso) {
        btnAdminWalletIngreso.addEventListener('click', async () => {
            await window.pedidosManager?.ajustarWalletAdmin('ingreso');
        });
    }

    const btnAdminWalletSalida = document.getElementById('btnAdminWalletSalida');
    if (btnAdminWalletSalida) {
        btnAdminWalletSalida.addEventListener('click', async () => {
            await window.pedidosManager?.ajustarWalletAdmin('salida');
        });
    }

    // Event listeners para modal de ajustar wallet tienda
    const closeAjustarWalletModal = document.getElementById('closeAjustarWalletModal');
    if (closeAjustarWalletModal) {
        closeAjustarWalletModal.onclick = () => {
            window.pedidosManager?.cerrarModalAjustarWallet();
        };
    }
    
    const btnCancelarAjustarWallet = document.getElementById('btnCancelarAjustarWallet');
    if (btnCancelarAjustarWallet) {
        btnCancelarAjustarWallet.onclick = () => {
            window.pedidosManager?.cerrarModalAjustarWallet();
        };
    }
    
    const btnConfirmarAjustarWallet = document.getElementById('btnConfirmarAjustarWallet');
    if (btnConfirmarAjustarWallet) {
        btnConfirmarAjustarWallet.onclick = async () => {
            await window.pedidosManager?.confirmarAjustarWallet();
        };
    }

    // Event listeners para modal de rechazo de retiro
    const closeRechazoRetiroModal = document.getElementById('closeRechazoRetiroModal');
    if (closeRechazoRetiroModal) {
        closeRechazoRetiroModal.onclick = () => {
            window.pedidosManager?.cerrarModalRechazoRetiro();
        };
    }

    const btnCancelarRechazoRetiro = document.getElementById('btnCancelarRechazoRetiro');
    if (btnCancelarRechazoRetiro) {
        btnCancelarRechazoRetiro.onclick = () => {
            window.pedidosManager?.cerrarModalRechazoRetiro();
        };
    }

    const btnConfirmarRechazoRetiro = document.getElementById('btnConfirmarRechazoRetiro');
    if (btnConfirmarRechazoRetiro) {
        btnConfirmarRechazoRetiro.onclick = async () => {
            await window.pedidosManager?.confirmarRechazoRetiro();
        };
    }
    
    // Cerrar modal al hacer clic fuera
    const ajustarWalletModal = document.getElementById('ajustarWalletModal');
    if (ajustarWalletModal) {
        ajustarWalletModal.onclick = (e) => {
            if (e.target === ajustarWalletModal) {
                window.pedidosManager?.cerrarModalAjustarWallet();
            }
        };
    }

    const rechazoRetiroModal = document.getElementById('rechazoRetiroModal');
    if (rechazoRetiroModal) {
        rechazoRetiroModal.onclick = (e) => {
            if (e.target === rechazoRetiroModal) {
                window.pedidosManager?.cerrarModalRechazoRetiro();
            }
        };
    }

    const btnToggleExportDropdown = document.getElementById('btnToggleExportDropdown');
    if (btnToggleExportDropdown) {
        btnToggleExportDropdown.addEventListener('click', toggleExportDropdown);
    }

    const btnExportarDatos = document.getElementById('btnExportarDatos');
    if (btnExportarDatos) {
        btnExportarDatos.addEventListener('click', exportarDatos);
    }

    const btnMostrarModalExportarExcel = document.getElementById('btnMostrarModalExportarExcel');
    if (btnMostrarModalExportarExcel) {
        btnMostrarModalExportarExcel.addEventListener('click', mostrarModalExportarExcel);
    }

    const btnExportarTodasBodegas = document.getElementById('btnExportarTodasBodegas');
    if (btnExportarTodasBodegas) {
        btnExportarTodasBodegas.addEventListener('click', exportarTodasBodegas);
    }

    // Estados filter header
    const estadosFilterHeader = document.getElementById('estadosFilterHeader');
    if (estadosFilterHeader) {
        estadosFilterHeader.addEventListener('click', toggleEstadosDropdown);
    }

    // Botones de cerrar modal
    const closePedidoModal = document.getElementById('closePedidoModal');
    if (closePedidoModal) {
        closePedidoModal.addEventListener('click', cerrarModal);
    }

    const btnCerrarPedidoModal = document.getElementById('btnCerrarPedidoModal');
    if (btnCerrarPedidoModal) {
        btnCerrarPedidoModal.addEventListener('click', cerrarModal);
    }

    // Event listener para botones de accin en el modal de detalles
    const detalleModal = document.getElementById('detalleModal');
    if (detalleModal) {
        detalleModal.addEventListener('click', (e) => {
            const button = e.target.closest('button[data-action]');
            if (button) {
                e.preventDefault();
                e.stopPropagation();
                
                const action = button.getAttribute('data-action');
                const pedidoId = button.getAttribute('data-id');
                
                console.log(' Detalle modal button clicked:', action, pedidoId);
                
                // Validar que window.pedidosManager existe
                if (!window.pedidosManager) {
                    console.error(' pedidosManager no est disponible');
                    return;
                }
                
                if (action === 'entregar' && pedidoId) {
                    window.pedidosManager.marcarComoEntregado(pedidoId);
                } else if (action === 'editar' && pedidoId) {
                    window.pedidosManager.cerrarDetalleModal();
                    // Agregar un pequeo delay para evitar conflictos
                    setTimeout(() => {
                        window.pedidosManager.mostrarFormulario(pedidoId);
                    }, 100);
                } else if (action === 'cerrar') {
                    window.pedidosManager.cerrarDetalleModal();
                }
            }
        });
    }

    const closeDetalleModal = document.getElementById('closeDetalleModal');
    if (closeDetalleModal) {
        closeDetalleModal.addEventListener('click', cerrarDetalleModal);
    }

    const closeImportarModal = document.getElementById('closeImportarModal');
    if (closeImportarModal) {
        closeImportarModal.addEventListener('click', cerrarImportarModal);
    }

    const uploadBox = document.getElementById('uploadBox');
    if (uploadBox) {
        uploadBox.addEventListener('click', () => {
            console.log(' UploadBox clickeado');
            const fileInput = document.getElementById('fileInput');
            if (fileInput) {
                fileInput.click();
            } else {
                console.error(' FileInput no encontrado');
            }
        });
    }

    const btnCerrarImportarModal = document.getElementById('btnCerrarImportarModal');
    if (btnCerrarImportarModal) {
        btnCerrarImportarModal.addEventListener('click', cerrarImportarModal);
    }

    const btnImportar = document.getElementById('btnImportar');
    if (btnImportar) {
        btnImportar.addEventListener('click', procesarImportacion);
    }

    const closeActualizacionesModal = document.getElementById('closeActualizacionesModal');
    if (closeActualizacionesModal) {
        closeActualizacionesModal.addEventListener('click', cerrarActualizacionesModal);
    }

    const btnCerrarActualizacionesModal = document.getElementById('btnCerrarActualizacionesModal');
    if (btnCerrarActualizacionesModal) {
        btnCerrarActualizacionesModal.addEventListener('click', cerrarActualizacionesModal);
    }

    const btnActualizar = document.getElementById('btnActualizar');
    if (btnActualizar) {
        btnActualizar.addEventListener('click', procesarActualizaciones);
    }

    const closeModalExportarExcel = document.getElementById('closeModalExportarExcel');
    if (closeModalExportarExcel) {
        closeModalExportarExcel.addEventListener('click', cerrarModalExportarExcel);
    }

    const btnCerrarModalExportarExcel = document.getElementById('btnCerrarModalExportarExcel');
    if (btnCerrarModalExportarExcel) {
        btnCerrarModalExportarExcel.addEventListener('click', cerrarModalExportarExcel);
    }

    // Event listener para el input de busqueda
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.addEventListener('keyup', function(e) {
            console.log(' Bsqueda ejecutada:', e.target.value);
            filtrarPedidos();
        });
        // Tambin escuchar cambios para cuando se borre con botn
        searchInput.addEventListener('input', function(e) {
            console.log(' Input cambi:', e.target.value);
            filtrarPedidos();
        });
    }

    const filterTienda = document.getElementById('filterTienda');
    if (filterTienda) {
        filterTienda.addEventListener('keyup', function(e) {
            filtrarPedidos();
        });
        filterTienda.addEventListener('input', function(e) {
            filtrarPedidos();
        });
    }

    // Event listeners para clculo automtico de total
    const recaudoInput = document.getElementById('recaudo');
    if (recaudoInput) {
        recaudoInput.addEventListener('input', function(e) {
            console.log(' Recaudo cambi:', e.target.value);
            calcularTotal();
        });
    }

    const valorDomicilioInput = document.getElementById('valorDomicilio');
    if (valorDomicilioInput) {
        valorDomicilioInput.addEventListener('input', function(e) {
            console.log(' Valor domicilio cambi:', e.target.value);
            calcularTotal();
        });
    }

    // Event listeners para archivos de importacin
    // El fileInput se configura dinmicamente cuando se abre el modal
    // const fileInput = document.getElementById('fileInput');
    // if (fileInput) {
    //     fileInput.addEventListener('change', manejarArchivoSeleccionado);
    // }

    const archivoActualizaciones = document.getElementById('archivoActualizaciones');
    if (archivoActualizaciones) {
        archivoActualizaciones.addEventListener('change', validarArchivoActualizaciones);
    }

    // Event listeners para filtros de estado  
    const estadosCheckboxes = document.querySelectorAll('.estados-filter-dropdown input[type="checkbox"]');
    estadosCheckboxes.forEach(checkbox => {
        checkbox.addEventListener('change', actualizarFiltroEstados);
    });

    // Event listeners para filtros de exportacin
    const exportCheckboxes = document.querySelectorAll('#estadosCheckboxes input[type="checkbox"]');
    exportCheckboxes.forEach(checkbox => {
        checkbox.addEventListener('change', actualizarContadorExportacion);
    });
    
    // Event listener para fecha de exportacin de entrega
    const fechaExportacionEntrega = document.getElementById('fechaExportacionEntrega');
    if (fechaExportacionEntrega) {
        fechaExportacionEntrega.addEventListener('change', actualizarContadorExportacion);
    }

    const filterTiendaExport = document.getElementById('filterTiendaExport');
    if (filterTiendaExport) {
        filterTiendaExport.addEventListener('input', actualizarContadorExportacion);
    }

    
    // Event listeners para paginacin
    const btnPaginaAnterior = document.getElementById('btnPaginaAnterior');
    if (btnPaginaAnterior) {
        btnPaginaAnterior.addEventListener('click', () => {
            if (window.pedidosManager) {
                window.pedidosManager.paginaAnterior();
            }
        });
    }

    const btnPaginaSiguiente = document.getElementById('btnPaginaSiguiente');
    if (btnPaginaSiguiente) {
        btnPaginaSiguiente.addEventListener('click', () => {
            if (window.pedidosManager) {
                window.pedidosManager.paginaSiguiente();
            }
        });
    }

    const irAPaginaInput = document.getElementById('irAPaginaInput');
    if (irAPaginaInput) {
        irAPaginaInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                const pagina = parseInt(this.value);
                if (window.pedidosManager && !isNaN(pagina) && pagina > 0) {
                    window.pedidosManager.irAPagina(pagina);
                }
            }
        });
    }

    const btnIrAPagina = document.getElementById('btnIrAPagina');
    if (btnIrAPagina) {
        btnIrAPagina.addEventListener('click', () => {
            const input = document.getElementById('irAPaginaInput');
            if (input && window.pedidosManager) {
                const pagina = parseInt(input.value);
                if (!isNaN(pagina) && pagina > 0) {
                    window.pedidosManager.irAPagina(pagina);
                }
            }
        });
    }

    // Event listener para cambiar registros por pgina
    const selectRegistros = document.getElementById('selectRegistrosPorPagina');
    if (selectRegistros) {
        // Cargar valor guardado
        const savedValue = localStorage.getItem('adminPedidosPorPagina') || '20';
        selectRegistros.value = savedValue;
        
        selectRegistros.addEventListener('change', function() {
            if (window.pedidosManager) {
                window.pedidosManager.cambiarRegistrosPorPagina(this.value);
            }
        });
    }

    // Event listener para filtro de fecha
    const filterFecha = document.getElementById('filterFecha');
    if (filterFecha) {
        filterFecha.addEventListener('change', filtrarPedidos);
    }

    // Event listener para filtro de color (ya existe en configurarEventos de la clase)
    const filtroColor = document.getElementById('filtroColor');
    if (filtroColor) {
        // No agregamos listener porque ya existe en la clase PedidosManager
    }

    // Event listener para select all
    const selectAll = document.getElementById('selectAll');
    if (selectAll) {
        selectAll.addEventListener('change', function() {
            if (window.pedidosManager) {
                window.pedidosManager.toggleSelectAll();
            }
        });
    }

    // Event listeners para formulario de pedido
    const estadoSelect = document.getElementById('estado');
    if (estadoSelect) {
        estadoSelect.addEventListener('change', actualizarFechaReparto);
    }

    const ciudadSelect = document.getElementById('ciudad');
    if (ciudadSelect) {
        // Mantener el event listener de la clase pero agregar el adicional
        ciudadSelect.addEventListener('change', actualizarValorDomicilio);
    }
    
    // Event listeners para modales de configuracin
    // Estas funciones se configurarn cuando se abran los modales
    setTimeout(() => {
        // Botones de pestaas de configuracin
        const tabButtons = document.querySelectorAll('[onclick*="cambiarTabConfig"]');
        tabButtons.forEach(btn => {
            const tabName = btn.getAttribute('onclick').match(/'([^']+)'/);
            if (tabName) {
                btn.removeAttribute('onclick');
                btn.addEventListener('click', () => cambiarTabConfig(tabName[1]));
            }
        });

        // Botones para ciudades y bodegas (actualizados con nuevos IDs)
        const btnMostrarFormularioCiudad = document.getElementById('btnMostrarFormularioCiudad');
        if (btnMostrarFormularioCiudad) {
            btnMostrarFormularioCiudad.addEventListener('click', () => {
                if (window.pedidosManager) {
                    window.pedidosManager.mostrarFormularioCiudad();
                }
            });
        }

        const btnMostrarImportarCiudades = document.getElementById('btnMostrarImportarCiudades');
        if (btnMostrarImportarCiudades) {
            btnMostrarImportarCiudades.addEventListener('click', mostrarImportarCiudades);
        }

        // Botones del modal de ciudad
        const cerrarCiudadModalX = document.getElementById('cerrarCiudadModalX');
        if (cerrarCiudadModalX) {
            cerrarCiudadModalX.addEventListener('click', () => {
                if (window.pedidosManager) {
                    window.pedidosManager.cerrarCiudadModal();
                }
            });
        }

        const btnCancelarCiudadModal = document.getElementById('btnCancelarCiudadModal');
        if (btnCancelarCiudadModal) {
            btnCancelarCiudadModal.addEventListener('click', () => {
                if (window.pedidosManager) {
                    window.pedidosManager.cerrarCiudadModal();
                }
            });
        }

        const btnGuardarCiudadModal = document.getElementById('btnGuardarCiudadModal');
        if (btnGuardarCiudadModal) {
            btnGuardarCiudadModal.addEventListener('click', () => {
                if (window.pedidosManager) {
                    window.pedidosManager.guardarCiudad();
                }
            });
        }

        // rea de subir archivo de ciudades
        const uploadBoxCiudades = document.getElementById('uploadBoxCiudades');
        if (uploadBoxCiudades) {
            uploadBoxCiudades.addEventListener('click', () => {
                document.getElementById('fileInputCiudades').click();
            });
        }

        const fileInputCiudades = document.getElementById('fileInputCiudades');
        if (fileInputCiudades) {
            fileInputCiudades.addEventListener('change', manejarArchivoCiudades);
        }

        const btnCancelarImportarCiudades = document.getElementById('btnCancelarImportarCiudades');
        if (btnCancelarImportarCiudades) {
            btnCancelarImportarCiudades.addEventListener('click', cancelarImportarCiudades);
        }

        // Event listeners para los nuevos IDs
        // Tabs de configuracin
        const tabCiudadesBtn = document.getElementById('tabCiudadesBtn');
        if (tabCiudadesBtn) {
            tabCiudadesBtn.addEventListener('click', () => cambiarTabConfig('ciudades'));
        }

        const tabBodegasBtn = document.getElementById('tabBodegasBtn');
        if (tabBodegasBtn) {
            tabBodegasBtn.addEventListener('click', () => cambiarTabConfig('bodegas'));
        }

        const tabGeneralBtn = document.getElementById('tabGeneralBtn');
        if (tabGeneralBtn) {
            tabGeneralBtn.addEventListener('click', () => cambiarTabConfig('general'));
        }

        // Botones de cerrar configuracin
        const cerrarConfiguracionModalX = document.getElementById('cerrarConfiguracionModalX');
        if (cerrarConfiguracionModalX) {
            cerrarConfiguracionModalX.addEventListener('click', cerrarConfiguracionModal);
        }

        const btnCerrarConfiguracionModal = document.getElementById('btnCerrarConfiguracionModal');
        if (btnCerrarConfiguracionModal) {
            btnCerrarConfiguracionModal.addEventListener('click', cerrarConfiguracionModal);
        }

        // Botones de exportacin
        const btnEjecutarExportacionExcel = document.getElementById('btnEjecutarExportacionExcel');
        if (btnEjecutarExportacionExcel) {
            btnEjecutarExportacionExcel.addEventListener('click', ejecutarExportacionExcel);
        }

        const btnExportarCiudades = document.getElementById('btnExportarCiudades');
        if (btnExportarCiudades) {
            btnExportarCiudades.addEventListener('click', exportarCiudades);
        }

        // Los event listeners de bodegas se configuran en configurarEventListenersBodegas()
        
        // Modal de fecha entrega
        const cerrarModalFechaEntregaX = document.getElementById('cerrarModalFechaEntregaX');
        if (cerrarModalFechaEntregaX) {
            cerrarModalFechaEntregaX.addEventListener('click', cerrarModalFechaEntrega);
        }

        const btnCancelarModalFechaEntrega = document.getElementById('btnCancelarModalFechaEntrega');
        if (btnCancelarModalFechaEntrega) {
            btnCancelarModalFechaEntrega.addEventListener('click', cerrarModalFechaEntrega);
        }

        const btnConfirmarEntrega = document.getElementById('btnConfirmarEntrega');
        if (btnConfirmarEntrega) {
            btnConfirmarEntrega.addEventListener('click', confirmarEntrega);
        }

        const btnAgregarBodega = document.querySelector('[onclick="mostrarFormularioBodega()"]');
        if (btnAgregarBodega) {
            btnAgregarBodega.removeAttribute('onclick');
            btnAgregarBodega.addEventListener('click', mostrarFormularioBodega);
        }
    }, 1000);
}

// Ejecutar configuracin de event listeners cuando el DOM est listo
document.addEventListener('DOMContentLoaded', () => {
    configurarEventListeners();
    // Configurar event listeners de bodegas tambin
    setTimeout(() => {
        configurarEventListenersBodegas();
    }, 500);
    
    // ===== FILTRO POR CLIC EN TARJETAS DE ESTADSTICAS =====
    configurarFiltroTarjetasEstadisticas();
});

// Tambin ejecutar despus de que se cargue la interfaz
window.addEventListener('load', () => {
    configurarEventListeners();
    setTimeout(() => {
        configurarEventListenersBodegas();
    }, 500);
    
    // Configurar filtro de tarjetas tambin en load
    configurarFiltroTarjetasEstadisticas();
});

// Variable para estado del filtro actual
let filtroEstadoActivo = '';

// Funcin para configurar el filtro por clic en tarjetas de estadsticas
function configurarFiltroTarjetasEstadisticas() {
    const statsGrid = document.getElementById('statsGrid');
    if (!statsGrid) return;
    
    // Evitar agregar listeners duplicados
    if (statsGrid.dataset.listenerAgregado) return;
    statsGrid.dataset.listenerAgregado = 'true';
    
    statsGrid.addEventListener('click', (e) => {
        const statCard = e.target.closest('.stat-card');
        if (!statCard) return;
        
        const estado = statCard.dataset.estado;
        
        // Quitar clase active de todas las tarjetas
        statsGrid.querySelectorAll('.stat-card').forEach(card => {
            card.classList.remove('active');
        });
        
        // Si se hace clic en la misma tarjeta, quitar filtro
        if (filtroEstadoActivo === estado) {
            filtroEstadoActivo = '';
            aplicarFiltroEstadoAdmin('');
            console.log(' Filtro removido - mostrando todos');
        } else {
            // Aplicar nuevo filtro
            filtroEstadoActivo = estado;
            statCard.classList.add('active');
            aplicarFiltroEstadoAdmin(estado);
            console.log(` Filtrando por estado: ${estado || 'TODOS'}`);
        }
    });
    
    console.log(' Filtro de tarjetas de estadsticas configurado');
}

// Funcin para aplicar filtro de estado en la tabla del admin
function aplicarFiltroEstadoAdmin(estado) {
    if (!window.pedidosManager) {
        console.warn('pedidosManager no disponible');
        return;
    }
    
    const bodegaActual = window.pedidosManager.bodegaActual;
    if (!bodegaActual) {
        console.warn('No hay bodega seleccionada');
        return;
    }
    
    // Obtener pedidos de la bodega actual
    let pedidos = window.pedidosManager.pedidosPorBodega[bodegaActual] || [];
    
    // Filtrar por estado si hay uno seleccionado
    if (estado && estado !== '') {
        pedidos = pedidos.filter(p => {
            const estadoPedido = p.estado?.toLowerCase() || '';
            // Manejar estados especiales
            if (estado === 'reparto') {
                return estadoPedido === 'reparto' || estadoPedido === 'en_ruta';
            }
            return estadoPedido === estado;
        });
    }
    
    // Guardar los pedidos filtrados temporalmente
    const pedidosOriginales = window.pedidosManager.pedidosPorBodega[bodegaActual];
    
    // Renderizar la tabla con los pedidos filtrados
    window.pedidosManager.renderizarTablaPedidosFiltrados(pedidos, estado);
}

// Extender PedidosManager para soportar renderizado filtrado
if (typeof PedidosManager !== 'undefined') {
    PedidosManager.prototype.renderizarTablaPedidosFiltrados = function(pedidos, filtroEstado) {
        const tbody = document.getElementById('pedidosTableBody');
        if (!tbody) return;
        
        // Mostrar mensaje si no hay pedidos
        if (!pedidos || pedidos.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="14" style="text-align: center; padding: 40px; color: #95a5a6;">
                        <i class="fas fa-filter" style="font-size: 2rem; margin-bottom: 10px; display: block;"></i>
                        ${filtroEstado ? `No hay pedidos con estado "${filtroEstado}"` : 'No hay pedidos para mostrar'}
                    </td>
                </tr>
            `;
            return;
        }
        
        // Usar la funcin normal de renderizado pero con los pedidos filtrados
        const bodegaOriginal = this.bodegaActual;
        const pedidosOriginales = this.pedidosPorBodega[bodegaOriginal];
        
        // Temporalmente reemplazar los pedidos
        this.pedidosPorBodega[bodegaOriginal] = pedidos;
        this.renderizarTabla();
        
        // Restaurar pedidos originales (mantener en memoria)
        this.pedidosPorBodega[bodegaOriginal] = pedidosOriginales;
        
        // Actualizar contador de resultados
        const infoFiltro = filtroEstado 
            ? `Mostrando ${pedidos.length} pedido(s) con estado "${filtroEstado}"`
            : `Mostrando ${pedidos.length} pedido(s)`;
        console.log(infoFiltro);
    };
}

// Funcin para exportar ciudades
function exportarCiudades() {
    console.log(' Exportando ciudades...');
    
    try {
        // Obtener las ciudades de la API
        fetch('http://localhost:3000/api/ciudades', {
            headers: {
                'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
            }
        })
        .then(response => response.json())
        .then(ciudades => {
            // Crear CSV
            const csv = 'ID,Nombre,Valor Domicilio\n' + 
                       ciudades.map(c => `${c.id},"${c.nombre}",${c.valor_domicilio}`).join('\n');
            
            // Descargar archivo
            const blob = new Blob([csv], { type: 'text/csv' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'ciudades_' + new Date().toISOString().split('T')[0] + '.csv';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
            
            if (window.pedidosManager && window.pedidosManager.mostrarNotificacion) {
                window.pedidosManager.mostrarNotificacion('Ciudades exportadas exitosamente', 'success');
            }
        })
        .catch(error => {
            console.error('Error al exportar ciudades:', error);
            alert('Error al exportar ciudades');
        });
    } catch (error) {
        console.error('Error al exportar ciudades:', error);
        alert('Error al exportar ciudades');
    }
}

// ===================================================
//  GESTIN DE TIENDAS
// ===================================================

// Variable global para gestin de tiendas
let tiendaEditando = null;

// Event listeners para tiendas
document.addEventListener('DOMContentLoaded', function() {
    // Botn para crear nueva tienda
    const btnCrearTienda = document.getElementById('btnCrearTienda');
    if (btnCrearTienda) {
        btnCrearTienda.addEventListener('click', () => mostrarModalTienda(null));
    }

    // Eventos del modal de tienda
    const modalTienda = document.getElementById('modalTienda');
    const cerrarModalTiendaX = document.getElementById('cerrarModalTiendaX');
    const btnCancelarTienda = document.getElementById('btnCancelarTienda');
    const formTienda = document.getElementById('formTienda');

    if (cerrarModalTiendaX) {
        cerrarModalTiendaX.addEventListener('click', cerrarModalTienda);
    }

    if (btnCancelarTienda) {
        btnCancelarTienda.addEventListener('click', cerrarModalTienda);
    }

    if (modalTienda) {
        modalTienda.addEventListener('click', function(event) {
            if (event.target === modalTienda) {
                cerrarModalTienda();
            }
        });
    }

    if (formTienda) {
        formTienda.addEventListener('submit', manejarSubmitTienda);
    }

    // Event listener para tab de tiendas
    const tabTiendasBtn = document.getElementById('tabTiendasBtn');
    if (tabTiendasBtn) {
        tabTiendasBtn.addEventListener('click', function() {
            console.log(' Pestaa tiendas clickeada, cargando datos...');
            // Cargar tiendas cada vez que se hace clic en la pestaa
            cargarTiendas();
        });
    }
});

// Mostrar modal para crear/editar tienda
function mostrarModalTienda(tienda = null) {
    console.log(' MODO MODAL:', tienda ? 'EDICIN' : 'CREACIN', '| Datos:', tienda);
    
    const modal = document.getElementById('modalTienda');
    const titulo = document.getElementById('tituloModalTienda');
    const textoBoton = document.getElementById('textoBotonTienda');
    const form = document.getElementById('formTienda');

    tiendaEditando = tienda;

    //  Obtener todos los campos del formulario
    const campos = {
        cedula_nit: document.getElementById('cedula_nit'),
        nombre_comercial: document.getElementById('nombre_comercial'),
        nombre_representante: document.getElementById('nombre_representante'),
        correo_tienda: document.getElementById('correo_tienda'),
        telefono_tienda: document.getElementById('telefono_tienda'),
        comision_porcentaje: document.getElementById('comision_porcentaje'),
        comision_fija: document.getElementById('comision_fija'),
        descuento_porcentaje: document.getElementById('descuento_porcentaje'),
        descuento_fijo: document.getElementById('descuento_fijo')
    };

    if (tienda) {
        // Modo edicin
        titulo.innerHTML = '<i class="fas fa-edit"></i> Editar Tienda';
        textoBoton.textContent = 'Actualizar Tienda';
        
        // Llenar campos con datos de la tienda
        campos.cedula_nit.value = tienda.cedula_nit || '';
        campos.nombre_comercial.value = tienda.nombre_comercial || '';
        campos.nombre_representante.value = tienda.nombre_representante || '';
        campos.correo_tienda.value = tienda.correo || '';
        campos.telefono_tienda.value = tienda.telefono || '';
        campos.comision_porcentaje.value = tienda.comision_porcentaje || '';
        campos.comision_fija.value = tienda.comision_fija || '';
        campos.descuento_porcentaje.value = tienda.descuento_porcentaje || '';
        campos.descuento_fijo.value = tienda.descuento_fijo || '';
        
        //  CONFIGURAR CAMPOS CON ESTILOS VISUALES
        // Solo nombre comercial y telfono son editables
        const camposEditables = ['nombre_comercial', 'telefono_tienda'];
        
        Object.keys(campos).forEach(nombreCampo => {
            const campo = campos[nombreCampo];
            const label = campo.closest('.form-group')?.querySelector('label');
            
            if (camposEditables.includes(nombreCampo)) {
                //  Campo EDITABLE
                campo.disabled = false;
                campo.classList.remove('readonly-field');
                campo.classList.add('editable-field');
                if (label) {
                    label.style.color = '#28a745';
                    label.style.fontWeight = '600';
                }
            } else {
                //  Campo NO EDITABLE
                campo.disabled = true;
                campo.classList.remove('editable-field');
                campo.classList.add('readonly-field');
                if (label) {
                    label.style.color = '#6c757d';
                    label.style.fontWeight = 'normal';
                }
            }
        });
        
    } else {
        // Modo creacin
        titulo.innerHTML = '<i class="fas fa-store"></i> Registrar Nueva Tienda';
        textoBoton.textContent = 'Registrar Tienda';
        form.reset();
        
        //  Habilitar TODOS los campos para creacin
        Object.keys(campos).forEach(nombreCampo => {
            const campo = campos[nombreCampo];
            const label = campo.closest('.form-group')?.querySelector('label');
            
            campo.disabled = false;
            campo.classList.remove('readonly-field', 'editable-field');
            if (label) {
                label.style.color = '#333';
                label.style.fontWeight = '500';
            }
        });
    }

    modal.style.display = 'block';
    document.body.style.overflow = 'hidden';
    
    //  Enfocar primer campo editable
    setTimeout(() => {
        if (tienda) {
            campos.nombre_comercial.focus();
        } else {
            campos.cedula_nit.focus();
        }
    }, 100);
}

// Cerrar modal de tienda
function cerrarModalTienda() {
    const modal = document.getElementById('modalTienda');
    const form = document.getElementById('formTienda');
    
    modal.style.display = 'none';
    document.body.style.overflow = 'auto';
    form.reset();
    tiendaEditando = null;
}

// Manejar submit del formulario de tienda
async function manejarSubmitTienda(event) {
    event.preventDefault();

    const formData = new FormData(event.target);
    
    let datos;
    
    if (tiendaEditando) {
        //  MODO EDICIN: Solo enviar campos editables
        datos = {
            telefono: formData.get('telefono_tienda'),
            nombre_comercial: formData.get('nombre_comercial')
            // No enviamos otros campos para evitar sobrescribir datos crticos
        };
        console.log(' Modo edicin - Solo enviando campos editables:', datos);
    } else {
        //  MODO CREACIN: Enviar todos los campos
        datos = {
            cedula_nit: formData.get('cedula_nit'),
            nombre_representante: formData.get('nombre_representante'),
            telefono: formData.get('telefono_tienda'),
            nombre_comercial: formData.get('nombre_comercial'),
            correo: formData.get('correo_tienda'),
            comision_porcentaje: parseFloat(formData.get('comision_porcentaje')) || 0,
            comision_fija: parseFloat(formData.get('comision_fija')) || 0,
            descuento_porcentaje: parseFloat(formData.get('descuento_porcentaje')) || 0,
            descuento_fijo: parseFloat(formData.get('descuento_fijo')) || 0
        };
        console.log(' Modo creacin - Enviando todos los campos:', datos);
    }

    console.log(' Datos a enviar:', datos);

    const btnGuardar = document.getElementById('btnGuardarTienda');
    const textoOriginal = btnGuardar.innerHTML;
    
    try {
        btnGuardar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Guardando...';
        btnGuardar.disabled = true;

        let response;
        if (tiendaEditando) {
            // Actualizar tienda existente
            response = await fetch(`http://localhost:3000/api/tiendas/${tiendaEditando.id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify(datos)
            });
        } else {
            // Crear nueva tienda
            response = await fetch('http://localhost:3000/api/tiendas/crear', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify(datos)
            });
        }

        if (response.ok) {
            const resultado = await response.json();
            console.log(' Tienda guardada:', resultado);
            
            if (window.pedidosManager && window.pedidosManager.mostrarNotificacion) {
                window.pedidosManager.mostrarNotificacion(
                    resultado.mensaje || 'Tienda guardada exitosamente', 
                    'success'
                );
            }
            
            cerrarModalTienda();
            cargarTiendas();
            
        } else {
            const errorData = await response.text();
            console.error(' Error del servidor:', response.status, errorData);
            console.error(' Response headers:', [...response.headers.entries()]);
            console.error(' Request que fall:', {
                url: response.url,
                method: tiendaEditando ? 'PUT' : 'POST',
                datos: datos
            });
            throw new Error(`Error ${response.status}: ${errorData}`);
        }

    } catch (error) {
        console.error(' Error completo:', error);
        if (window.pedidosManager && window.pedidosManager.mostrarNotificacion) {
            window.pedidosManager.mostrarNotificacion(
                error.message || 'Error al guardar la tienda', 
                'error'
            );
        }
    } finally {
        btnGuardar.innerHTML = textoOriginal;
        btnGuardar.disabled = false;
    }
}

// Cargar lista de tiendas
async function cargarTiendas() {
    console.log(' Cargando tiendas...');
    try {
        const token = localStorage.getItem('token');
        console.log(' Token:', token ? 'Presente' : 'Ausente');
        
        const response = await fetch('/api/tiendas/listar', {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        console.log(' Response status:', response.status);
        console.log(' Response ok:', response.ok);

        if (response.ok) {
            const data = await response.json();
            console.log(' Datos recibidos:', data);
            mostrarTablaTiendas(data.tiendas || []);
        } else {
            const errorText = await response.text();
            console.error(' Error cargando tiendas:', errorText);
            console.error(' Status:', response.status);
        }
    } catch (error) {
        console.error(' Error cargando tiendas:', error);
    }
}

// Mostrar tabla de tiendas
function mostrarTablaTiendas(tiendas) {
    const tbody = document.querySelector('#tablaTiendas tbody');
    
    if (!tiendas || tiendas.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center">No hay tiendas registradas</td></tr>';
        return;
    }

    //  Almacenar tiendas globalmente para acceso fcil
    window.tiendasData = tiendas.reduce((acc, tienda) => {
        acc[tienda.id] = tienda;
        return acc;
    }, {});

    //  Almacenar todas las tiendas para filtrado
    window.todasLasTiendas = tiendas;

    // Renderizar tabla
    renderizarTablaTiendas(tiendas);
    
    //  Agregar event listeners para los botones (sin onclick inline)
    configurarEventListenersTiendas();
    
    //  Configurar filtro de busqueda
    configurarFiltroTiendas();
}

//  Renderizar tabla de tiendas (separado para reutilizacin en filtrado)
function renderizarTablaTiendas(tiendas) {
    const tbody = document.querySelector('#tablaTiendas tbody');
    const cardsCont = document.getElementById('cardsTiendasMobile');
    
    if (!tiendas || tiendas.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center">No se encontraron tiendas</td></tr>';
        if (cardsCont) {
            cardsCont.innerHTML = '<div class="cards-modal-empty"><i class="fas fa-store"></i><p>No se encontraron tiendas</p></div>';
        }
        return;
    }

    const filas = tiendas.map((tienda, index) => {
        console.log(' Generando fila para tienda ID:', tienda.id, 'Nombre:', tienda.nombre_comercial);
        
        const fechaRegistro = new Date(tienda.fecha_registro).toLocaleDateString('es-CO');
        const estadoBadge = tienda.estado ? 
            '<span class="badge badge-success">Activa</span>' : 
            '<span class="badge badge-danger">Inactiva</span>';
        
        return `
            <tr>
                <td>${tienda.cedula_nit}</td>
                <td><strong>${tienda.nombre_comercial}</strong></td>
                <td>${tienda.nombre_representante}</td>
                <td>${tienda.correo}</td>
                <td>${tienda.telefono || '-'}</td>
                <td>${estadoBadge}</td>
                <td>${fechaRegistro}</td>
                <td>
                    <div class="btn-group">
                        <button type="button" class="btn btn-sm btn-warning" 
                                data-tienda-id="${tienda.id}"
                                data-action="edit"
                                title="Editar tienda">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button type="button" class="btn btn-sm btn-info" 
                                data-tienda-id="${tienda.id}"
                                data-nombre="${tienda.nombre_comercial}"
                                data-action="wallet"
                                title="Ver wallet">
                            <i class="fas fa-wallet"></i>
                        </button>
                        <button type="button" class="btn btn-sm ${tienda.estado ? 'btn-danger' : 'btn-success'}" 
                                data-tienda-id="${tienda.id}"
                                data-estado="${!tienda.estado}"
                                data-action="toggle"
                                title="${tienda.estado ? 'Desactivar' : 'Activar'} tienda">
                            <i class="fas fa-${tienda.estado ? 'ban' : 'check'}"></i>
                        </button>
                        <button type="button" class="btn btn-sm btn-warning"
                                data-tienda-id="${tienda.id}"
                                data-nombre="${tienda.nombre_comercial}"
                                data-action="reset-pass"
                                title="Asignar contrasena temporal">
                            <i class="fas fa-key"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    tbody.innerHTML = filas;

    // Renderizar cards para móvil
    if (cardsCont) {
        cardsCont.innerHTML = tiendas.map(tienda => {
            const fechaRegistro = new Date(tienda.fecha_registro).toLocaleDateString('es-CO');
            const estadoClass = tienda.estado ? 'success' : 'danger';
            const estadoTexto = tienda.estado ? 'Activa' : 'Inactiva';
            
            return `
                <div class="card-modal-item card-modal-purple">
                    <div class="card-modal-header">
                        <span class="card-modal-title"><i class="fas fa-store"></i> ${tienda.nombre_comercial}</span>
                        <span class="card-modal-badge ${estadoClass}">${estadoTexto}</span>
                    </div>
                    <div class="card-modal-body">
                        <div class="card-modal-row">
                            <span class="card-modal-label">Cédula/NIT:</span>
                            <span class="card-modal-value">${tienda.cedula_nit}</span>
                        </div>
                        <div class="card-modal-row">
                            <span class="card-modal-label">Representante:</span>
                            <span class="card-modal-value">${tienda.nombre_representante}</span>
                        </div>
                        <div class="card-modal-row">
                            <span class="card-modal-label">Correo:</span>
                            <span class="card-modal-value">${tienda.correo}</span>
                        </div>
                        <div class="card-modal-row">
                            <span class="card-modal-label">Teléfono:</span>
                            <span class="card-modal-value">${tienda.telefono || '-'}</span>
                        </div>
                        <div class="card-modal-row">
                            <span class="card-modal-label">Registro:</span>
                            <span class="card-modal-value">${fechaRegistro}</span>
                        </div>
                    </div>
                    <div class="card-modal-actions">
                        <button class="btn btn-sm btn-warning" data-tienda-card="${tienda.id}" title="Editar">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn btn-sm btn-info" data-tienda-wallet-card="${tienda.id}" data-nombre="${tienda.nombre_comercial}" title="Wallet">
                            <i class="fas fa-wallet"></i>
                        </button>
                        <button class="btn btn-sm ${tienda.estado ? 'btn-danger' : 'btn-success'}" 
                                data-tienda-toggle-card="${tienda.id}" 
                                data-estado="${!tienda.estado}"
                                title="${tienda.estado ? 'Desactivar' : 'Activar'}">
                            <i class="fas fa-${tienda.estado ? 'ban' : 'check'}"></i>
                        </button>
                        <button class="btn btn-sm btn-warning" data-tienda-reset-card="${tienda.id}" data-nombre="${tienda.nombre_comercial}" title="Reset contraseña">
                            <i class="fas fa-key"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        // Event listeners para cards
        cardsCont.querySelectorAll('[data-tienda-card]').forEach(btn => {
            btn.addEventListener('click', () => window.editarTienda(parseInt(btn.dataset.tiendaCard)));
        });
        cardsCont.querySelectorAll('[data-tienda-wallet-card]').forEach(btn => {
            btn.addEventListener('click', () => verWalletTienda(parseInt(btn.dataset.tiendaWalletCard), btn.dataset.nombre));
        });
        cardsCont.querySelectorAll('[data-tienda-toggle-card]').forEach(btn => {
            btn.addEventListener('click', () => cambiarEstadoTienda(parseInt(btn.dataset.tiendaToggleCard), btn.dataset.estado === 'true'));
        });
        cardsCont.querySelectorAll('[data-tienda-reset-card]').forEach(btn => {
            btn.addEventListener('click', () => abrirResetPasswordTienda(parseInt(btn.dataset.tiendaResetCard), btn.dataset.nombre));
        });
    }
}

// Configurar filtro de busqueda de tiendas
function configurarFiltroTiendas() {
    const filtroInput = document.getElementById('filtroTiendas');
    if (!filtroInput) return;
    
    console.log('Configurando filtro de busqueda de tiendas...');
    
    filtroInput.addEventListener('input', function(event) {
        const termino = event.target.value.toLowerCase().trim();
        console.log('Filtrando tiendas por:', termino);
        
        if (!window.todasLasTiendas) return;
        
        let tiendasFiltradas;
        
        if (termino === '') {
            // Si no hay termino de busqueda, mostrar todas las tiendas
            tiendasFiltradas = window.todasLasTiendas;
        } else {
            // Filtrar por cedula/NIT o nombre comercial
            tiendasFiltradas = window.todasLasTiendas.filter(tienda => {
                const cedula = (tienda.cedula_nit || '').toLowerCase();
                const nombreComercial = (tienda.nombre_comercial || '').toLowerCase();
                
                return cedula.includes(termino) || nombreComercial.includes(termino);
            });
        }
        
        console.log(` Tiendas filtradas: ${tiendasFiltradas.length} de ${window.todasLasTiendas.length}`);
        
        // Re-renderizar tabla con tiendas filtradas
        renderizarTablaTiendas(tiendasFiltradas);
        
        // Re-configurar event listeners para los nuevos botones
        configurarEventListenersTiendas();
    });
}

//  Configurar event listeners para botones de tiendas (sin onclick inline)
function configurarEventListenersTiendas() {
    console.log(' Configurando event listeners para botones de tiendas...');
    
    const tablaTiendas = document.querySelector('#tablaTiendas tbody');
    if (!tablaTiendas) return;
    
    // Usar delegacin de eventos para manejar todos los botones
    tablaTiendas.addEventListener('click', function(event) {
        const button = event.target.closest('button[data-action]');
        if (!button) return;
        
        const action = button.getAttribute('data-action');
        const tiendaId = button.getAttribute('data-tienda-id');
        
        console.log(' Click en botn:', action, 'para tienda ID:', tiendaId);
        
        switch (action) {
            case 'edit':
                console.log(' Editando tienda...');
                window.editarTienda(parseInt(tiendaId));
                break;
                
            case 'wallet':
                const nombre = button.getAttribute('data-nombre');
                console.log(' Abriendo wallet para:', nombre);
                if (typeof verWalletTienda === 'function') {
                    verWalletTienda(parseInt(tiendaId), nombre);
                }
                break;
                
            case 'toggle':
                const nuevoEstado = button.getAttribute('data-estado') === 'true';
                console.log(' Cambiando estado a:', nuevoEstado);
                if (typeof cambiarEstadoTienda === 'function') {
                    cambiarEstadoTienda(parseInt(tiendaId), nuevoEstado);
                }
                break;

            case 'reset-pass':
                const nombreTienda = button.getAttribute('data-nombre');
                abrirResetPasswordTienda(parseInt(tiendaId), nombreTienda);
                break;
        }
    });
}

// Cambiar estado de tienda (activar/desactivar)
async function cambiarEstadoTienda(tiendaId, nuevoEstado) {
    const accion = nuevoEstado ? 'activar' : 'desactivar';
    
    if (!confirm(`Est seguro de ${accion} esta tienda?`)) {
        return;
    }

    try {
        const response = await fetch(`/api/tiendas/${tiendaId}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${localStorage.getItem('token')}`
            },
            body: JSON.stringify({ estado: nuevoEstado })
        });

        if (response.ok) {
            if (window.pedidosManager && window.pedidosManager.mostrarNotificacion) {
                window.pedidosManager.mostrarNotificacion(
                    `Tienda ${nuevoEstado ? 'activada' : 'desactivada'} exitosamente`, 
                    'success'
                );
            }
            cargarTiendas();
        } else {
            const error = await response.json();
            throw new Error(error.error || 'Error al cambiar el estado de la tienda');
        }
    } catch (error) {
        console.error('Error:', error);
        if (window.pedidosManager && window.pedidosManager.mostrarNotificacion) {
            window.pedidosManager.mostrarNotificacion(
                error.message || 'Error al cambiar el estado de la tienda', 
                'error'
            );
        }
    }
}

// Ver wallet de tienda (placeholder para implementar despus)
function verWalletTienda(tiendaId, nombreTienda) {
    alert(`Funcionalidad de wallet para "${nombreTienda}" ser implementada en la siguiente fase.`);
}

let tiendaResetPasswordId = null;

function abrirResetPasswordTienda(tiendaId, nombreTienda) {
    const modal = document.getElementById('modalResetPasswordTienda');
    const nombreEl = document.getElementById('resetPasswordTiendaNombre');
    const input = document.getElementById('resetPasswordTemporal');
    const msg = document.getElementById('resetPasswordMsg');

    tiendaResetPasswordId = tiendaId;
    if (nombreEl) nombreEl.textContent = nombreTienda || 'Tienda';
    if (input) input.value = '';
    if (msg) msg.style.display = 'none';
    if (modal) modal.style.display = 'block';
}

function cerrarResetPasswordTienda() {
    const modal = document.getElementById('modalResetPasswordTienda');
    if (modal) modal.style.display = 'none';
    tiendaResetPasswordId = null;
}

async function confirmarResetPasswordTienda() {
    const input = document.getElementById('resetPasswordTemporal');
    const msg = document.getElementById('resetPasswordMsg');
    const passwordTemporal = input?.value?.trim();

    if (!passwordTemporal || passwordTemporal.length < 6) {
        if (msg) {
            msg.textContent = 'La contrasena temporal debe tener al menos 6 caracteres';
            msg.style.display = 'block';
            msg.style.color = '#dc2626';
        }
        return;
    }

    try {
        const response = await fetch(`/api/tiendas/${tiendaResetPasswordId}/reset-password`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${localStorage.getItem('token')}`
            },
            body: JSON.stringify({ password_temporal: passwordTemporal })
        });

        const data = await response.json();
        if (response.ok) {
            if (msg) {
                msg.textContent = 'Contrasena temporal asignada';
                msg.style.display = 'block';
                msg.style.color = '#16a34a';
            }
            setTimeout(() => cerrarResetPasswordTienda(), 800);
        } else if (msg) {
            msg.textContent = data.error || 'No se pudo asignar la contrasena';
            msg.style.display = 'block';
            msg.style.color = '#dc2626';
        }
    } catch (error) {
        if (msg) {
            msg.textContent = 'Error de conexion';
            msg.style.display = 'block';
            msg.style.color = '#dc2626';
        }
    }
}














