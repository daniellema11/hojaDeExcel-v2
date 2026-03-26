// 🏪 SISTEMA TIENDA - Portal de Gestión para Tiendas (Versión Completa)
class TiendaManager {
    constructor() {
        this.sesionActual = null;
        this.pedidos = [];
        this.pedidosFiltrados = [];
        this.ciudades = [];
        this.wallet = { saldo: 0, movimientos: [] };
        this.novedades = []; // Pedidos con novedad pendiente
        this.novedadActual = null; // Para el modal de solucionar
        this.indicadores = {
            recaudo_pendiente: 0,
            dropshipping_pendiente: 0,
            ventas_hoy: 0,
            recaudo_hoy: 0
        };
        this.requiereCambioPassword = false;
        
        // Paginación - Cargar preferencia (mínimo 20, máximo 100, default 20)
        this.paginaActual = 1;
        const savedPorPagina = parseInt(localStorage.getItem('tiendaPedidosPorPagina')) || 20;
        this.pedidosPorPagina = Math.max(20, Math.min(100, savedPorPagina));
        
        // Filtros
        this.filtros = {
            busqueda: '',
            estado: '',
            fecha: '',
            ciudad: ''
        };
        
        this.init();
    }
    
    async init() {
        // Configurar eventos PRIMERO (para que los botones funcionen aunque falle la carga de datos)
        this.configurarEventos();
        
        // Verificar autenticación
        const autenticado = this.verificarAutenticacion();
        if (!autenticado) {
            console.log('❌ No autenticado, redirigiendo...');
            return;
        }
        
        await this.cargarDatos();
        this.actualizarInterfaz();
        
        // Verificar mensajes del admin
        await this.verificarMensajesAdmin();

        // Forzar cambio de contraseña si aplica
        this.verificarCambioPassword();
    }
    
    verificarAutenticacion() {
        const token = localStorage.getItem('token');
        const sesion = localStorage.getItem('sesionActual');
        
        if (!token || !sesion) {
            console.error('❌ No hay sesión activa');
            window.location.href = 'index.html';
            return false;
        }
        
        try {
            this.sesionActual = JSON.parse(sesion);

            this.requiereCambioPassword = this.sesionActual.requiere_cambio_password === true ||
                this.sesionActual.usuario?.requiere_cambio_password === true;
            
            if (this.sesionActual.tipo !== 'tienda') {
                console.error('❌ Usuario no es una tienda');
                window.location.href = 'dashboard.html';
                return false;
            }
            
            console.log('✅ Sesión de tienda verificada:', this.sesionActual);
            return true;
        } catch (error) {
            console.error('❌ Error verificando sesión:', error);
            window.location.href = 'index.html';
            return false;
        }
    }
    
    async cargarDatos() {
        console.log('🔄 Cargando datos de tienda...');
        
        try {
            const [pedidos, ciudades, wallet, novedades, indicadores] = await Promise.all([
                this.cargarPedidosTienda(),
                this.cargarCiudades(),
                this.cargarWallet(),
                this.cargarNovedadesTienda(),
                this.cargarIndicadoresTienda()
            ]);
            
            this.pedidos = pedidos || [];
            this.pedidosFiltrados = [...this.pedidos];
            this.ciudades = ciudades || [];
            this.wallet = wallet || { saldo: 0, movimientos: [] };
            this.novedades = novedades || [];
            this.indicadores = indicadores || this.indicadores;
            
            console.log('✅ Datos cargados:', {
                pedidos: this.pedidos.length,
                ciudades: this.ciudades.length,
                saldo: this.wallet.saldo,
                novedades: this.novedades.length,
                indicadores: this.indicadores
            });
            
        } catch (error) {
            console.error('❌ Error cargando datos:', error);
            this.mostrarError('Error cargando datos de la tienda');
        }
    }
    
    async cargarPedidosTienda() {
        try {
            const response = await fetch(`http://localhost:3000/api/pedidos?tienda_id=${this.sesionActual.usuario.id}`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (response.ok) return await response.json();
            console.error('❌ Error cargando pedidos:', response.status);
            return [];
        } catch (error) {
            console.error('❌ Error en petición de pedidos:', error);
            return [];
        }
    }
    
    async cargarCiudades() {
        try {
            // Tiendas solo ven valor_domicilio (precio cliente)
            const response = await fetch('http://localhost:3000/api/ciudades?tipoUsuario=tienda');
            if (response.ok) return await response.json();
            return [];
        } catch (error) {
            console.error('❌ Error en petición de ciudades:', error);
            return [];
        }
    }
    
    async cargarWallet() {
        try {
            const response = await fetch(`http://localhost:3000/api/wallet/tienda/${this.sesionActual.usuario.id}`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (response.ok) return await response.json();
            return { saldo: 0, movimientos: [] };
        } catch (error) {
            console.error('❌ Error en petición de wallet:', error);
            return { saldo: 0, movimientos: [] };
        }
    }
    
    async cargarNovedadesTienda() {
        try {
            const response = await fetch(`http://localhost:3000/api/novedades/tienda/${this.sesionActual.usuario.id}`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (response.ok) return await response.json();
            return [];
        } catch (error) {
            console.error('❌ Error en petición de novedades:', error);
            return [];
        }
    }

    async cargarIndicadoresTienda() {
        try {
            const response = await fetch(`http://localhost:3000/api/tiendas/${this.sesionActual.usuario.id}/indicadores`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });

            if (response.ok) return await response.json();
            console.error('❌ Error cargando indicadores:', response.status);
            return { recaudo_pendiente: 0, dropshipping_pendiente: 0, ventas_hoy: 0, recaudo_hoy: 0 };
        } catch (error) {
            console.error('❌ Error en petición de indicadores:', error);
            return { recaudo_pendiente: 0, dropshipping_pendiente: 0, ventas_hoy: 0, recaudo_hoy: 0 };
        }
    }
    
    configurarEventos() {
        console.log('🔧 Configurando eventos...');
        
        // ===== BOTONES PRINCIPALES =====
        const btnCerrarSesion = document.getElementById('btnCerrarSesion');
        const btnNuevoPedido = document.getElementById('btnNuevoPedido');
        const btnActualizarDatos = document.getElementById('btnActualizarDatos');
        const btnLimpiarFiltros = document.getElementById('btnLimpiarFiltros');
        const btnPerfilTienda = document.getElementById('btnPerfilTienda');
        const cerrarModalPerfilTiendaX = document.getElementById('cerrarModalPerfilTiendaX');
        const btnCerrarPerfilTienda = document.getElementById('btnCerrarPerfilTienda');
        const btnGuardarPasswordTienda = document.getElementById('btnGuardarPasswordTienda');
        
        if (btnCerrarSesion) {
            btnCerrarSesion.addEventListener('click', () => {
                console.log('🚪 Cerrando sesión...');
                this.cerrarSesion();
            });
            console.log('✅ Botón cerrar sesión configurado');
        }
        
        if (btnNuevoPedido) {
            btnNuevoPedido.addEventListener('click', () => {
                console.log('📝 Abriendo modal nuevo pedido...');
                this.mostrarModalNuevoPedido();
            });
            console.log('✅ Botón nuevo pedido configurado');
        }
        
        if (btnActualizarDatos) {
            btnActualizarDatos.addEventListener('click', () => this.actualizarDatos());
        }

        if (btnPerfilTienda) {
            btnPerfilTienda.addEventListener('click', () => this.abrirPerfilTienda());
        }

        if (cerrarModalPerfilTiendaX) {
            cerrarModalPerfilTiendaX.addEventListener('click', () => this.cerrarPerfilTienda());
        }

        if (btnCerrarPerfilTienda) {
            btnCerrarPerfilTienda.addEventListener('click', () => this.cerrarPerfilTienda());
        }

        if (btnGuardarPasswordTienda) {
            btnGuardarPasswordTienda.addEventListener('click', () => this.cambiarPasswordTienda());
        }
        
        if (btnLimpiarFiltros) {
            btnLimpiarFiltros.addEventListener('click', () => this.limpiarFiltros());
        }
        
        // ===== STAT CARDS - Filtrar por estado =====
        const statCards = document.querySelectorAll('.stat-card[data-estado]');
        statCards.forEach(card => {
            card.addEventListener('click', () => {
                const estado = card.dataset.estado;
                this.filtrarPorEstado(estado);
            });
        });
        console.log(`✅ ${statCards.length} stat cards configuradas`);
        
        // ===== PAGINACIÓN =====
        const btnPaginaAnterior = document.getElementById('btnPaginaAnterior');
        const btnPaginaSiguiente = document.getElementById('btnPaginaSiguiente');
        
        if (btnPaginaAnterior) {
            btnPaginaAnterior.addEventListener('click', () => this.paginaAnterior());
        }
        
        if (btnPaginaSiguiente) {
            btnPaginaSiguiente.addEventListener('click', () => this.paginaSiguiente());
        }
        
        // Selector de registros por página
        const selectRegistros = document.getElementById('selectRegistrosPorPagina');
        if (selectRegistros) {
            // Cargar valor guardado
            const savedValue = localStorage.getItem('tiendaPedidosPorPagina') || '20';
            selectRegistros.value = savedValue;
            
            selectRegistros.addEventListener('change', () => this.cambiarRegistrosPorPagina(selectRegistros.value));
        }
        
        // ===== MODAL NUEVO PEDIDO =====
        const cerrarModalNuevoX = document.getElementById('cerrarModalNuevoX');
        const btnCancelarNuevoPedido = document.getElementById('btnCancelarNuevoPedido');
        const formNuevoPedido = document.getElementById('formNuevoPedido');
        
        if (cerrarModalNuevoX) {
            cerrarModalNuevoX.addEventListener('click', () => this.cerrarModalNuevoPedido());
        }
        
        if (btnCancelarNuevoPedido) {
            btnCancelarNuevoPedido.addEventListener('click', () => this.cerrarModalNuevoPedido());
        }
        
        if (formNuevoPedido) {
            formNuevoPedido.addEventListener('submit', (e) => this.crearPedido(e));
        }
        
        // ===== MODAL DETALLE =====
        const cerrarModalDetalleX = document.getElementById('cerrarModalDetalleX');
        if (cerrarModalDetalleX) {
            cerrarModalDetalleX.addEventListener('click', () => this.cerrarModalDetalle());
        }
        
        // ===== MODAL SOLUCIONAR NOVEDAD =====
        const cerrarModalSolucionarX = document.getElementById('cerrarModalSolucionarX');
        const btnCancelarSolucionar = document.getElementById('btnCancelarSolucionar');
        const btnConfirmarSolucionar = document.getElementById('btnConfirmarSolucionar');
        
        if (cerrarModalSolucionarX) {
            cerrarModalSolucionarX.addEventListener('click', () => this.cerrarModalSolucionar());
        }
        if (btnCancelarSolucionar) {
            btnCancelarSolucionar.addEventListener('click', () => this.cerrarModalSolucionar());
        }
        if (btnConfirmarSolucionar) {
            btnConfirmarSolucionar.addEventListener('click', () => this.confirmarSolucion());
        }
        
        // ===== BOTÓN FLOTANTE Y MODAL DE NOVEDADES =====
        const btnNovedadesFlotante = document.getElementById('btnNovedadesFlotante');
        const cerrarModalNovedadesX = document.getElementById('cerrarModalNovedadesX');
        const modalNovedades = document.getElementById('modalNovedades');
        
        if (btnNovedadesFlotante) {
            btnNovedadesFlotante.addEventListener('click', () => this.abrirModalNovedades());
        }
        if (cerrarModalNovedadesX) {
            cerrarModalNovedadesX.addEventListener('click', () => this.cerrarModalNovedades());
        }
        // Cerrar modal al hacer clic fuera
        if (modalNovedades) {
            modalNovedades.addEventListener('click', (e) => {
                if (e.target === modalNovedades) {
                    this.cerrarModalNovedades();
                }
            });
        }
        
        // ===== MODAL WALLET / HISTORIAL =====
        const btnVerWallet = document.getElementById('btnVerWallet');
        const cerrarModalWallet = document.getElementById('cerrarModalWallet');
        const modalWallet = document.getElementById('modalWallet');
        const btnExportarWallet = document.getElementById('btnExportarWallet');
        
        if (btnVerWallet) {
            btnVerWallet.addEventListener('click', () => this.abrirModalWallet());
            console.log('✅ Botón ver wallet configurado');
        }
        if (cerrarModalWallet) {
            cerrarModalWallet.addEventListener('click', () => this.cerrarModalWallet());
        }
        if (modalWallet) {
            modalWallet.addEventListener('click', (e) => {
                if (e.target === modalWallet) this.cerrarModalWallet();
            });
        }
        if (btnExportarWallet) {
            btnExportarWallet.addEventListener('click', () => this.exportarWalletExcel());
        }
        
        // Filtros de wallet
        const walletFechaDesde = document.getElementById('walletFechaDesde');
        const walletFechaHasta = document.getElementById('walletFechaHasta');
        const walletFiltroTipo = document.getElementById('walletFiltroTipo');
        
        if (walletFechaDesde) walletFechaDesde.addEventListener('change', () => this.filtrarMovimientosWallet());
        if (walletFechaHasta) walletFechaHasta.addEventListener('change', () => this.filtrarMovimientosWallet());
        if (walletFiltroTipo) walletFiltroTipo.addEventListener('change', () => this.filtrarMovimientosWallet());
        
        // ===== DELEGACIÓN DE EVENTOS PARA LISTA DE NOVEDADES EN MODAL =====
        const novedadesListaModal = document.getElementById('novedadesListaModal');
        if (novedadesListaModal) {
            novedadesListaModal.addEventListener('click', (e) => {
                const btnSolucionar = e.target.closest('.btn-solucionar');
                if (btnSolucionar) {
                    const pedidoId = btnSolucionar.dataset.pedidoId;
                    if (pedidoId) {
                        this.cerrarModalNovedades();
                        this.mostrarModalSolucionar(pedidoId);
                    }
                }
            });
        }
        
        // ===== DELEGACIÓN DE EVENTOS PARA BOTONES DINÁMICOS =====
        // Usar delegación de eventos en lugar de onclick inline (evita problemas CSP)
        const tablaPedidos = document.getElementById('tablaPedidos');
        if (tablaPedidos) {
            tablaPedidos.addEventListener('click', (e) => {
                const btnVer = e.target.closest('.btn-ver-detalle');
                if (btnVer) {
                    const pedidoId = btnVer.dataset.pedidoId;
                    if (pedidoId) {
                        this.verDetalle(pedidoId);
                    }
                }

                const btnAnular = e.target.closest('.btn-solicitar-anulacion');
                if (btnAnular) {
                    const pedidoId = btnAnular.dataset.pedidoId;
                    if (pedidoId) {
                        this.abrirModalAnulacion(pedidoId);
                    }
                }
            });
        }
        
        // Para paginación
        const paginacionContainer = document.getElementById('paginacionContainer');
        if (paginacionContainer) {
            paginacionContainer.addEventListener('click', (e) => {
                const btnPagina = e.target.closest('.btn-pagina');
                if (btnPagina && btnPagina.dataset.pagina) {
                    this.irAPagina(parseInt(btnPagina.dataset.pagina));
                }
            });
        }
        
        // ===== EVENTOS DE FILTROS =====
        const filtroBusqueda = document.getElementById('filtroBusqueda');
        const filtroEstado = document.getElementById('filtroEstado');
        const filtroFecha = document.getElementById('filtroFecha');
        const filtroCiudad = document.getElementById('filtroCiudad');
        
        if (filtroBusqueda) {
            filtroBusqueda.addEventListener('input', (e) => {
                this.filtros.busqueda = e.target.value.toLowerCase();
                this.aplicarFiltros();
            });
        }
        
        if (filtroEstado) {
            filtroEstado.addEventListener('change', (e) => {
                this.filtros.estado = e.target.value;
                this.aplicarFiltros();
            });
        }
        
        if (filtroFecha) {
            filtroFecha.addEventListener('change', (e) => {
                this.filtros.fecha = e.target.value;
                this.aplicarFiltros();
            });
        }
        
        if (filtroCiudad) {
            filtroCiudad.addEventListener('change', (e) => {
                this.filtros.ciudad = e.target.value;
                this.aplicarFiltros();
            });
        }
        
        // ===== BOTONES IMPORTAR / EXPORTAR =====
        const btnImportarPedidos = document.getElementById('btnImportarPedidos');
        const btnExportarPedidos = document.getElementById('btnExportarPedidos');
        
        if (btnImportarPedidos) {
            btnImportarPedidos.addEventListener('click', () => this.mostrarModalImportar());
            console.log('✅ Botón importar configurado');
        }

        // ===== MODAL ANULACION =====
        const btnCancelarAnulacion = document.getElementById('btnCancelarAnulacion');
        const btnConfirmarAnulacion = document.getElementById('btnConfirmarAnulacion');
        const cerrarModalAnulacionX = document.getElementById('cerrarModalAnulacionX');
        const modalAnulacion = document.getElementById('modalSolicitarAnulacion');

        if (btnCancelarAnulacion) {
            btnCancelarAnulacion.addEventListener('click', () => this.cerrarModalAnulacion());
        }
        if (btnConfirmarAnulacion) {
            btnConfirmarAnulacion.addEventListener('click', () => this.confirmarAnulacion());
        }
        if (cerrarModalAnulacionX) {
            cerrarModalAnulacionX.addEventListener('click', () => this.cerrarModalAnulacion());
        }
        if (modalAnulacion) {
            modalAnulacion.addEventListener('click', (e) => {
                if (e.target === modalAnulacion) this.cerrarModalAnulacion();
            });
        }

        // ===== MODAL CERRAR SESION =====
        const modalCerrarSesion = document.getElementById('modalCerrarSesionTienda');
        const btnCancelarCerrarSesion = document.getElementById('btnCancelarCerrarSesionTienda');
        const btnConfirmarCerrarSesion = document.getElementById('btnConfirmarCerrarSesionTienda');
        const cerrarModalCerrarSesionX = document.getElementById('cerrarModalCerrarSesionTiendaX');

        if (btnCancelarCerrarSesion) {
            btnCancelarCerrarSesion.addEventListener('click', () => this.cerrarModalCerrarSesion());
        }
        if (btnConfirmarCerrarSesion) {
            btnConfirmarCerrarSesion.addEventListener('click', () => this.confirmarCerrarSesion());
        }
        if (cerrarModalCerrarSesionX) {
            cerrarModalCerrarSesionX.addEventListener('click', () => this.cerrarModalCerrarSesion());
        }
        if (modalCerrarSesion) {
            modalCerrarSesion.addEventListener('click', (e) => {
                if (e.target === modalCerrarSesion) this.cerrarModalCerrarSesion();
            });
        }

        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            if (modalAnulacion && modalAnulacion.style.display === 'block') {
                this.cerrarModalAnulacion();
            }
            if (modalCerrarSesion && modalCerrarSesion.style.display === 'block') {
                this.cerrarModalCerrarSesion();
            }
        });
        
        if (btnExportarPedidos) {
            btnExportarPedidos.addEventListener('click', () => this.mostrarModalExportar());
            console.log('✅ Botón exportar configurado');
        }
        
        // ===== MODAL IMPORTAR =====
        const cerrarModalImportarX = document.getElementById('cerrarModalImportarX');
        const btnCancelarImportar = document.getElementById('btnCancelarImportar');
        const btnEjecutarImportacion = document.getElementById('btnEjecutarImportacion');
        const uploadBoxTienda = document.getElementById('uploadBoxTienda');
        const archivoImportarTienda = document.getElementById('archivoImportarTienda');
        const btnDescargarPlantillaImport = document.getElementById('btnDescargarPlantillaImport');
        
        if (cerrarModalImportarX) {
            cerrarModalImportarX.addEventListener('click', () => this.cerrarModalImportar());
        }
        if (btnCancelarImportar) {
            btnCancelarImportar.addEventListener('click', () => this.cerrarModalImportar());
        }
        if (btnEjecutarImportacion) {
            btnEjecutarImportacion.addEventListener('click', () => this.ejecutarImportacion());
        }
        if (btnDescargarPlantillaImport) {
            btnDescargarPlantillaImport.addEventListener('click', () => this.descargarPlantillaImportar());
        }
        if (uploadBoxTienda) {
            uploadBoxTienda.addEventListener('click', () => archivoImportarTienda?.click());
            uploadBoxTienda.addEventListener('dragover', (e) => {
                e.preventDefault();
                uploadBoxTienda.classList.add('dragover');
            });
            uploadBoxTienda.addEventListener('dragleave', () => {
                uploadBoxTienda.classList.remove('dragover');
            });
            uploadBoxTienda.addEventListener('drop', (e) => {
                e.preventDefault();
                uploadBoxTienda.classList.remove('dragover');
                const files = e.dataTransfer.files;
                if (files.length > 0) {
                    this.procesarArchivoImportacion(files[0]);
                }
            });
        }
        if (archivoImportarTienda) {
            archivoImportarTienda.addEventListener('change', (e) => {
                if (e.target.files.length > 0) {
                    this.procesarArchivoImportacion(e.target.files[0]);
                }
            });
        }
        
        // ===== MODAL EXPORTAR =====
        const cerrarModalExportarX = document.getElementById('cerrarModalExportarX');
        const btnCancelarExportar = document.getElementById('btnCancelarExportar');
        const btnEjecutarExportacion = document.getElementById('btnEjecutarExportacion');
        
        if (cerrarModalExportarX) {
            cerrarModalExportarX.addEventListener('click', () => this.cerrarModalExportar());
        }
        if (btnCancelarExportar) {
            btnCancelarExportar.addEventListener('click', () => this.cerrarModalExportar());
        }
        if (btnEjecutarExportacion) {
            btnEjecutarExportacion.addEventListener('click', () => this.ejecutarExportacion());
        }
        
        // Checkboxes de estados para actualizar contador
        const estadosCheckboxes = document.querySelectorAll('#estadosExportarCheckboxes input[type="checkbox"]');
        estadosCheckboxes.forEach(cb => {
            cb.addEventListener('change', () => this.actualizarContadorExportacion());
        });
        
        // Fecha de exportación para actualizar contador
        const fechaExportacion = document.getElementById('fechaExportacionTienda');
        if (fechaExportacion) {
            fechaExportacion.addEventListener('change', () => this.actualizarContadorExportacion());
        }
        
        // ===== MODAL RETIRO =====
        this.configurarEventosRetiro();
        
        // ===== MODAL PRODUCTOS =====
        this.configurarEventosProductos();
        
        // ===== CERRAR MODALES AL HACER CLIC FUERA =====
        window.addEventListener('click', (event) => {
            const modalNuevo = document.getElementById('modalNuevoPedido');
            const modalDetalle = document.getElementById('modalDetalle');
            const modalImportar = document.getElementById('modalImportar');
            const modalExportar = document.getElementById('modalExportar');
            const modalRetiro = document.getElementById('retiroModal');
            
            if (event.target === modalNuevo) this.cerrarModalNuevoPedido();
            if (event.target === modalDetalle) this.cerrarModalDetalle();
            if (event.target === modalImportar) this.cerrarModalImportar();
            if (event.target === modalExportar) this.cerrarModalExportar();
            if (event.target === modalRetiro) this.cerrarModalRetiro();
        });
        
        // ===== POPUP DE STOCK POR BODEGA (Click) =====
        document.addEventListener('click', (event) => {
            const wrapper = event.target.closest('.stock-badge-wrapper');
            
            if (wrapper) {
                // Toggle del popup clickeado
                const popup = wrapper.querySelector('.stock-bodegas-popup');
                const isVisible = popup && popup.classList.contains('visible');
                
                // Cerrar todos los popups primero
                document.querySelectorAll('.stock-bodegas-popup.visible').forEach(p => p.classList.remove('visible'));
                document.querySelectorAll('.stock-badge-wrapper.active').forEach(w => w.classList.remove('active'));
                
                // Si no estaba visible, abrirlo
                if (!isVisible && popup) {
                    popup.classList.add('visible');
                    wrapper.classList.add('active');
                }
            } else {
                // Click fuera - cerrar todos los popups
                if (!event.target.closest('.stock-bodegas-popup')) {
                    document.querySelectorAll('.stock-bodegas-popup.visible').forEach(p => p.classList.remove('visible'));
                    document.querySelectorAll('.stock-badge-wrapper.active').forEach(w => w.classList.remove('active'));
                }
            }
        });
        
        // ===== ACTUALIZAR FECHA Y HORA =====
        this.iniciarReloj();
        
        console.log('✅ Todos los eventos configurados correctamente');
    }
    
    iniciarReloj() {
        const actualizarFechaHora = () => {
            const now = new Date();
            const opciones = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
            const fechaEl = document.getElementById('fechaActual');
            const horaEl = document.getElementById('horaActual');
            
            if (fechaEl) fechaEl.textContent = now.toLocaleDateString('es-CO', opciones);
            if (horaEl) horaEl.textContent = now.toLocaleTimeString('es-CO');
        };
        
        actualizarFechaHora();
        setInterval(actualizarFechaHora, 1000);
    }
    
    actualizarInterfaz() {
        this.actualizarInfoTienda();
        this.actualizarEstadisticas();
        this.actualizarWallet();
        this.actualizarIndicadores();
        this.actualizarNovedadesUI();
        this.llenarSelectCiudades();
        this.aplicarFiltros();
    }
    
    actualizarInfoTienda() {
        const usuario = this.sesionActual.usuario;
        document.getElementById('nombreTienda').textContent = usuario.nombre;
        const emailElement = document.getElementById('emailTienda');
        if (emailElement) emailElement.textContent = usuario.email;
    }
    
    actualizarEstadisticas() {
        const conteos = {
            gestionada: 0,
            reparto: 0,
            entregada: 0,
            novedad: 0,
            aplazada: 0,
            devuelta: 0,
            devolucion: 0,
            cancelado: 0,
            pagado: 0,
            solucionado: 0,
            total: this.pedidos.length
        };
        
        this.pedidos.forEach(p => {
            const estado = p.estado?.toLowerCase() || '';
            if (conteos.hasOwnProperty(estado)) {
                conteos[estado]++;
            } else if (estado === 'en_ruta') {
                conteos.reparto++;
            }
        });
        
        // Actualizar contadores en la UI
        document.getElementById('gestionadaCount').textContent = conteos.gestionada;
        document.getElementById('repartoCount').textContent = conteos.reparto;
        document.getElementById('entregadaCount').textContent = conteos.entregada;
        document.getElementById('novedadCount').textContent = conteos.novedad;
        document.getElementById('aplazadaCount').textContent = conteos.aplazada;
        document.getElementById('devueltaCount').textContent = conteos.devuelta;
        document.getElementById('devolucionCount').textContent = conteos.devolucion;
        document.getElementById('canceladoCount').textContent = conteos.cancelado;
        document.getElementById('pagadoCount').textContent = conteos.pagado;
        document.getElementById('solucionadoCount').textContent = conteos.solucionado;
        document.getElementById('totalCount').textContent = conteos.total;

        const total = conteos.total;
        const setPct = (id, value) => {
            const el = document.getElementById(id);
            if (!el) return;
            const pct = total > 0 ? Math.round((value / total) * 100) : 0;
            el.textContent = `${pct}%`;
        };

        setPct('gestionadaPct', conteos.gestionada);
        setPct('repartoPct', conteos.reparto);
        setPct('entregadaPct', conteos.entregada);
        setPct('novedadPct', conteos.novedad);
        setPct('aplazadaPct', conteos.aplazada);
        setPct('devueltaPct', conteos.devuelta);
        setPct('devolucionPct', conteos.devolucion);
        setPct('canceladoPct', conteos.cancelado);
        setPct('pagadoPct', conteos.pagado);
        setPct('solucionadoPct', conteos.solucionado);
        const totalPctEl = document.getElementById('totalPct');
        if (totalPctEl) totalPctEl.textContent = total > 0 ? '100%' : '0%';
    }
    
    actualizarWallet() {
        // Saldo actual de la wallet
        const saldoActualEl = document.getElementById('saldoActual');
        if (saldoActualEl) {
            saldoActualEl.textContent = this.wallet.saldo?.toLocaleString() || '0';
        }
        
        // Cargar saldo disponible real (con flete retenido) desde el endpoint de retiros
        this.cargarSaldoDisponibleInicial();
    }

    actualizarIndicadores() {
        const recaudoPendienteEl = document.getElementById('recaudoPendiente');
        const dropshippingPendienteEl = document.getElementById('dropshippingPendiente');
        const ventasHoyEl = document.getElementById('ventasHoy');
        const recaudoHoyEl = document.getElementById('recaudoHoy');

        if (recaudoPendienteEl) {
            recaudoPendienteEl.textContent = this.formatMoney(this.indicadores.recaudo_pendiente);
        }
        if (dropshippingPendienteEl) {
            dropshippingPendienteEl.textContent = this.formatMoney(this.indicadores.dropshipping_pendiente);
        }
        if (ventasHoyEl) {
            ventasHoyEl.textContent = (this.indicadores.ventas_hoy || 0).toLocaleString('es-CO');
        }
        if (recaudoHoyEl) {
            recaudoHoyEl.textContent = this.formatMoney(this.indicadores.recaudo_hoy);
        }
    }
    
    async cargarSaldoDisponibleInicial() {
        try {
            const tiendaId = this.sesionActual.usuario.id;
            const response = await fetch(`http://localhost:3000/api/retiros/saldo-disponible/${tiendaId}`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (response.ok) {
                const data = await response.json();
                
                // Actualizar saldo disponible en la card de billetera
                const saldoDisponibleEl = document.getElementById('saldoDisponible');
                if (saldoDisponibleEl) {
                    saldoDisponibleEl.textContent = (data.saldo_disponible || 0).toLocaleString('es-CO');
                }
                
                // Actualizar retiros pendientes
                const retirosPendientesEl = document.getElementById('retirosPendientes');
                if (retirosPendientesEl) {
                    retirosPendientesEl.textContent = (data.retiros_pendientes || 0).toLocaleString('es-CO');
                }
                
                // Guardar para validación
                this.saldoDisponible = data.saldo_disponible;
            }
        } catch (error) {
            console.error('Error cargando saldo disponible inicial:', error);
            // Fallback: usar el saldo del wallet sin considerar flete retenido
            const saldoDisponibleEl = document.getElementById('saldoDisponible');
            if (saldoDisponibleEl) {
                saldoDisponibleEl.textContent = this.wallet.saldo?.toLocaleString() || '0';
            }
        }
    }
    
    formatearComisionInfo(usuario) {
        const porcentaje = parseFloat(usuario.comision_porcentaje) || 0;
        const fija = parseFloat(usuario.comision_fija) || 0;
        
        if (porcentaje > 0 && fija > 0) return `${porcentaje}% + $${fija}`;
        if (porcentaje > 0) return `${porcentaje}%`;
        if (fija > 0) return `$${fija} fijo`;
        return 'No configurada';
    }
    
    calcularTotalMes() {
        const fechaActual = new Date();
        const mesActual = fechaActual.getMonth();
        const añoActual = fechaActual.getFullYear();
        
        return this.pedidos
            .filter(p => {
                if (p.estado !== 'entregada' || !p.fecha_entrega) return false;
                const fechaEntrega = new Date(p.fecha_entrega);
                return fechaEntrega.getMonth() === mesActual && fechaEntrega.getFullYear() === añoActual;
            })
            .reduce((total, p) => {
                const recaudo = parseFloat(p.recaudo) || 0;
                return total + this.calcularComision(recaudo);
            }, 0);
    }
    
    calcularComision(recaudo) {
        const usuario = this.sesionActual.usuario;
        const porcentaje = parseFloat(usuario.comision_porcentaje) || 0;
        const fija = parseFloat(usuario.comision_fija) || 0;
        return (recaudo * porcentaje / 100) + fija;
    }
    
    // ===== MÓDULO DE NOVEDADES =====
    actualizarNovedadesUI() {
        const btnFlotante = document.getElementById('btnNovedadesFlotante');
        const badgeFlotante = document.getElementById('badgeNovedadesFlotante');
        const novedadesListaModal = document.getElementById('novedadesListaModal');
        
        if (!btnFlotante) return;
        
        const cantidadNovedades = this.novedades.length;
        
        // Actualizar badge del botón flotante
        if (cantidadNovedades > 0) {
            badgeFlotante.textContent = cantidadNovedades;
            badgeFlotante.style.display = 'flex';
            btnFlotante.classList.remove('sin-novedades');
            btnFlotante.title = `${cantidadNovedades} novedad${cantidadNovedades > 1 ? 'es' : ''} pendiente${cantidadNovedades > 1 ? 's' : ''}`;
        } else {
            badgeFlotante.style.display = 'none';
            btnFlotante.classList.add('sin-novedades');
            btnFlotante.title = 'Sin novedades pendientes';
        }
        
        // Actualizar contenido del modal
        if (novedadesListaModal) {
            if (cantidadNovedades > 0) {
                novedadesListaModal.innerHTML = this.novedades.map(novedad => {
                    // Determinar color según estado (novedad = naranja, aplazada = morado)
                    const esAplazada = novedad.estado === 'aplazada';
                    const colorBorde = esAplazada ? '#9b59b6' : '#fd7e14';
                    const etiquetaEstado = esAplazada ? 
                        '<span style="background: #9b59b6; color: white; padding: 2px 8px; border-radius: 10px; font-size: 0.75em;">APLAZADA</span>' : 
                        '<span style="background: #fd7e14; color: white; padding: 2px 8px; border-radius: 10px; font-size: 0.75em;">NOVEDAD</span>';
                    
                    return `
                    <div class="novedad-card" data-pedido-id="${novedad.id}" style="border-left: 4px solid ${colorBorde};">
                        <div class="novedad-card-header">
                            <span class="novedad-guia">📦 ${novedad.guia || novedad.id}</span>
                            ${etiquetaEstado}
                            <span class="novedad-fecha">${this.formatearFecha(novedad.fecha_subida)}</span>
                        </div>
                        <div class="novedad-cliente">
                            <i class="fas fa-user"></i> ${novedad.cliente} - ${novedad.ciudad_nombre}
                        </div>
                        <div class="novedad-descripcion">
                            <strong><i class="fas fa-exclamation-triangle"></i> Novedad:</strong>
                            ${novedad.novedad_descripcion || 'Sin descripción de la novedad'}
                        </div>
                        <button class="btn-solucionar" data-pedido-id="${novedad.id}">
                            <i class="fas fa-check-circle"></i> Solucionar Novedad
                        </button>
                    </div>
                `}).join('');
            } else {
                novedadesListaModal.innerHTML = `
                    <div class="novedades-empty">
                        <i class="fas fa-check-circle"></i>
                        <h4>¡Sin novedades!</h4>
                        <p>No tienes pedidos con novedades pendientes</p>
                    </div>
                `;
            }
        }
    }
    
    abrirModalNovedades() {
        document.getElementById('modalNovedades').style.display = 'flex';
    }
    
    cerrarModalNovedades() {
        document.getElementById('modalNovedades').style.display = 'none';
    }
    
    mostrarModalSolucionar(pedidoId) {
        const novedad = this.novedades.find(n => n.id === pedidoId);
        if (!novedad) {
            this.mostrarError('No se encontró la novedad');
            return;
        }
        
        this.novedadActual = novedad;
        
        // Llenar información del modal
        document.getElementById('novedadDescripcionModal').textContent = 
            novedad.novedad_descripcion || 'Sin descripción de la novedad';
        document.getElementById('pedidoGuiaSolucionar').textContent = novedad.guia || novedad.id;
        document.getElementById('pedidoClienteSolucionar').textContent = 
            `${novedad.cliente} - ${novedad.celular || 'Sin teléfono'}`;
        
        // Limpiar textarea
        document.getElementById('solucionNovedad').value = '';
        
        // Mostrar modal
        document.getElementById('modalSolucionarNovedad').style.display = 'flex';
    }
    
    cerrarModalSolucionar() {
        document.getElementById('modalSolucionarNovedad').style.display = 'none';
        this.novedadActual = null;
    }
    
    async confirmarSolucion() {
        if (!this.novedadActual) return;
        
        const solucion = document.getElementById('solucionNovedad').value.trim();
        
        if (!solucion) {
            this.mostrarError('Debes escribir una solución');
            return;
        }
        
        const btnConfirmar = document.getElementById('btnConfirmarSolucionar');
        btnConfirmar.disabled = true;
        btnConfirmar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Procesando...';
        
        try {
            const response = await fetch(`http://localhost:3000/api/novedades/solucionar/${this.novedadActual.id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify({
                    solucion: solucion,
                    tienda_id: this.sesionActual.usuario.id
                })
            });
            
            const data = await response.json();
            
            if (response.ok) {
                this.mostrarExito('¡Novedad solucionada exitosamente!');
                this.cerrarModalSolucionar();
                
                // Recargar datos
                await this.cargarDatos();
                this.actualizarInterfaz();
            } else {
                this.mostrarError(data.error || 'Error al solucionar la novedad');
            }
        } catch (error) {
            console.error('❌ Error:', error);
            this.mostrarError('Error de conexión al servidor');
        } finally {
            btnConfirmar.disabled = false;
            btnConfirmar.innerHTML = '<i class="fas fa-check"></i> Marcar como Solucionado';
        }
    }
    
    llenarSelectCiudades() {
        // Llenar select de ciudades en filtros
        const filtroCiudad = document.getElementById('filtroCiudad');
        if (filtroCiudad) {
            filtroCiudad.innerHTML = '<option value="">Todas las ciudades</option>';
            this.ciudades.forEach(c => {
                const option = document.createElement('option');
                option.value = c.id;
                option.textContent = c.nombre;
                filtroCiudad.appendChild(option);
            });
        }
        
        // Llenar select de ciudades en modal
        const ciudadDestino = document.getElementById('ciudadDestino');
        if (ciudadDestino) {
            ciudadDestino.innerHTML = '<option value="">Seleccionar...</option>';
            this.ciudades.forEach(c => {
                const option = document.createElement('option');
                option.value = c.id;
                option.textContent = `${c.nombre} - $${c.valor_domicilio?.toLocaleString() || '0'}`;
                ciudadDestino.appendChild(option);
            });
        }
    }
    
    // ===== FILTROS =====
    aplicarFiltros() {
        this.pedidosFiltrados = this.pedidos.filter(pedido => {
            // Filtro de búsqueda
            if (this.filtros.busqueda) {
                const termino = this.filtros.busqueda;
                const coincide = 
                    pedido.cliente?.toLowerCase().includes(termino) ||
                    pedido.guia?.toLowerCase().includes(termino) ||
                    pedido.producto?.toLowerCase().includes(termino) ||
                    pedido.celular?.toLowerCase().includes(termino) ||
                    String(pedido.id).includes(termino);
                if (!coincide) return false;
            }
            
            // Filtro de estado
            if (this.filtros.estado) {
                const estadoPedido = pedido.estado?.toLowerCase() || '';
                if (this.filtros.estado === 'reparto') {
                    if (estadoPedido !== 'reparto' && estadoPedido !== 'en_ruta') return false;
                } else if (estadoPedido !== this.filtros.estado) {
                    return false;
                }
            }
            
            // Filtro de fecha
            if (this.filtros.fecha) {
                const fechaPedido = pedido.fecha_subida ? new Date(pedido.fecha_subida).toISOString().split('T')[0] : '';
                if (fechaPedido !== this.filtros.fecha) return false;
            }
            
            // Filtro de ciudad
            if (this.filtros.ciudad) {
                if (String(pedido.id_ciudad) !== String(this.filtros.ciudad)) return false;
            }
            
            return true;
        });
        
        // Ordenar por fecha más reciente
        this.pedidosFiltrados.sort((a, b) => new Date(b.fecha_subida) - new Date(a.fecha_subida));
        
        this.paginaActual = 1;
        this.renderizarTabla();
        this.actualizarPaginacion();
        this.actualizarContadorResultados();
    }
    
    filtrarPorEstado(estado) {
        // Actualizar select de estado
        const filtroEstado = document.getElementById('filtroEstado');
        if (filtroEstado) filtroEstado.value = estado;
        
        this.filtros.estado = estado;
        this.aplicarFiltros();
        
        // Resaltar tarjeta activa
        document.querySelectorAll('.stat-card').forEach(card => card.classList.remove('active'));
        if (estado) {
            const activeCard = document.querySelector(`.stat-card.${estado}`);
            if (activeCard) activeCard.classList.add('active');
        } else {
            const totalCard = document.querySelector('.stat-card.total');
            if (totalCard) totalCard.classList.add('active');
        }
    }
    
    limpiarFiltros() {
        this.filtros = { busqueda: '', estado: '', fecha: '', ciudad: '' };
        
        document.getElementById('filtroBusqueda').value = '';
        document.getElementById('filtroEstado').value = '';
        document.getElementById('filtroFecha').value = '';
        document.getElementById('filtroCiudad').value = '';
        
        document.querySelectorAll('.stat-card').forEach(card => card.classList.remove('active'));
        
        this.aplicarFiltros();
    }
    
    actualizarContadorResultados() {
        const contador = document.getElementById('contadorResultados');
        if (contador) {
            const filtrosActivos = Object.values(this.filtros).filter(v => v).length;
            if (filtrosActivos > 0) {
                contador.textContent = `Mostrando ${this.pedidosFiltrados.length} de ${this.pedidos.length} pedidos (${filtrosActivos} filtro${filtrosActivos > 1 ? 's' : ''} activo${filtrosActivos > 1 ? 's' : ''})`;
            } else {
                contador.textContent = `Mostrando todos los pedidos (${this.pedidos.length})`;
            }
        }
    }

    formatearEstadoAnulacion(estado) {
        switch (estado) {
            case 'pendiente':
                return 'Anulación pendiente';
            case 'aprobada':
                return 'Anulación aprobada';
            case 'rechazada':
                return 'Anulación rechazada';
            default:
                return 'Anulación';
        }
    }

    puedeSolicitarAnulacion(pedido) {
        const estado = (pedido.estado || '').toLowerCase();
        const anulacionEstado = (pedido.anulacion_estado || '').toLowerCase();
        const estadosNoAnulables = ['cancelado', 'devuelta', 'devolucion', 'entregada', 'pagado'];

        if (estadosNoAnulables.includes(estado)) {
            return false;
        }

        if (anulacionEstado === 'pendiente' || anulacionEstado === 'aprobada') {
            return false;
        }

        return true;
    }
    
    // ===== RENDERIZADO DE TABLA =====
    renderizarTabla() {
        const tbody = document.getElementById('pedidosTableBody');
        const cardsContainer = document.getElementById('cardsPedidosMobile');
        
        const inicio = (this.paginaActual - 1) * this.pedidosPorPagina;
        const fin = inicio + this.pedidosPorPagina;
        const pedidosPagina = this.pedidosFiltrados.slice(inicio, fin);
        
        // Renderizar tabla (desktop)
        if (tbody) {
            if (pedidosPagina.length === 0) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="9">
                            <div class="empty-state">
                                <div class="icon">📭</div>
                                <h4>No se encontraron pedidos</h4>
                                <p>Intenta ajustar los filtros de búsqueda</p>
                            </div>
                        </td>
                    </tr>
                `;
            } else {
                tbody.innerHTML = pedidosPagina.map(pedido => this.renderizarFilaPedido(pedido)).join('');
            }
        }
        
        // Renderizar cards (móvil)
        if (cardsContainer) {
            if (pedidosPagina.length === 0) {
                cardsContainer.innerHTML = `
                    <div class="card-mobile-empty">
                        <i class="fas fa-inbox"></i>
                        <p>No se encontraron pedidos</p>
                    </div>
                `;
            } else {
                cardsContainer.innerHTML = pedidosPagina.map(pedido => this.renderizarCardPedido(pedido)).join('');
            }
        }
    }
    
    renderizarFilaPedido(pedido) {
        const anulacionEstado = (pedido.anulacion_estado || '').toLowerCase();
        const puedeAnular = this.puedeSolicitarAnulacion(pedido);
        const anulacionBadge = anulacionEstado
            ? `<span class="anulacion-status ${anulacionEstado}"><i class="fas fa-info-circle"></i> ${this.formatearEstadoAnulacion(anulacionEstado)}</span>`
            : '';

        const botonAnulacion = puedeAnular
            ? `<button class="btn-solicitar-anulacion" data-pedido-id="${pedido.id}">
                    <i class="fas fa-ban"></i> Solicitar anulación
               </button>`
            : '';

        return `
        <tr>
            <td>
                <strong>#${pedido.id}</strong>
                ${pedido.guia ? `<br><small style="color: #667eea;">${pedido.guia}</small>` : ''}
            </td>
            <td>
                <div class="cliente-info">
                    <span class="cliente-nombre">${pedido.cliente || 'N/A'}</span>
                    <span class="cliente-celular">${pedido.celular || ''}</span>
                </div>
            </td>
            <td>
                <div style="max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${pedido.producto || ''}">
                    ${pedido.producto || 'N/A'}
                </div>
            </td>
            <td>${pedido.ciudad_nombre || 'N/A'}</td>
            <td>
                <div style="display: flex; flex-direction: column; gap: 2px;">
                    <span><strong>Recaudo:</strong> $${parseFloat(pedido.recaudo || 0).toLocaleString()}</span>
                    <span style="font-size: 0.8rem; color: #636e72;">Domi: $${parseFloat(pedido.valor_domicilio || 0).toLocaleString()}</span>
                    <span style="font-size: 0.85rem; color: #00b894; font-weight: bold;">A Pagar: $${parseFloat(pedido.total_pagar || (parseFloat(pedido.recaudo || 0) - parseFloat(pedido.valor_domicilio || 0))).toLocaleString()}</span>
                </div>
            </td>
            <td>
                <span class="estado-badge estado-${pedido.estado}">${this.formatearEstado(pedido.estado)}</span>
            </td>
            <td>${this.formatearFecha(pedido.fecha_subida)}</td>
            <td>${pedido.programacion ? this.formatearFecha(pedido.programacion) : '-'}</td>
            <td>
                <div class="acciones-pedido">
                    <button class="btn-ver-detalle" data-pedido-id="${pedido.id}">
                        <i class="fas fa-eye"></i> Ver
                    </button>
                    ${botonAnulacion}
                    ${anulacionBadge}
                </div>
            </td>
        </tr>
    `;
    }
    
    renderizarCardPedido(pedido) {
        // Debug temporal para ver datos
        console.log('📦 Datos pedido card:', {
            id: pedido.id,
            cliente: pedido.cliente,
            celular: pedido.celular,
            direccion: pedido.direccion,
            ciudad_nombre: pedido.ciudad_nombre,
            producto: pedido.producto
        });
        
        const recaudo = parseFloat(pedido.recaudo || 0);
        const domicilio = parseFloat(pedido.valor_domicilio || 0);
        const aPagar = parseFloat(pedido.total_pagar || (recaudo - domicilio));
        
        return `
        <div class="pedido-card-mobile estado-${pedido.estado}">
            <div class="card-mobile-header">
                <div class="card-mobile-guia">
                    #${pedido.guia || pedido.id}
                    <small>${pedido.guia ? pedido.guia : ''}</small>
                </div>
                <span class="estado-badge estado-${pedido.estado}">${this.formatearEstado(pedido.estado)}</span>
            </div>
            <div class="card-mobile-body">
                <div class="card-mobile-row">
                    <i class="fas fa-user"></i>
                    <span style="color: #1f2937 !important; display: inline !important;"><strong>${pedido.cliente || 'N/A'}</strong></span>
                </div>
                <div class="card-mobile-row">
                    <i class="fas fa-phone"></i>
                    <span style="color: #374151 !important; display: inline !important;">${pedido.celular || pedido.telefono || 'Sin teléfono'}</span>
                </div>
                <div class="card-mobile-row">
                    <i class="fas fa-map-marker-alt"></i>
                    <span style="color: #374151 !important; display: inline !important;">${pedido.direccion || 'Sin dirección'}</span>
                </div>
                <div class="card-mobile-row">
                    <i class="fas fa-city"></i>
                    <span style="color: #374151 !important; display: inline !important;">${pedido.ciudad_nombre || pedido.ciudad || 'N/A'}</span>
                </div>
                <div class="card-mobile-row">
                    <i class="fas fa-box"></i>
                    <span style="color: #374151 !important; display: inline !important;">${pedido.producto || 'Sin producto'}</span>
                </div>
                ${pedido.observaciones ? `
                <div class="card-mobile-row">
                    <i class="fas fa-comment"></i>
                    <span style="color: #374151 !important; display: inline !important;">${pedido.observaciones}</span>
                </div>
                ` : ''}
                <div class="card-mobile-valores">
                    <div class="card-mobile-valor recaudo">
                        <label>Recaudo</label>
                        <span>$${recaudo.toLocaleString()}</span>
                    </div>
                    <div class="card-mobile-valor domicilio">
                        <label>Domicilio</label>
                        <span>$${domicilio.toLocaleString()}</span>
                    </div>
                    <div class="card-mobile-valor pagar">
                        <label>A Pagar</label>
                        <span>$${aPagar.toLocaleString()}</span>
                    </div>
                </div>
            </div>
            <div class="card-mobile-footer">
                <button class="btn-ver-detalle" data-pedido-id="${pedido.id}">
                    <i class="fas fa-eye"></i> Ver Detalle
                </button>
            </div>
        </div>
    `;
    }
    
    // ===== PAGINACIÓN =====
    actualizarPaginacion() {
        const totalPaginas = Math.ceil(this.pedidosFiltrados.length / this.pedidosPorPagina);
        const inicio = ((this.paginaActual - 1) * this.pedidosPorPagina) + 1;
        const fin = Math.min(this.paginaActual * this.pedidosPorPagina, this.pedidosFiltrados.length);
        
        // Actualizar info
        const infoEl = document.getElementById('paginacionInfo');
        if (infoEl) {
            if (this.pedidosFiltrados.length === 0) {
                infoEl.textContent = 'No hay pedidos para mostrar';
            } else {
                infoEl.textContent = `Mostrando ${inicio}-${fin} de ${this.pedidosFiltrados.length} pedidos`;
            }
        }
        
        // Botones anterior/siguiente
        const btnAnterior = document.getElementById('btnPaginaAnterior');
        const btnSiguiente = document.getElementById('btnPaginaSiguiente');
        
        if (btnAnterior) btnAnterior.disabled = this.paginaActual <= 1;
        if (btnSiguiente) btnSiguiente.disabled = this.paginaActual >= totalPaginas;
        
        // Números de página
        const numerosContainer = document.getElementById('numerosPaginas');
        if (numerosContainer) {
            numerosContainer.innerHTML = '';
            
            const maxPaginas = 5;
            let inicioNum = Math.max(1, this.paginaActual - Math.floor(maxPaginas / 2));
            let finNum = Math.min(totalPaginas, inicioNum + maxPaginas - 1);
            
            if (finNum - inicioNum < maxPaginas - 1) {
                inicioNum = Math.max(1, finNum - maxPaginas + 1);
            }
            
            for (let i = inicioNum; i <= finNum; i++) {
                const btn = document.createElement('button');
                btn.className = `numero-pagina ${i === this.paginaActual ? 'active' : ''}`;
                btn.textContent = i;
                btn.onclick = () => this.irAPagina(i);
                numerosContainer.appendChild(btn);
            }
        }
    }
    
    paginaAnterior() {
        if (this.paginaActual > 1) {
            this.paginaActual--;
            this.renderizarTabla();
            this.actualizarPaginacion();
        }
    }
    
    paginaSiguiente() {
        const totalPaginas = Math.ceil(this.pedidosFiltrados.length / this.pedidosPorPagina);
        if (this.paginaActual < totalPaginas) {
            this.paginaActual++;
            this.renderizarTabla();
            this.actualizarPaginacion();
        }
    }
    
    irAPagina(num) {
        const totalPaginas = Math.ceil(this.pedidosFiltrados.length / this.pedidosPorPagina);
        if (num >= 1 && num <= totalPaginas) {
            this.paginaActual = num;
            this.renderizarTabla();
            this.actualizarPaginacion();
        }
    }
    
    cambiarRegistrosPorPagina(cantidad) {
        // Validar: mínimo 20, máximo 100
        cantidad = Math.max(20, Math.min(100, parseInt(cantidad) || 20));
        this.pedidosPorPagina = cantidad;
        localStorage.setItem('tiendaPedidosPorPagina', cantidad);
        this.paginaActual = 1;
        this.renderizarTabla();
        this.actualizarPaginacion();
        
        // Actualizar el selector
        const select = document.getElementById('selectRegistrosPorPagina');
        if (select) select.value = cantidad;
    }
    
    // ===== DETALLE DEL PEDIDO =====
    async verDetalle(id) {
        // Buscar pedido comparando tanto id como string
        let pedido = this.pedidos.find(p => String(p.id) === String(id));
        if (!pedido) {
            this.mostrarError('Pedido no encontrado');
            console.error('Pedido no encontrado con ID:', id, 'Pedidos disponibles:', this.pedidos.map(p => p.id));
            return;
        }
        
        const detalleContent = document.getElementById('detalleContent');
        if (!detalleContent) return;
        
        // Cargar pedido completo desde la BD para tener historial de estados y novedades
        try {
            const response = await fetch(`http://localhost:3000/api/pedidos/${pedido.id}`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            if (response.ok) {
                const pedidoBD = await response.json();
                // Actualizar el pedido con datos de BD
                pedido = { ...pedido, ...pedidoBD };
                console.log('📦 Pedido tienda cargado desde BD con historial:', pedido);
            }
        } catch (error) {
            console.warn('⚠️ No se pudieron cargar datos del pedido desde BD:', error);
        }

        // Usar novedades de BD si existen
        const novedadesBD = pedido.novedades_bd || [];
        
        // Construir novedades HTML
        let novedadesHTML = '';
        if (novedadesBD.length > 0) {
            novedadesHTML = `
                <div class="detalle-section">
                    <h4 style="color: #fd7e14;"><i class="fas fa-exclamation-triangle"></i> Historial de Novedades y Soluciones</h4>
                    <div class="novedades-timeline">
                        ${novedadesBD.map(n => `
                            <div class="novedad-item" style="background: ${n.solucion ? '#d4edda' : '#fff3cd'}; border-left: 4px solid ${n.solucion ? '#28a745' : '#ffc107'}; padding: 15px; border-radius: 8px; margin-bottom: 10px;">
                                <div class="novedad-titulo" style="color: ${n.solucion ? '#155724' : '#856404'}; font-weight: bold; margin-bottom: 8px;">
                                    <i class="fas fa-flag"></i> Novedad ${n.numero_novedad || 1}
                                    ${n.solucion ? '<span style="background: #28a745; color: white; padding: 2px 8px; border-radius: 10px; font-size: 0.75em; margin-left: 10px;">✓ SOLUCIONADA</span>' : '<span style="background: #ffc107; color: #856404; padding: 2px 8px; border-radius: 10px; font-size: 0.75em; margin-left: 10px;">⏳ PENDIENTE</span>'}
                                </div>
                                <div class="novedad-texto" style="margin-bottom: 5px;"><strong>📌 Novedad:</strong> ${n.novedad}</div>
                                <small style="color: #666;"><i class="fas fa-clock"></i> Registrada: ${n.fecha ? this.formatearFechaCompleta(n.fecha) : (n.fecha_novedad ? this.formatearFechaCompleta(n.fecha_novedad) : 'Sin fecha')}</small>
                                ${n.solucion ? `
                                    <div style="margin-top: 12px; padding-top: 12px; border-top: 1px dashed ${n.solucion ? '#28a745' : '#ffc107'};">
                                        <div class="solucion-texto" style="color: #155724;"><strong>✅ Solución:</strong> ${n.solucion}</div>
                                        <small style="color: #666;"><i class="fas fa-check-circle"></i> Solucionada: ${n.fecha_solucion ? this.formatearFechaCompleta(n.fecha_solucion) : 'Sin fecha'}</small>
                                    </div>
                                ` : ''}
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }
        
        // Construir historial de estados HTML
        let historialHTML = '';
        if (pedido.historial_estados && pedido.historial_estados.length > 0) {
            const historialFiltrado = this.filtrarHistorialEstados(pedido.historial_estados);
            historialHTML = `
                <div class="detalle-section">
                    <h4><i class="fas fa-history"></i> Historial de Estados</h4>
                    <div style="background: #f8f9fa; padding: 15px; border-radius: 8px;">
                        ${historialFiltrado.slice().reverse().map((h, idx) => `
                            <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 0; ${idx > 0 ? 'border-top: 1px solid #dee2e6;' : ''}">
                                <div>
                                    <span class="estado-badge estado-${h.estado_nuevo}">${this.formatearEstado(h.estado_nuevo)}</span>
                                    <small style="margin-left: 10px; color: #666;">por ${h.usuario || 'Sistema'}</small>
                                </div>
                                <small style="color: #666;"><i class="fas fa-calendar-alt"></i> ${this.formatearFechaCompleta(h.fecha)}</small>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }
        
        detalleContent.innerHTML = `
            <div class="detalle-section">
                <h4><i class="fas fa-clipboard-list"></i> Información del Pedido</h4>
                <div class="detalle-grid">
                    <div class="detalle-item">
                        <span class="detalle-label">ID Pedido</span>
                        <div class="detalle-value">#${pedido.id}</div>
                    </div>
                    <div class="detalle-item">
                        <span class="detalle-label">Guía</span>
                        <div class="detalle-value">${pedido.guia || 'Sin asignar'}</div>
                    </div>
                    <div class="detalle-item">
                        <span class="detalle-label">Estado</span>
                        <div class="detalle-value">
                            <span class="estado-badge estado-${pedido.estado}">${this.formatearEstado(pedido.estado)}</span>
                        </div>
                    </div>
                    <div class="detalle-item">
                        <span class="detalle-label">Fecha de Creación</span>
                        <div class="detalle-value">${this.formatearFechaCompleta(pedido.fecha_subida)}</div>
                    </div>
                    ${pedido.fecha_cambio_estado ? `
                    <div class="detalle-item">
                        <span class="detalle-label">Último Cambio</span>
                        <div class="detalle-value">${this.formatearFechaCompleta(pedido.fecha_cambio_estado)}</div>
                    </div>
                    ` : ''}
                    ${pedido.fecha_reparto ? `
                    <div class="detalle-item">
                        <span class="detalle-label">Fecha de Reparto</span>
                        <div class="detalle-value">${this.formatearFechaCompleta(pedido.fecha_reparto)}</div>
                    </div>
                    ` : ''}
                    ${pedido.fecha_entrega ? `
                    <div class="detalle-item">
                        <span class="detalle-label">Fecha de Entrega</span>
                        <div class="detalle-value">${this.formatearFechaCompleta(pedido.fecha_entrega)}</div>
                    </div>
                    ` : ''}
                    ${pedido.programacion ? `
                    <div class="detalle-item">
                        <span class="detalle-label">Programación</span>
                        <div class="detalle-value">${this.formatearFecha(pedido.programacion)}</div>
                    </div>
                    ` : ''}
                </div>
            </div>
            
            <div class="detalle-section">
                <h4><i class="fas fa-user"></i> Información del Cliente</h4>
                <div class="detalle-grid">
                    <div class="detalle-item">
                        <span class="detalle-label">Nombre</span>
                        <div class="detalle-value">${pedido.cliente || 'N/A'}</div>
                    </div>
                    <div class="detalle-item">
                        <span class="detalle-label">Celular</span>
                        <div class="detalle-value">${pedido.celular || 'N/A'}</div>
                    </div>
                    <div class="detalle-item full-width">
                        <span class="detalle-label">Dirección</span>
                        <div class="detalle-value">${pedido.direccion || 'N/A'}</div>
                    </div>
                    <div class="detalle-item">
                        <span class="detalle-label">Ciudad</span>
                        <div class="detalle-value">${pedido.ciudad_nombre || 'N/A'}</div>
                    </div>
                </div>
            </div>
            
            <div class="detalle-section">
                <h4><i class="fas fa-box"></i> Producto y Valores</h4>
                <div class="detalle-grid">
                    <div class="detalle-item full-width">
                        <span class="detalle-label">Producto</span>
                        <div class="detalle-value">${pedido.producto || 'N/A'}</div>
                    </div>
                    <div class="detalle-item">
                        <span class="detalle-label">Valor Recaudo</span>
                        <div class="detalle-value" style="color: #27ae60; font-weight: 600;">$${parseFloat(pedido.recaudo || 0).toLocaleString()}</div>
                    </div>
                    <div class="detalle-item">
                        <span class="detalle-label">Valor Domicilio</span>
                        <div class="detalle-value">$${parseFloat(pedido.valor_domicilio || 0).toLocaleString()}</div>
                    </div>
                    <div class="detalle-item">
                        <span class="detalle-label">Total a Pagar</span>
                        <div class="detalle-value" style="color: #667eea; font-weight: 600;">$${parseFloat(pedido.total_pagar || 0).toLocaleString()}</div>
                    </div>
                </div>
            </div>
            
            ${novedadesHTML}
            
            ${historialHTML}
            
            ${pedido.observaciones ? `
            <div class="detalle-section">
                <h4><i class="fas fa-sticky-note"></i> Observaciones</h4>
                <div class="detalle-value">${pedido.observaciones}</div>
            </div>
            ` : ''}
        `;
        
        document.getElementById('modalDetalle').style.display = 'block';
    }
    
    cerrarModalDetalle() {
        document.getElementById('modalDetalle').style.display = 'none';
    }
    
    // ===== NUEVO PEDIDO =====
    mostrarModalNuevoPedido() {
        console.log('📝 Ejecutando mostrarModalNuevoPedido...');
        const modal = document.getElementById('modalNuevoPedido');
        if (modal) {
            modal.style.display = 'block';
            this.llenarSelectCiudades();
            this.cargarProductosParaPedido();
            this.productosSeleccionadosPedido = {}; // Reiniciar selección
            this.actualizarResumenProductos();
            console.log('✅ Modal mostrado');
        } else {
            console.error('❌ No se encontró el modal modalNuevoPedido');
        }
    }
    
    cerrarModalNuevoPedido() {
        console.log('📝 Cerrando modal nuevo pedido...');
        const modal = document.getElementById('modalNuevoPedido');
        const form = document.getElementById('formNuevoPedido');
        if (modal) modal.style.display = 'none';
        if (form) form.reset();
        this.productosSeleccionadosPedido = {};
        this.actualizarResumenProductos();
    }
    
    async cargarProductosParaPedido() {
        const container = document.getElementById('productosDisponiblesPedido');
        if (!container) return;
        
        container.innerHTML = '<div class="productos-pedido-loading"><i class="fas fa-spinner fa-spin"></i> Cargando productos...</div>';
        
        try {
            const response = await fetch('http://localhost:3000/api/productos', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (!response.ok) throw new Error('Error cargando productos');
            
            const productos = await response.json();
            this.productosDisponibles = productos;
            
            if (productos.length === 0) {
                container.innerHTML = `
                    <div class="productos-pedido-empty">
                        <i class="fas fa-box-open"></i>
                        <p>No tienes productos creados</p>
                        <small>Puedes crear productos en el módulo de Productos</small>
                    </div>
                `;
                return;
            }
            
            container.innerHTML = productos.map(p => this.renderProductoPedidoItem(p)).join('');
            
            // Agregar event listeners
            container.querySelectorAll('.producto-pedido-item').forEach(item => {
                const id = item.dataset.productoId;
                const btnMas = item.querySelector('.btn-mas');
                const btnMenos = item.querySelector('.btn-menos');
                const inputCantidad = item.querySelector('.cantidad-producto');
                
                btnMas?.addEventListener('click', () => this.cambiarCantidadProductoPedido(id, 1));
                btnMenos?.addEventListener('click', () => this.cambiarCantidadProductoPedido(id, -1));
                inputCantidad?.addEventListener('change', (e) => {
                    const cantidad = parseInt(e.target.value) || 0;
                    this.setCantidadProductoPedido(id, cantidad);
                });
            });
            
        } catch (error) {
            console.error('Error cargando productos para pedido:', error);
            container.innerHTML = '<div class="productos-pedido-empty"><i class="fas fa-exclamation-triangle"></i><p>Error cargando productos</p></div>';
        }
    }
    
    renderProductoPedidoItem(producto) {
        const fotoUrl = producto.foto_url ? `http://localhost:3000${producto.foto_url}` : '';
        const cantidad = this.productosSeleccionadosPedido?.[producto.id]?.cantidad || 0;
        
        return `
            <div class="producto-pedido-item" data-producto-id="${producto.id}">
                <div class="producto-pedido-img">
                    ${fotoUrl ? `<img src="${fotoUrl}" alt="${producto.nombre}">` : '<i class="fas fa-box"></i>'}
                </div>
                <div class="producto-pedido-info">
                    <div class="producto-pedido-nombre">${producto.nombre}</div>
                    <div class="producto-pedido-precio">$${this.formatearNumero(producto.precio_cliente)}</div>
                </div>
                <div class="producto-pedido-cantidad">
                    <button type="button" class="btn-menos">−</button>
                    <input type="number" class="cantidad-producto" value="${cantidad}" min="0" max="999">
                    <button type="button" class="btn-mas">+</button>
                </div>
            </div>
        `;
    }
    
    cambiarCantidadProductoPedido(productoId, delta) {
        const currentQty = this.productosSeleccionadosPedido?.[productoId]?.cantidad || 0;
        const newQty = Math.max(0, currentQty + delta);
        this.setCantidadProductoPedido(productoId, newQty);
    }
    
    setCantidadProductoPedido(productoId, cantidad) {
        if (!this.productosSeleccionadosPedido) this.productosSeleccionadosPedido = {};
        
        const producto = this.productosDisponibles?.find(p => p.id == productoId);
        if (!producto) return;
        
        if (cantidad > 0) {
            this.productosSeleccionadosPedido[productoId] = {
                id: producto.id,
                nombre: producto.nombre,
                precio: producto.precio_cliente,
                cantidad: cantidad
            };
        } else {
            delete this.productosSeleccionadosPedido[productoId];
        }
        
        // Actualizar input visual
        const input = document.querySelector(`.producto-pedido-item[data-producto-id="${productoId}"] .cantidad-producto`);
        if (input) input.value = cantidad;
        
        this.actualizarResumenProductos();
        this.actualizarDescripcionProductos();
    }
    
    actualizarResumenProductos() {
        const resumen = document.getElementById('resumenProductosSeleccionados');
        const lista = document.getElementById('listaProductosSeleccionados');
        const totalSpan = document.getElementById('totalProductosValor');
        
        if (!resumen || !lista || !totalSpan) return;
        
        const productos = Object.values(this.productosSeleccionadosPedido || {});
        
        if (productos.length === 0) {
            resumen.style.display = 'none';
            return;
        }
        
        resumen.style.display = 'block';
        
        let total = 0;
        lista.innerHTML = productos.map(p => {
            const subtotal = p.precio * p.cantidad;
            total += subtotal;
            return `
                <div class="resumen-lista-item">
                    <span>${p.cantidad}x ${p.nombre}</span>
                    <span>$${this.formatearNumero(subtotal)}</span>
                </div>
            `;
        }).join('');
        
        totalSpan.textContent = `$${this.formatearNumero(total)}`;
        
        // Actualizar valor a recaudar si está vacío
        const valorRecaudo = document.getElementById('valorRecaudo');
        if (valorRecaudo && (!valorRecaudo.value || valorRecaudo.value === '0')) {
            valorRecaudo.value = total;
        }
    }
    
    actualizarDescripcionProductos() {
        const productos = Object.values(this.productosSeleccionadosPedido || {});
        if (productos.length === 0) return;
        
        const descripcion = productos.map(p => `${p.cantidad}x ${p.nombre}`).join(', ');
        const descInput = document.getElementById('descripcionProducto');
        if (descInput) {
            descInput.value = descripcion;
        }
    }

    async crearPedido(event) {
        event.preventDefault();
        
        // Obtener el nombre de la ciudad seleccionada
        const ciudadSelect = document.getElementById('ciudadDestino');
        const ciudadId = parseInt(ciudadSelect.value);
        const ciudadEncontrada = this.ciudades.find(c => c.id === ciudadId);
        
        if (!ciudadEncontrada) {
            this.mostrarError('Por favor selecciona una ciudad válida');
            return;
        }
        
        const valorRecaudoInput = document.getElementById('valorRecaudo').value;
        const recaudoNum = parseFloat(valorRecaudoInput) || 0;
        
        // Preparar productos seleccionados para el pedido
        const productosParaPedido = Object.values(this.productosSeleccionadosPedido || {}).map(p => ({
            producto_id: p.id,
            cantidad: p.cantidad,
            precio_unitario: p.precio
        }));
        
        // Validar que haya al menos un producto seleccionado
        if (productosParaPedido.length === 0) {
            this.mostrarError('Debes seleccionar al menos un producto');
            return;
        }
        
        const pedidoData = {
            cliente: document.getElementById('clienteNombre').value.trim(),
            celular: document.getElementById('clienteCelular').value.trim(),
            direccion: document.getElementById('direccionEntrega').value.trim(),
            ciudad: ciudadEncontrada.nombre, // Enviar nombre de ciudad para generar guía
            producto: document.getElementById('descripcionProducto').value.trim(),
            recaudo: recaudoNum,
            observaciones: document.getElementById('observaciones').value.trim(),
            tienda_id: this.sesionActual.usuario.id,
            productos: productosParaPedido // Agregar productos al pedido
        };
        
        // Validar campos obligatorios (recaudo puede ser 0)
        if (!pedidoData.cliente || !pedidoData.celular || !pedidoData.direccion || 
            !pedidoData.ciudad || !pedidoData.producto) {
            this.mostrarError('Por favor completa todos los campos obligatorios');
            return;
        }
        
        // Validar que recaudo no sea negativo
        if (pedidoData.recaudo < 0) {
            this.mostrarError('El valor a recaudar no puede ser negativo');
            return;
        }
        
        // Si es pedido sin recaudo, mostrar confirmación
        if (pedidoData.recaudo === 0) {
            const valorFlete = ciudadEncontrada.valor_domicilio || 0;
            const confirmar = confirm(
                `⚠️ PEDIDO SIN RECAUDO\n\n` +
                `El flete de $${valorFlete.toLocaleString()} se descontará de tu wallet.\n\n` +
                `¿Deseas continuar?`
            );
            if (!confirmar) return;
        }
        
        try {
            const response = await fetch('http://localhost:3000/api/pedidos', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify(pedidoData)
            });
            
            if (response.ok) {
                const nuevoPedido = await response.json();
                console.log('✅ Pedido creado:', nuevoPedido);
                
                let mensaje = `¡Pedido creado! Guía: ${nuevoPedido.guia}`;
                if (nuevoPedido.flete_retenido) {
                    mensaje += ` | Flete retenido: $${nuevoPedido.monto_flete_retenido?.toLocaleString() || 0}`;
                }
                
                this.mostrarExito(mensaje);
                this.cerrarModalNuevoPedido();
                
                await this.cargarDatos();
                this.actualizarInterfaz();
                
            } else {
                const error = await response.json();
                console.error('❌ Error creando pedido:', error);
                
                // Manejar error de saldo insuficiente
                if (error.codigo === 'SALDO_INSUFICIENTE') {
                    this.mostrarError(
                        `Saldo insuficiente para pedido sin recaudo.\n\n` +
                        `Flete requerido: $${error.flete_requerido?.toLocaleString() || 0}\n` +
                        `Tu saldo disponible: $${error.saldo_disponible?.toLocaleString() || 0}\n` +
                        `(Saldo retenido en otros pedidos: $${error.saldo_retenido?.toLocaleString() || 0})`
                    );
                } else {
                    this.mostrarError(error.error || 'Error creando el pedido');
                }
            }
            
        } catch (error) {
            console.error('❌ Error en petición:', error);
            this.mostrarError('Error de conexión al crear el pedido');
        }
    }
    
    // ===== UTILIDADES =====
    formatearEstado(estado) {
        const estados = {
            'gestionada': 'Gestionada',
            'pendiente': 'Pendiente',
            'en_ruta': 'En Ruta',
            'entregada': 'Entregada',
            'aplazada': 'Aplazada',
            'devuelta': 'Devuelta',
            'devolucion': 'Devolución',
            'cancelado': 'Cancelado',
            'reparto': 'En Reparto',
            'novedad': 'Con Novedad',
            'pagado': 'Pagado',
            'solucionado': 'Solucionado'
        };
        return estados[estado] || estado;
    }
    
    formatearFecha(fecha) {
        if (!fecha) return '-';
        return new Date(fecha).toLocaleDateString('es-CO');
    }
    
    formatearFechaCompleta(fecha) {
        if (!fecha) return '-';
        return new Date(fecha).toLocaleString('es-CO', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    filtrarHistorialEstados(historial) {
        if (!Array.isArray(historial)) return [];

        const normalizarFecha = (fecha) => {
            if (!fecha) return NaN;
            if (typeof fecha === 'string' && fecha.includes(' ') && !fecha.includes('T')) {
                return new Date(fecha.replace(' ', 'T')).getTime();
            }
            const fechaObj = new Date(fecha);
            return isNaN(fechaObj.getTime()) ? NaN : fechaObj.getTime();
        };

        const resultado = [];
        const ventanaMs = 2 * 60 * 1000; // 2 minutos

        const aplazadas = historial
            .filter(h => h.estado_nuevo === 'aplazada')
            .map(h => ({
                ...h,
                _ts: normalizarFecha(h.fecha),
                _usuario: h.usuario || ''
            }))
            .filter(h => !isNaN(h._ts));

        historial.forEach((item) => {
            if (item.estado_nuevo === 'novedad') {
                const ts = normalizarFecha(item.fecha);
                const usuario = item.usuario || '';
                const hayAplazadaCercana = aplazadas.some(a => {
                    if (usuario && a._usuario && usuario !== a._usuario) return false;
                    return Math.abs(a._ts - ts) <= ventanaMs;
                });

                if (hayAplazadaCercana) {
                    return;
                }
            }

            resultado.push(item);
        });

        return resultado;
    }
    
    async actualizarDatos() {
        this.mostrarExito('Actualizando datos...');
        await this.cargarDatos();
        this.actualizarInterfaz();
        this.mostrarExito('¡Datos actualizados!');
    }
    
    mostrarError(mensaje) {
        const toast = document.createElement('div');
        toast.style.cssText = `
            position: fixed; top: 20px; right: 20px;
            background: linear-gradient(135deg, #e74c3c, #c0392b);
            color: white; padding: 15px 25px;
            border-radius: 12px; z-index: 10000;
            box-shadow: 0 5px 20px rgba(0,0,0,0.3);
            animation: slideIn 0.3s ease;
            display: flex; align-items: center; gap: 10px;
        `;
        toast.innerHTML = `<i class="fas fa-exclamation-circle"></i> ${mensaje}`;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 4000);
    }
    
    mostrarExito(mensaje) {
        const toast = document.createElement('div');
        toast.style.cssText = `
            position: fixed; top: 20px; right: 20px;
            background: linear-gradient(135deg, #27ae60, #2ecc71);
            color: white; padding: 15px 25px;
            border-radius: 12px; z-index: 10000;
            box-shadow: 0 5px 20px rgba(0,0,0,0.3);
            animation: slideIn 0.3s ease;
            display: flex; align-items: center; gap: 10px;
        `;
        toast.innerHTML = `<i class="fas fa-check-circle"></i> ${mensaje}`;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 3000);
    }
    
    // ===================================
    // ===== FUNCIONES DE IMPORTAR =======
    // ===================================
    
    mostrarModalImportar() {
        const modal = document.getElementById('modalImportar');
        if (modal) {
            modal.style.display = 'flex';
            // Reset modal
            this.archivoImportacion = null;
            this.datosImportacion = [];
            this.erroresImportacion = [];
            document.getElementById('archivoSeleccionadoInfo')?.classList.remove('visible');
            document.getElementById('previewImportacion')?.classList.remove('visible');
            const archivoInput = document.getElementById('archivoImportarTienda');
            if (archivoInput) archivoInput.value = '';
        }
    }
    
    cerrarModalImportar() {
        const modal = document.getElementById('modalImportar');
        if (modal) modal.style.display = 'none';
    }
    
    procesarArchivoImportacion(file) {
        if (!file.name.match(/\.(xlsx|xls|csv)$/i)) {
            this.mostrarError('Por favor selecciona un archivo Excel (.xlsx o .xls) o CSV');
            return;
        }
        
        // Mostrar nombre de archivo
        const infoBox = document.getElementById('archivoSeleccionadoInfo');
        const nombreArchivo = document.getElementById('nombreArchivoSeleccionado');
        if (infoBox && nombreArchivo) {
            nombreArchivo.textContent = file.name;
            infoBox.classList.add('visible');
        }
        
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                await this.cargarCatalogoImportacion();

                const esCsv = /\.csv$/i.test(file.name);
                let workbook;
                if (esCsv) {
                    const text = e.target.result;
                    workbook = XLSX.read(text, { type: 'string' });
                } else {
                    const data = new Uint8Array(e.target.result);
                    workbook = XLSX.read(data, { type: 'array' });
                }

                const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
                const jsonData = XLSX.utils.sheet_to_json(firstSheet);
                
                // Validar máximo 50 pedidos
                if (jsonData.length > 50) {
                    this.mostrarError(`El archivo tiene ${jsonData.length} pedidos. El máximo permitido es 50.`);
                    return;
                }
                
                // Validar y normalizar datos
                const { pedidosValidos, errores } = this.validarDatosImportacion(jsonData);
                this.erroresImportacion = errores;
                
                if (pedidosValidos.length === 0) {
                    this.mostrarError('No se encontraron pedidos válidos en el archivo.');
                    return;
                }

                if (errores.length > 0) {
                    const detalles = errores.slice(0, 20).join('\n');
                    const mensaje = errores.length > 20
                        ? `${detalles}\n\n...y ${errores.length - 20} mas`
                        : detalles;
                    alert(`Pedidos con error (no se importaran):\n\n${mensaje}`);
                }
                
                this.datosImportacion = pedidosValidos;
                this.mostrarPreviewImportacion(pedidosValidos);
                
            } catch (error) {
                console.error('Error procesando archivo:', error);
                this.mostrarError('Error al procesar el archivo Excel');
            }
        };
        if (/\.csv$/i.test(file.name)) {
            reader.readAsText(file);
        } else {
            reader.readAsArrayBuffer(file);
        }
    }
    
    validarDatosImportacion(data) {
        const pedidosValidos = [];
        const errores = [];
        
        data.forEach((row, index) => {
            const productoIdRaw = row.producto_id || row.Producto_ID || row.productoId || row.ProductoId || row.id_producto || row.Id_Producto || '';
            const cantidadRaw = row.cantidad || row.Cantidad || row.qty || row.Qty || row.cant || row.Cant || 1;
            const productoId = parseInt(productoIdRaw);
            const cantidad = parseInt(cantidadRaw) || 0;
            const productosComboRaw = row.productos_combo || row.Productos_Combo || row.combo || row.Combo || '';

            const productosMap = new Map();
            if (Number.isInteger(productoId) && cantidad > 0) {
                productosMap.set(productoId, cantidad);
            }

            if (productosComboRaw) {
                const partes = String(productosComboRaw).split(',');
                partes.forEach((parte) => {
                    const [idStr, qtyStr] = String(parte).split(':').map(s => s.trim());
                    const id = parseInt(idStr);
                    const qty = parseInt(qtyStr || '1');
                    if (Number.isInteger(id) && qty > 0) {
                        const acumulado = productosMap.get(id) || 0;
                        productosMap.set(id, acumulado + qty);
                    }
                });
            }

            const productos = Array.from(productosMap.entries()).map(([id, qty]) => ({
                producto_id: id,
                cantidad: qty
            }));

            // Mapear columnas (flexible con varios nombres posibles)
            const pedido = {
                destinatario: row.cliente || row.Cliente || row.destinatario || row.Destinatario || row.nombre || row.Nombre || '',
                telefono: String(row.celular || row.Celular || row.telefono || row.Telefono || row.tel || ''),
                direccion: row.direccion || row.Direccion || row.dir || row.Dir || '',
                ciudad: row.ciudad || row.Ciudad || '',
                barrio: row.barrio || row.Barrio || '',
                valor_recaudo: parseFloat(row.valor_recaudo || row.Valor_Recaudo || row.valor || row.Valor || row.recaudo || row.Recaudo || 0),
                producto_text: row.producto || row.Producto || '',
                observaciones: row.observaciones || row.Observaciones || row.obs || '',
                productos
            };
            
            // Validar campos requeridos
            const fila = index + 2;
            if (!pedido.destinatario || !pedido.telefono || !pedido.direccion || !pedido.ciudad) {
                errores.push(`Fila ${fila}: faltan datos obligatorios (cliente, celular, direccion o ciudad).`);
                return;
            }

            if (!Number.isInteger(productoId) || cantidad <= 0) {
                errores.push(`Fila ${fila}: producto_id y cantidad son obligatorios.`);
                return;
            }

            if (pedido.productos.length === 0) {
                errores.push(`Fila ${fila}: no hay productos validos.`);
                return;
            }

            const ciudadKey = this.normalizarTextoImport(pedido.ciudad);
            const ciudadInfo = this.catalogoImportacion?.ciudades?.get(ciudadKey);
            if (!ciudadInfo?.bodega_id) {
                errores.push(`Fila ${fila}: ciudad sin bodega valida (${pedido.ciudad}).`);
                return;
            }

            const bodegaId = ciudadInfo.bodega_id;
            for (const item of pedido.productos) {
                const productoInfo = this.catalogoImportacion?.productos?.get(item.producto_id);
                if (!productoInfo || productoInfo.activo === false) {
                    errores.push(`Fila ${fila}: producto_id ${item.producto_id} no existe o esta inactivo.`);
                    return;
                }

                const stockBodega = (productoInfo.stock_bodegas || [])
                    .find(b => parseInt(b.bodega_id) === parseInt(bodegaId));
                const stockDisponible = stockBodega ? parseInt(stockBodega.cantidad) || 0 : 0;
                if (stockDisponible < item.cantidad) {
                    errores.push(`Fila ${fila}: stock insuficiente para producto_id ${item.producto_id} en bodega de ${pedido.ciudad}. Disponible: ${stockDisponible}.`);
                    return;
                }
            }

            pedidosValidos.push(pedido);
        });
        
        return { pedidosValidos, errores };
    }

    normalizarTextoImport(texto) {
        return String(texto || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();
    }

    async cargarCatalogoImportacion() {
        if (this.catalogoImportacion && this.catalogoImportacion.expira > Date.now()) {
            return;
        }

        const token = localStorage.getItem('token');
        const headers = { 'Authorization': `Bearer ${token}` };

        const [resProductos, resCiudades] = await Promise.all([
            fetch('http://localhost:3000/api/productos', { headers }),
            fetch('http://localhost:3000/api/ciudades?tipoUsuario=tienda')
        ]);

        if (!resProductos.ok) {
            throw new Error('No se pudieron cargar productos para validar el archivo');
        }
        if (!resCiudades.ok) {
            throw new Error('No se pudieron cargar ciudades para validar el archivo');
        }

        const productos = await resProductos.json();
        const ciudades = await resCiudades.json();

        const productosMap = new Map();
        productos.forEach(p => productosMap.set(parseInt(p.id), p));

        const ciudadesMap = new Map();
        ciudades.forEach(c => {
            const key = this.normalizarTextoImport(c.nombre);
            ciudadesMap.set(key, c);
        });

        this.catalogoImportacion = {
            productos: productosMap,
            ciudades: ciudadesMap,
            expira: Date.now() + 5 * 60 * 1000
        };
    }
    
    mostrarPreviewImportacion(pedidos) {
        const preview = document.getElementById('previewImportacion');
        const contador = document.getElementById('cantidadPedidosImportar');
        const container = document.getElementById('tablaPreviewContainer');
        
        if (!preview || !container) return;
        
        contador.textContent = pedidos.length;
        
        let html = `
            <table class="tabla-preview">
                <thead>
                    <tr>
                        <th>#</th>
                        <th>Destinatario</th>
                        <th>Teléfono</th>
                        <th>Ciudad</th>
                        <th>Dirección</th>
                        <th>Productos</th>
                        <th>Valor</th>
                    </tr>
                </thead>
                <tbody>
        `;
        
        pedidos.forEach((p, i) => {
            const productosTexto = (p.productos || [])
                .map(item => `${item.producto_id}x${item.cantidad}`)
                .join(', ');
            html += `
                <tr>
                    <td>${i + 1}</td>
                    <td>${p.destinatario}</td>
                    <td>${p.telefono}</td>
                    <td>${p.ciudad}</td>
                    <td>${p.direccion.substring(0, 30)}${p.direccion.length > 30 ? '...' : ''}</td>
                    <td>${productosTexto || '-'}</td>
                    <td>$${p.valor_recaudo.toLocaleString()}</td>
                </tr>
            `;
        });
        
        html += '</tbody></table>';
        container.innerHTML = html;
        preview.classList.add('visible');
        
        // Habilitar botón de importar
        const btnEjecutar = document.getElementById('btnEjecutarImportacion');
        if (btnEjecutar) {
            btnEjecutar.disabled = false;
        }
    }
    
    async ejecutarImportacion() {
        if (!this.datosImportacion || this.datosImportacion.length === 0) {
            this.mostrarError('No hay pedidos para importar');
            return;
        }
        
        const btnEjecutar = document.getElementById('btnEjecutarImportacion');
        if (btnEjecutar) {
            btnEjecutar.disabled = true;
            btnEjecutar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Importando...';
        }
        
        let exitos = 0;
        let errores = 0;
        let detallesErrores = []; // Para guardar detalles de errores
        
        for (const pedido of this.datosImportacion) {
            try {
                // Ya no generamos ID ni guía - el backend lo hace automáticamente
                const productoTexto = pedido.producto_text || (pedido.productos || [])
                    .map(item => `${item.producto_id}x${item.cantidad}`)
                    .join(', ');

                const datosPedido = {
                    cliente: pedido.destinatario,
                    celular: pedido.telefono,
                    direccion: pedido.direccion + (pedido.barrio ? ` - ${pedido.barrio}` : ''),
                    producto: productoTexto || 'Importación masiva',
                    ciudad: pedido.ciudad,
                    recaudo: pedido.valor_recaudo,
                    observaciones: pedido.observaciones || 'Importación masiva desde tienda',
                    tienda_id: this.sesionActual.usuario.id,
                    productos: pedido.productos
                };
                
                const response = await fetch('http://localhost:3000/api/pedidos', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${localStorage.getItem('token')}`
                    },
                    body: JSON.stringify(datosPedido)
                });
                
                if (response.ok) {
                    exitos++;
                } else {
                    errores++;
                    const errorData = await response.json();
                    const errorMsg = errorData.error || 'Error desconocido';
                    detallesErrores.push(`• ${pedido.destinatario} (${pedido.ciudad}): ${errorMsg}`);
                    console.error('Error creando pedido:', errorMsg);
                }
                
                // Pequeña pausa para evitar conflictos
                await new Promise(resolve => setTimeout(resolve, 50));
                
            } catch (error) {
                errores++;
                detallesErrores.push(`• ${pedido.destinatario}: Error de conexión`);
                console.error('Error en importación:', error);
            }
        }
        
        if (btnEjecutar) {
            btnEjecutar.disabled = false;
            btnEjecutar.innerHTML = '<i class="fas fa-upload"></i> Ejecutar Importación';
        }
        
        this.cerrarModalImportar();
        
        if (exitos > 0) {
            this.mostrarExito(`✅ ${exitos} pedido(s) importado(s) correctamente`);
            await this.actualizarDatos();
        }
        
        if (errores > 0) {
            // Mostrar detalles de los errores
            const mensajeError = `⚠️ ${errores} pedido(s) con error:\n\n${detallesErrores.join('\n')}`;
            alert(mensajeError);
            this.mostrarError(`⚠️ ${errores} pedido(s) con error`);
        }
    }

    descargarPlantillaImportar() {
        const ejemplos = [
            {
                cliente: 'Juan Pérez',
                celular: '3001234567',
                direccion: 'Cra 50 #45-32',
                ciudad: 'Medellín',
                valor_recaudo: 50000,
                producto_id: 12,
                cantidad: 2,
                productos_combo: '',
                observaciones: 'Llamar antes'
            },
            {
                cliente: 'Ana Gómez',
                celular: '3017654321',
                direccion: 'Calle 10 #20-15',
                ciudad: 'Bogotá',
                valor_recaudo: 75000,
                producto_id: 7,
                cantidad: 1,
                productos_combo: '3:1',
                observaciones: 'Combo promocional'
            }
        ];

        const ws = XLSX.utils.json_to_sheet(ejemplos, {
            header: [
                'cliente',
                'celular',
                'direccion',
                'ciudad',
                'valor_recaudo',
                'producto_id',
                'cantidad',
                'productos_combo',
                'observaciones'
            ]
        });
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Plantilla');

        ws['!cols'] = [
            { wch: 20 },
            { wch: 14 },
            { wch: 28 },
            { wch: 14 },
            { wch: 14 },
            { wch: 12 },
            { wch: 10 },
            { wch: 18 },
            { wch: 28 }
        ];

        const fecha = new Date().toISOString().split('T')[0];
        const nombreArchivo = `plantilla_pedidos_${fecha}.xlsx`;
        XLSX.writeFile(wb, nombreArchivo);
    }
    
    // ===================================
    // ===== FUNCIONES DE EXPORTAR =======
    // ===================================
    
    mostrarModalExportar() {
        const modal = document.getElementById('modalExportar');
        if (modal) {
            modal.style.display = 'flex';
            this.actualizarContadorExportacion();
        }
    }
    
    cerrarModalExportar() {
        const modal = document.getElementById('modalExportar');
        if (modal) modal.style.display = 'none';
    }
    
    actualizarContadorExportacion() {
        const checkboxes = document.querySelectorAll('#estadosExportarCheckboxes input[type="checkbox"]:checked');
        const estadosSeleccionados = Array.from(checkboxes).map(cb => cb.value.toLowerCase());
        const fechaFiltro = document.getElementById('fechaExportacionTienda')?.value;
        
        let pedidosFiltrados = this.pedidos;
        
        // Filtrar por estados
        if (estadosSeleccionados.length > 0) {
            pedidosFiltrados = pedidosFiltrados.filter(p => 
                estadosSeleccionados.includes(p.estado?.toLowerCase())
            );
        }
        
        // Filtrar por fecha si está seleccionada
        if (fechaFiltro) {
            pedidosFiltrados = pedidosFiltrados.filter(p => {
                const fechaPedido = p.fecha_creacion?.split('T')[0] || p.created_at?.split('T')[0];
                return fechaPedido === fechaFiltro;
            });
        }
        
        const contador = document.getElementById('contadorExportar');
        if (contador) {
            contador.textContent = pedidosFiltrados.length;
        }
        
        return pedidosFiltrados;
    }
    
    ejecutarExportacion() {
        const pedidosAExportar = this.actualizarContadorExportacion();
        
        if (pedidosAExportar.length === 0) {
            this.mostrarError('No hay pedidos para exportar con los filtros seleccionados');
            return;
        }
        
        // Preparar datos para Excel con todos los campos
        const datosExcel = pedidosAExportar.map(p => ({
            'Guía': p.guia || p.id,
            'Fecha': this.formatearFecha(p.fecha_subida || p.created_at),
            'Destinatario': p.cliente || '',
            'Teléfono': p.celular || '',
            'Ciudad': p.ciudad_nombre || '',
            'Dirección': p.direccion || '',
            'Producto': p.producto || '',
            'Recaudo': parseFloat(p.recaudo || 0),
            'Valor Domicilio': parseFloat(p.valor_domicilio || 0),
            'Total a Pagar': parseFloat(p.total_pagar || (parseFloat(p.recaudo || 0) - parseFloat(p.valor_domicilio || 0))),
            'Estado': this.formatearEstado(p.estado) || 'gestionada',
            'Programación': p.programacion ? this.formatearFecha(p.programacion) : '',
            'Observaciones': p.observaciones || ''
        }));
        
        // Crear libro de Excel
        const ws = XLSX.utils.json_to_sheet(datosExcel);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Pedidos');
        
        // Ajustar anchos de columna
        ws['!cols'] = [
            { wch: 12 }, // Guía
            { wch: 12 }, // Fecha
            { wch: 25 }, // Destinatario
            { wch: 15 }, // Teléfono
            { wch: 15 }, // Ciudad
            { wch: 35 }, // Dirección
            { wch: 30 }, // Producto
            { wch: 12 }, // Recaudo
            { wch: 14 }, // Valor Domicilio
            { wch: 14 }, // Total a Pagar
            { wch: 12 }, // Estado
            { wch: 12 }, // Programación
            { wch: 30 }  // Observaciones
        ];
        
        // Generar nombre de archivo
        const fecha = new Date().toISOString().split('T')[0];
        const nombreArchivo = `pedidos_${this.sesionActual.usuario.nombre_comercial?.replace(/\s+/g, '_') || 'tienda'}_${fecha}.xlsx`;
        
        // Descargar
        XLSX.writeFile(wb, nombreArchivo);
        
        this.cerrarModalExportar();
        this.mostrarExito(`✅ ${pedidosAExportar.length} pedidos exportados correctamente`);
    }
    
    // ===== MODAL WALLET / HISTORIAL =====
    async abrirModalWallet() {
        const modal = document.getElementById('modalWallet');
        if (modal) {
            modal.style.display = 'block';
            await this.cargarMovimientosWallet();
        }
    }
    
    cerrarModalWallet() {
        const modal = document.getElementById('modalWallet');
        if (modal) modal.style.display = 'none';
    }
    
    async cargarMovimientosWallet() {
        try {
            const response = await fetch(`http://localhost:3000/api/wallet/tienda/${this.sesionActual.usuario.id}`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (!response.ok) throw new Error('Error cargando wallet');
            
            const data = await response.json();
            this.walletData = data;
            this.walletMovimientos = data.movimientos || [];
            
            // Actualizar resumen - Saldos
            const saldoTotal = data.saldo || 0;
            const saldoRetenido = data.saldo_retenido || 0;
            const saldoDisponible = data.saldo_disponible || (saldoTotal - saldoRetenido);
            const pedidosRetenidos = data.pedidos_con_flete_retenido || 0;
            
            document.getElementById('walletSaldoDisponible').textContent = this.formatMoney(saldoDisponible);
            document.getElementById('walletSaldoRetenido').textContent = this.formatMoney(saldoRetenido);
            document.getElementById('walletSaldoTotal').textContent = this.formatMoney(saldoTotal);
            document.getElementById('walletPedidosRetenidos').textContent = `${pedidosRetenidos} pedido${pedidosRetenidos !== 1 ? 's' : ''} sin recaudo`;
            
            // Mostrar/ocultar aviso de saldo retenido
            const avisoRetenido = document.getElementById('avisoSaldoRetenido');
            if (avisoRetenido) {
                avisoRetenido.style.display = saldoRetenido > 0 ? 'block' : 'none';
            }
            
            document.getElementById('walletTotalIngresos').textContent = this.formatMoney(data.resumen_mes?.ingresos || 0);
            document.getElementById('walletTotalSalidas').textContent = this.formatMoney(data.resumen_mes?.salidas || 0);
            document.getElementById('walletTotalMovimientos').textContent = this.walletMovimientos.length;
            
            this.renderizarTablaWallet(this.walletMovimientos);
            
        } catch (error) {
            console.error('❌ Error cargando movimientos wallet:', error);
            this.mostrarError('Error al cargar el historial de movimientos');
        }
    }
    
    renderizarTablaWallet(movimientos) {
        const tbody = document.getElementById('walletTablaBody');
        if (!tbody) return;
        
        if (!movimientos || movimientos.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" class="wallet-empty">
                        <i class="fas fa-receipt"></i>
                        <p>No hay movimientos registrados</p>
                    </td>
                </tr>
            `;
            return;
        }
        
        tbody.innerHTML = movimientos.map(mov => {
            const fecha = new Date(mov.fecha);
            const fechaStr = fecha.toLocaleDateString('es-CO', { 
                day: '2-digit', month: '2-digit', year: 'numeric' 
            });
            const horaStr = fecha.toLocaleTimeString('es-CO', { 
                hour: '2-digit', minute: '2-digit' 
            });
            
            const esIngreso = mov.tipo === 'ingreso';
            const esRetencion = mov.tipo === 'retencion';
            const esLiberacion = mov.tipo === 'liberacion';
            let montoClass = esIngreso ? 'monto-positivo' : 'monto-negativo';
            let montoSigno = esIngreso ? '+' : '-';
            
            // Para retención y liberación, mostrar diferente
            if (esRetencion) {
                montoClass = 'monto-retenido';
                montoSigno = '🔒';
            } else if (esLiberacion) {
                montoClass = 'monto-liberado';
                montoSigno = '🔓';
            }
            
            const badgeClass = esRetencion ? 'retencion' : (esLiberacion ? 'liberacion' : mov.tipo);
            
            return `
                <tr>
                    <td>
                        <div style="font-weight: 500;">${fechaStr}</div>
                        <div style="font-size: 0.8rem; color: #64748b;">${horaStr}</div>
                    </td>
                    <td>
                        <span class="badge-tipo ${badgeClass}">${mov.tipo}</span>
                    </td>
                    <td style="font-weight: 500;">${mov.motivo || '-'}</td>
                    <td style="color: #64748b; font-size: 0.85rem;">${mov.descripcion || '-'}</td>
                    <td style="text-align: right;" class="${montoClass}">
                        ${montoSigno}${esRetencion || esLiberacion ? '' : ''}${this.formatMoney(mov.monto)}
                    </td>
                    <td style="text-align: right; font-weight: 500;">
                        ${this.formatMoney(mov.saldo_nuevo)}
                    </td>
                </tr>
            `;
        }).join('');
    }
    
    filtrarMovimientosWallet() {
        if (!this.walletMovimientos) return;
        
        const fechaDesde = document.getElementById('walletFechaDesde').value;
        const fechaHasta = document.getElementById('walletFechaHasta').value;
        const tipoFiltro = document.getElementById('walletFiltroTipo').value;
        
        let filtrados = [...this.walletMovimientos];
        
        if (fechaDesde) {
            const desde = new Date(fechaDesde);
            desde.setHours(0, 0, 0, 0);
            filtrados = filtrados.filter(m => new Date(m.fecha) >= desde);
        }
        
        if (fechaHasta) {
            const hasta = new Date(fechaHasta);
            hasta.setHours(23, 59, 59, 999);
            filtrados = filtrados.filter(m => new Date(m.fecha) <= hasta);
        }
        
        if (tipoFiltro) {
            filtrados = filtrados.filter(m => m.tipo === tipoFiltro);
        }
        
        this.renderizarTablaWallet(filtrados);
    }
    
    exportarWalletExcel() {
        if (!this.walletMovimientos || this.walletMovimientos.length === 0) {
            this.mostrarError('No hay movimientos para exportar');
            return;
        }
        
        // Obtener movimientos filtrados actuales
        const fechaDesde = document.getElementById('walletFechaDesde').value;
        const fechaHasta = document.getElementById('walletFechaHasta').value;
        const tipoFiltro = document.getElementById('walletFiltroTipo').value;
        
        let movimientos = [...this.walletMovimientos];
        
        if (fechaDesde) {
            const desde = new Date(fechaDesde);
            desde.setHours(0, 0, 0, 0);
            movimientos = movimientos.filter(m => new Date(m.fecha) >= desde);
        }
        
        if (fechaHasta) {
            const hasta = new Date(fechaHasta);
            hasta.setHours(23, 59, 59, 999);
            movimientos = movimientos.filter(m => new Date(m.fecha) <= hasta);
        }
        
        if (tipoFiltro) {
            movimientos = movimientos.filter(m => m.tipo === tipoFiltro);
        }
        
        // Crear datos para Excel
        const datos = movimientos.map(mov => {
            const fecha = new Date(mov.fecha);
            return {
                'Fecha': fecha.toLocaleDateString('es-CO'),
                'Hora': fecha.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }),
                'Tipo': mov.tipo === 'ingreso' ? 'INGRESO' : 'SALIDA',
                'Motivo': mov.motivo || '',
                'Descripción': mov.descripcion || '',
                'Monto': parseFloat(mov.monto) || 0,
                'Saldo Anterior': parseFloat(mov.saldo_anterior) || 0,
                'Saldo Nuevo': parseFloat(mov.saldo_nuevo) || 0
            };
        });
        
        // Agregar fila de resumen
        const totalIngresos = movimientos.filter(m => m.tipo === 'ingreso').reduce((sum, m) => sum + parseFloat(m.monto || 0), 0);
        const totalSalidas = movimientos.filter(m => m.tipo === 'salida').reduce((sum, m) => sum + parseFloat(m.monto || 0), 0);
        
        datos.push({});
        datos.push({
            'Fecha': 'RESUMEN',
            'Hora': '',
            'Tipo': '',
            'Motivo': 'Total Ingresos:',
            'Descripción': '',
            'Monto': totalIngresos,
            'Saldo Anterior': '',
            'Saldo Nuevo': ''
        });
        datos.push({
            'Fecha': '',
            'Hora': '',
            'Tipo': '',
            'Motivo': 'Total Salidas:',
            'Descripción': '',
            'Monto': totalSalidas,
            'Saldo Anterior': '',
            'Saldo Nuevo': ''
        });
        datos.push({
            'Fecha': '',
            'Hora': '',
            'Tipo': '',
            'Motivo': 'Saldo Final:',
            'Descripción': '',
            'Monto': this.walletData?.saldo || 0,
            'Saldo Anterior': '',
            'Saldo Nuevo': ''
        });
        
        // Crear libro de Excel
        const ws = XLSX.utils.json_to_sheet(datos);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Movimientos Wallet');
        
        // Ajustar anchos de columna
        ws['!cols'] = [
            { wch: 12 }, // Fecha
            { wch: 8 },  // Hora
            { wch: 10 }, // Tipo
            { wch: 25 }, // Motivo
            { wch: 35 }, // Descripción
            { wch: 15 }, // Monto
            { wch: 15 }, // Saldo Anterior
            { wch: 15 }  // Saldo Nuevo
        ];
        
        // Descargar
        const fechaExport = new Date().toISOString().split('T')[0];
        const nombreArchivo = `wallet_${this.sesionActual.usuario.nombre_comercial?.replace(/\s+/g, '_') || 'tienda'}_${fechaExport}.xlsx`;
        
        XLSX.writeFile(wb, nombreArchivo);
        this.mostrarExito('✅ Historial exportado correctamente');
    }
    
    formatMoney(valor) {
        return `$${(parseFloat(valor) || 0).toLocaleString('es-CO')}`;
    }
    
    // ===== SISTEMA DE RETIROS =====
    
    configurarEventosRetiro() {
        // Botón abrir modal
        const btnSolicitarRetiro = document.getElementById('btnSolicitarRetiro');
        if (btnSolicitarRetiro) {
            btnSolicitarRetiro.addEventListener('click', () => this.abrirModalRetiro());
        }
        
        // Cerrar modal
        const cerrarRetiroModal = document.getElementById('cerrarRetiroModal');
        if (cerrarRetiroModal) {
            cerrarRetiroModal.addEventListener('click', () => this.cerrarModalRetiro());
        }
        
        // Tabs del modal
        const tabs = document.querySelectorAll('.retiro-tab');
        tabs.forEach(tab => {
            tab.addEventListener('click', () => this.cambiarTabRetiro(tab.dataset.tab));
        });
        
        // Formulario solicitar retiro
        const formSolicitarRetiro = document.getElementById('formSolicitarRetiro');
        if (formSolicitarRetiro) {
            formSolicitarRetiro.addEventListener('submit', (e) => this.solicitarRetiro(e));
        }
        
        // Link agregar cuenta
        const linkAgregarCuenta = document.getElementById('linkAgregarCuenta');
        if (linkAgregarCuenta) {
            linkAgregarCuenta.addEventListener('click', (e) => {
                e.preventDefault();
                this.cambiarTabRetiro('cuentas');
                this.mostrarFormNuevaCuenta();
            });
        }
        
        // Botón nueva cuenta
        const btnNuevaCuenta = document.getElementById('btnNuevaCuenta');
        if (btnNuevaCuenta) {
            btnNuevaCuenta.addEventListener('click', () => this.mostrarFormNuevaCuenta());
        }
        
        // Formulario nueva cuenta
        const formNuevaCuenta = document.getElementById('formNuevaCuenta');
        if (formNuevaCuenta) {
            formNuevaCuenta.addEventListener('submit', (e) => this.guardarCuentaBancaria(e));
        }
        
        // Cancelar nueva cuenta
        const btnCancelarCuenta = document.getElementById('btnCancelarCuenta');
        if (btnCancelarCuenta) {
            btnCancelarCuenta.addEventListener('click', () => this.ocultarFormNuevaCuenta());
        }
        
        console.log('✅ Eventos de retiro configurados');
    }
    
    async abrirModalRetiro() {
        const modal = document.getElementById('retiroModal');
        if (modal) {
            modal.style.display = 'flex';
            modal.classList.add('modal');
            
            // Cargar datos
            await this.cargarSaldoDisponible();
            await this.cargarCuentasBancarias();
            await this.cargarHistorialRetiros();
            
            // Mostrar tab de solicitar por defecto
            this.cambiarTabRetiro('solicitar');
        }
    }
    
    cerrarModalRetiro() {
        const modal = document.getElementById('retiroModal');
        if (modal) {
            modal.style.display = 'none';
        }
    }
    
    cambiarTabRetiro(tabId) {
        // Actualizar tabs activos
        document.querySelectorAll('.retiro-tab').forEach(tab => {
            tab.classList.toggle('active', tab.dataset.tab === tabId);
        });
        
        // Mostrar contenido correspondiente
        document.querySelectorAll('.retiro-tab-content').forEach(content => {
            content.classList.remove('active');
        });
        
        const contenido = document.getElementById(`tab${tabId.charAt(0).toUpperCase() + tabId.slice(1)}`);
        if (contenido) {
            contenido.classList.add('active');
        }
    }
    
    async cargarSaldoDisponible() {
        try {
            const tiendaId = this.sesionActual.usuario.id;
            const response = await fetch(`http://localhost:3000/api/retiros/saldo-disponible/${tiendaId}`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (response.ok) {
                const data = await response.json();
                
                // Actualizar en modal
                document.getElementById('retiroSaldoActual').textContent = this.formatMoney(data.saldo_actual);
                document.getElementById('retiroSaldoPendiente').textContent = this.formatMoney(data.retiros_pendientes);
                document.getElementById('retiroSaldoDisponible').textContent = this.formatMoney(data.saldo_disponible);
                
                // 🔒 Mostrar flete retenido si existe
                const filaFleteRetenido = document.getElementById('filaFleteRetenido');
                const retiroFleteRetenido = document.getElementById('retiroFleteRetenido');
                if (filaFleteRetenido && retiroFleteRetenido) {
                    if (data.flete_retenido > 0) {
                        filaFleteRetenido.style.display = 'flex';
                        retiroFleteRetenido.textContent = this.formatMoney(data.flete_retenido);
                        retiroFleteRetenido.title = `${data.pedidos_con_flete_retenido || 0} pedido(s) sin recaudo`;
                    } else {
                        filaFleteRetenido.style.display = 'none';
                    }
                }
                
                // Actualizar en wallet card
                document.getElementById('saldoDisponible').textContent = (data.saldo_disponible || 0).toLocaleString('es-CO');
                document.getElementById('retirosPendientes').textContent = (data.retiros_pendientes || 0).toLocaleString('es-CO');
                
                // Guardar para validación
                this.saldoDisponible = data.saldo_disponible;
                this.aplica4x1000 = data.aplica_4x1000 || false;
                this.retirosHoy = data.retiros_hoy || 0;
                this.retiroGratisDisponible = data.retiro_gratis_disponible;
                
                // Mostrar info de retiro gratis
                this.actualizarInfoRetiroGratis();
                
                // Configurar evento para calcular comisiones en tiempo real
                const inputValor = document.getElementById('valorRetiro');
                if (inputValor && !inputValor.hasAttribute('data-comision-listener')) {
                    inputValor.setAttribute('data-comision-listener', 'true');
                    inputValor.addEventListener('input', () => this.calcularComisionesPreview());
                }
            }
        } catch (error) {
            console.error('Error cargando saldo disponible:', error);
        }
    }
    
    actualizarInfoRetiroGratis() {
        const infoDiv = document.getElementById('infoRetiroGratis');
        const textoSpan = document.getElementById('textoInfoRetiro');
        
        if (!infoDiv || !textoSpan) return;
        
        if (this.retiroGratisDisponible) {
            infoDiv.style.display = 'flex';
            infoDiv.classList.remove('warning');
            textoSpan.textContent = 'Tienes 1 retiro gratis hoy sin comisión extra';
        } else {
            infoDiv.style.display = 'flex';
            infoDiv.classList.add('warning');
            textoSpan.textContent = 'Ya usaste tu retiro gratis hoy. El siguiente tendrá $3.000 de comisión adicional';
        }
    }
    
    async calcularComisionesPreview() {
        const valor = parseFloat(document.getElementById('valorRetiro').value) || 0;
        const desgloseDiv = document.getElementById('desgloseComisiones');
        
        if (valor <= 0) {
            desgloseDiv.style.display = 'none';
            return;
        }
        
        try {
            const response = await fetch('http://localhost:3000/api/retiros/calcular-comisiones', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify({
                    tienda_id: this.sesionActual.usuario.id,
                    valor: valor
                })
            });
            
            if (response.ok) {
                const data = await response.json();
                this.mostrarDesgloseComisiones(data);
            }
        } catch (error) {
            console.error('Error calculando comisiones:', error);
        }
    }
    
    mostrarDesgloseComisiones(data) {
        const desgloseDiv = document.getElementById('desgloseComisiones');
        desgloseDiv.style.display = 'block';
        
        // Valor solicitado
        document.getElementById('comisionValorSolicitado').textContent = this.formatMoney(data.valor_solicitado);
        
        // Comisión bajo monto
        const filaComisionBajo = document.getElementById('filaComisionBajo');
        if (data.comision_bajo_monto > 0) {
            filaComisionBajo.style.display = 'flex';
            document.getElementById('comisionBajoMonto').textContent = `-${this.formatMoney(data.comision_bajo_monto)}`;
        } else {
            filaComisionBajo.style.display = 'none';
        }
        
        // Comisión 4x1000
        const filaComision4x1000 = document.getElementById('filaComision4x1000');
        if (data.comision_4x1000 > 0) {
            filaComision4x1000.style.display = 'flex';
            document.getElementById('comision4x1000').textContent = `-${this.formatMoney(data.comision_4x1000)}`;
        } else {
            filaComision4x1000.style.display = 'none';
        }
        
        // Comisión retiro extra
        const filaComisionExtra = document.getElementById('filaComisionExtra');
        if (data.comision_retiro_extra > 0) {
            filaComisionExtra.style.display = 'flex';
            document.getElementById('comisionRetiroExtra').textContent = `-${this.formatMoney(data.comision_retiro_extra)}`;
        } else {
            filaComisionExtra.style.display = 'none';
        }
        
        // Total comisiones
        const filaTotalComisiones = document.getElementById('filaTotalComisiones');
        if (data.total_comisiones > 0) {
            filaTotalComisiones.style.display = 'flex';
            document.getElementById('totalComisiones').textContent = `-${this.formatMoney(data.total_comisiones)}`;
        } else {
            filaTotalComisiones.style.display = 'none';
        }
        
        // Valor neto
        document.getElementById('comisionValorNeto').innerHTML = `<strong>${this.formatMoney(data.valor_a_recibir)}</strong>`;
    }
    
    async cargarCuentasBancarias() {
        try {
            const tiendaId = this.sesionActual.usuario.id;
            const response = await fetch(`http://localhost:3000/api/retiros/cuentas/${tiendaId}`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (response.ok) {
                this.cuentasBancarias = await response.json();
                this.renderizarCuentasBancarias();
                this.actualizarSelectCuentas();
            }
        } catch (error) {
            console.error('Error cargando cuentas bancarias:', error);
        }
    }
    
    renderizarCuentasBancarias() {
        const lista = document.getElementById('listaCuentasBancarias');
        if (!lista) return;
        
        if (!this.cuentasBancarias || this.cuentasBancarias.length === 0) {
            lista.innerHTML = '<p class="sin-cuentas"><i class="fas fa-university"></i> No tienes cuentas bancarias registradas</p>';
            return;
        }
        
        lista.innerHTML = this.cuentasBancarias.map(cuenta => `
            <div class="cuenta-item">
                <div class="cuenta-info">
                    <h4><i class="fas fa-university"></i> ${cuenta.banco}</h4>
                    <p><strong>N° Cuenta:</strong> ${cuenta.numero_cuenta}</p>
                    <p><span class="tipo-cuenta">${cuenta.tipo_cuenta}</span></p>
                    <p><strong>Titular:</strong> ${cuenta.titular} - CC: ${cuenta.cedula_titular}</p>
                </div>
                <button class="btn-eliminar-cuenta" data-cuenta-id="${cuenta.id}" title="Eliminar cuenta">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        `).join('');
        
        // Eventos eliminar
        lista.querySelectorAll('.btn-eliminar-cuenta').forEach(btn => {
            btn.addEventListener('click', () => this.eliminarCuentaBancaria(btn.dataset.cuentaId));
        });
    }
    
    actualizarSelectCuentas() {
        const select = document.getElementById('selectCuentaRetiro');
        if (!select) return;
        
        select.innerHTML = '<option value="">Seleccionar cuenta...</option>';
        
        if (this.cuentasBancarias && this.cuentasBancarias.length > 0) {
            this.cuentasBancarias.forEach(cuenta => {
                select.innerHTML += `<option value="${cuenta.id}">${cuenta.banco} - ${cuenta.numero_cuenta} (${cuenta.tipo_cuenta})</option>`;
            });
        }
    }
    
    mostrarFormNuevaCuenta() {
        const form = document.getElementById('formNuevaCuentaContainer');
        if (form) {
            form.style.display = 'block';
            form.scrollIntoView({ behavior: 'smooth' });
        }
    }
    
    ocultarFormNuevaCuenta() {
        const form = document.getElementById('formNuevaCuentaContainer');
        if (form) {
            form.style.display = 'none';
            document.getElementById('formNuevaCuenta').reset();
        }
    }
    
    async guardarCuentaBancaria(e) {
        e.preventDefault();
        
        const datos = {
            tienda_id: this.sesionActual.usuario.id,
            banco: document.getElementById('bancoNuevo').value,
            tipo_cuenta: document.getElementById('tipoCuentaNueva').value,
            numero_cuenta: document.getElementById('numeroCuentaNueva').value,
            titular: document.getElementById('titularCuenta').value,
            cedula_titular: document.getElementById('cedulaTitular').value
        };
        
        try {
            const response = await fetch('http://localhost:3000/api/retiros/cuentas', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify(datos)
            });
            
            if (response.ok) {
                this.mostrarExito('✅ Cuenta bancaria guardada');
                this.ocultarFormNuevaCuenta();
                await this.cargarCuentasBancarias();
            } else {
                const error = await response.json();
                this.mostrarError(error.error || 'Error al guardar cuenta');
            }
        } catch (error) {
            console.error('Error:', error);
            this.mostrarError('Error de conexión');
        }
    }
    
    async eliminarCuentaBancaria(cuentaId) {
        if (!confirm('¿Estás seguro de eliminar esta cuenta bancaria?')) return;
        
        try {
            const response = await fetch(`http://localhost:3000/api/retiros/cuentas/${cuentaId}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (response.ok) {
                this.mostrarExito('Cuenta eliminada');
                await this.cargarCuentasBancarias();
            } else {
                const error = await response.json();
                this.mostrarError(error.error || 'Error al eliminar cuenta');
            }
        } catch (error) {
            console.error('Error:', error);
            this.mostrarError('Error de conexión');
        }
    }
    
    async solicitarRetiro(e) {
        e.preventDefault();
        
        const cuentaId = document.getElementById('selectCuentaRetiro').value;
        const valor = parseFloat(document.getElementById('valorRetiro').value);
        
        if (!cuentaId) {
            this.mostrarError('Selecciona una cuenta bancaria');
            return;
        }
        
        if (!valor || valor < 1000) {
            this.mostrarError('El valor mínimo de retiro es $1.000');
            return;
        }
        
        if (valor > this.saldoDisponible) {
            this.mostrarError(`Saldo insuficiente. Disponible: ${this.formatMoney(this.saldoDisponible)}`);
            return;
        }
        
        try {
            const response = await fetch('http://localhost:3000/api/retiros/solicitar', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify({
                    tienda_id: this.sesionActual.usuario.id,
                    cuenta_bancaria_id: cuentaId,
                    valor: valor
                })
            });
            
            if (response.ok) {
                const data = await response.json();
                const desglose = data.desglose;
                
                let mensaje = '✅ Solicitud de retiro enviada.';
                if (desglose && desglose.total_comisiones > 0) {
                    mensaje += `\n\nComisiones: ${this.formatMoney(desglose.total_comisiones)}`;
                    mensaje += `\nRecibirás: ${this.formatMoney(desglose.valor_a_recibir)}`;
                }
                mensaje += '\n\nPendiente de aprobación.';
                
                this.mostrarExito(mensaje);
                document.getElementById('formSolicitarRetiro').reset();
                document.getElementById('desgloseComisiones').style.display = 'none';
                await this.cargarSaldoDisponible();
                await this.cargarHistorialRetiros();
                this.cambiarTabRetiro('historial');
            } else {
                const error = await response.json();
                this.mostrarError(error.error || 'Error al solicitar retiro');
            }
        } catch (error) {
            console.error('Error:', error);
            this.mostrarError('Error de conexión');
        }
    }
    
    async cargarHistorialRetiros() {
        try {
            const response = await fetch('http://localhost:3000/api/retiros', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (response.ok) {
                this.historialRetiros = await response.json();
                console.log('📋 Historial de retiros cargado:', this.historialRetiros.length, 'retiros');
                this.renderizarHistorialRetiros();
            }
        } catch (error) {
            console.error('Error cargando historial:', error);
        }
    }
    
    renderizarHistorialRetiros() {
        const container = document.getElementById('historialRetiros');
        if (!container) return;
        
        if (!this.historialRetiros || this.historialRetiros.length === 0) {
            container.innerHTML = '<p class="sin-retiros"><i class="fas fa-inbox"></i> No tienes retiros registrados</p>';
            return;
        }
        
        container.innerHTML = this.historialRetiros.map(retiro => {
            const fecha = new Date(retiro.fecha_solicitud).toLocaleDateString('es-CO', {
                year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
            });
            
            const totalComisiones = parseFloat(retiro.total_comisiones) || 0;
            const valorNeto = parseFloat(retiro.valor_neto) || parseFloat(retiro.valor);
            
            // Verificar si tiene soportes
            const tieneSoportes = retiro.soportes_count && parseInt(retiro.soportes_count) > 0;
            
            console.log(`📦 Retiro #${retiro.id}: estado=${retiro.estado}, soportes_count=${retiro.soportes_count}, tieneSoportes=${tieneSoportes}`);
            
            return `
                <div class="retiro-item">
                    <div class="retiro-item-header">
                        <span class="retiro-valor">${this.formatMoney(retiro.valor)}</span>
                        <span class="retiro-estado ${retiro.estado}">${retiro.estado.toUpperCase()}</span>
                    </div>
                    <div class="retiro-item-detalles">
                        <p><strong>Cuenta:</strong> ${retiro.banco} - ${retiro.numero_cuenta}</p>
                        ${totalComisiones > 0 ? `<p><strong>Comisiones:</strong> <span style="color:#dc2626">-${this.formatMoney(totalComisiones)}</span></p>` : ''}
                        ${totalComisiones > 0 ? `<p><strong>Valor neto:</strong> <span style="color:#16a34a">${this.formatMoney(valorNeto)}</span></p>` : ''}
                        <p><strong>Fecha solicitud:</strong> ${fecha}</p>
                        ${retiro.observaciones ? `<p><strong>Observaciones:</strong> ${retiro.observaciones}</p>` : ''}
                        ${retiro.estado === 'aprobado' && tieneSoportes ? `
                            <button onclick="console.log('🖱️ Click en ver soportes retiro #${retiro.id}'); tiendaManager.verSoportesRetiro(${retiro.id})" style="
                                background: linear-gradient(135deg, #10b981 0%, #059669 100%);
                                color: white;
                                border: none;
                                padding: 12px 22px;
                                border-radius: 12px;
                                cursor: pointer;
                                font-size: 0.95rem;
                                font-weight: 600;
                                display: inline-flex;
                                align-items: center;
                                gap: 10px;
                                margin-top: 15px;
                                box-shadow: 0 4px 15px rgba(16, 185, 129, 0.4);
                                transition: all 0.3s ease;
                            " onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 20px rgba(16, 185, 129, 0.5)'" onmouseout="this.style.transform=''; this.style.boxShadow='0 4px 15px rgba(16, 185, 129, 0.4)'">
                                <i class="fas fa-file-image" style="font-size: 1.1rem;"></i> Ver Comprobantes (${retiro.soportes_count})
                            </button>
                        ` : ''}
                    </div>
                </div>
            `;
        }).join('');
    }
    
    // Ver soportes de un retiro aprobado
    async verSoportesRetiro(retiroId) {
        console.log('📎 Intentando ver soportes del retiro:', retiroId);
        try {
            const token = localStorage.getItem('token');
            console.log('🔑 Token disponible:', !!token);
            
            const response = await fetch(`http://localhost:3000/api/retiros/${retiroId}/soportes`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            
            console.log('📡 Response status:', response.status);
            
            if (response.ok) {
                const soportes = await response.json();
                console.log('📁 Soportes recibidos:', soportes.length, soportes);
                this.mostrarModalSoportes(soportes);
            } else {
                const errorData = await response.json();
                console.error('❌ Error response:', errorData);
                this.mostrarError('Error al cargar los comprobantes: ' + (errorData.error || response.status));
            }
        } catch (error) {
            console.error('❌ Error de conexión:', error);
            this.mostrarError('Error de conexión: ' + error.message);
        }
    }
    
    mostrarModalSoportes(soportes) {
        console.log('🖼️ Mostrando modal con soportes:', soportes);
        
        // Eliminar modal anterior si existe para recrearlo
        const modalAnterior = document.getElementById('modalVerSoportes');
        if (modalAnterior) {
            modalAnterior.remove();
        }
        
        // Crear modal nuevo
        const modal = document.createElement('div');
        modal.id = 'modalVerSoportes';
        modal.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: rgba(0, 0, 0, 0.85);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 10000;
            padding: 20px;
        `;
        
        if (soportes.length === 0) {
            modal.innerHTML = `
                <div style="background: white; border-radius: 16px; max-width: 500px; width: 100%; max-height: 90vh; overflow: hidden;">
                    <div style="background: linear-gradient(135deg, #10b981, #059669); color: white; padding: 20px; display: flex; justify-content: space-between; align-items: center;">
                        <h3 style="margin: 0; font-size: 1.2rem;"><i class="fas fa-file-image"></i> Comprobantes de Pago</h3>
                        <button onclick="document.getElementById('modalVerSoportes').remove(); document.body.style.overflow='';" style="background: rgba(255,255,255,0.2); border: none; color: white; width: 35px; height: 35px; border-radius: 50%; cursor: pointer; font-size: 1.2rem;">×</button>
                    </div>
                    <div style="padding: 40px; text-align: center; color: #9ca3af;">
                        <i class="fas fa-inbox" style="font-size: 3rem; margin-bottom: 15px; display: block;"></i>
                        No hay comprobantes adjuntos
                    </div>
                </div>
            `;
        } else {
            modal.innerHTML = `
                <div style="background: white; border-radius: 16px; max-width: 700px; width: 100%; max-height: 90vh; overflow: hidden; display: flex; flex-direction: column;">
                    <div style="background: linear-gradient(135deg, #10b981, #059669); color: white; padding: 20px; display: flex; justify-content: space-between; align-items: center;">
                        <h3 style="margin: 0; font-size: 1.2rem;"><i class="fas fa-file-image"></i> Comprobantes de Pago (${soportes.length})</h3>
                        <button onclick="document.getElementById('modalVerSoportes').remove(); document.body.style.overflow='';" style="background: rgba(255,255,255,0.2); border: none; color: white; width: 35px; height: 35px; border-radius: 50%; cursor: pointer; font-size: 1.2rem;">×</button>
                    </div>
                    <div style="padding: 20px; overflow-y: auto; flex: 1;">
                        <div style="display: flex; flex-direction: column; gap: 20px;">
                            ${soportes.map((soporte, idx) => `
                                <div style="background: #f8f9fa; border-radius: 12px; padding: 15px; text-align: center;">
                                    <img src="${soporte.url_archivo}" alt="${soporte.nombre_archivo}" 
                                         style="max-width: 100%; max-height: 400px; border-radius: 8px; cursor: pointer; box-shadow: 0 4px 15px rgba(0,0,0,0.1);"
                                         onclick="tiendaManager.ampliarImagenCompleta('${soporte.url_archivo.replace(/'/g, "\\'")}', '${soporte.nombre_archivo.replace(/'/g, "\\'")}')">
                                    <p style="margin: 10px 0 5px; font-weight: 500; color: #374151;">${soporte.nombre_archivo}</p>
                                    <small style="color: #9ca3af;">${new Date(soporte.fecha_subida).toLocaleDateString('es-CO')}</small>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>
            `;
        }
        
        document.body.appendChild(modal);
        document.body.style.overflow = 'hidden';
        
        // Cerrar al hacer clic fuera
        modal.onclick = (e) => {
            if (e.target === modal) {
                modal.remove();
                document.body.style.overflow = '';
            }
        };
        
        console.log('✅ Modal de soportes mostrado');
    }
    
    cerrarModalSoportes() {
        const modal = document.getElementById('modalVerSoportes');
        if (modal) {
            modal.remove();
            document.body.style.overflow = '';
        }
    }
    
    ampliarImagenCompleta(urlImagen, nombre) {
        console.log('🔍 Ampliando imagen:', nombre);
        
        // Eliminar visor anterior si existe
        const visorAnterior = document.getElementById('visorImagenAmpliada');
        if (visorAnterior) visorAnterior.remove();
        
        const visor = document.createElement('div');
        visor.id = 'visorImagenAmpliada';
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
        
        visor.innerHTML = `
            <button onclick="document.getElementById('visorImagenAmpliada').remove()" 
                    style="position: absolute; top: 20px; right: 20px; background: #ef4444; color: white; border: none; width: 45px; height: 45px; border-radius: 50%; cursor: pointer; font-size: 1.5rem; z-index: 10002;">×</button>
            <img src="${urlImagen}" alt="${nombre}" style="max-width: 95vw; max-height: 85vh; object-fit: contain; border-radius: 8px; box-shadow: 0 10px 40px rgba(0,0,0,0.5);">
            <p style="color: white; margin-top: 15px; font-size: 1rem; opacity: 0.9;">${nombre}</p>
        `;
        
        document.body.appendChild(visor);
        
        visor.onclick = (e) => {
            if (e.target === visor) visor.remove();
        };
    }
    
    ampliarImagen(base64, nombre) {
        this.ampliarImagenCompleta(base64, nombre);
    }
    
    cerrarVisorImagen() {
        const visor = document.getElementById('visorImagenAmpliada');
        if (visor) visor.remove();
    }

    verificarCambioPassword() {
        if (this.requiereCambioPassword) {
            this.abrirPerfilTienda(true);
        }
    }

    async abrirPerfilTienda(forzado = false) {
        const modal = document.getElementById('modalPerfilTienda');
        if (!modal) return;

        await this.cargarPerfilTienda();

        const datosBlock = document.getElementById('perfilDatosBlock');
        const note = document.getElementById('perfilForzadoNote');
        const actualGroup = document.getElementById('perfilPasswordActualGroup');
        const cerrarX = document.getElementById('cerrarModalPerfilTiendaX');
        const btnCerrar = document.getElementById('btnCerrarPerfilTienda');
        if (forzado) {
            if (cerrarX) cerrarX.style.display = 'none';
            if (btnCerrar) btnCerrar.style.display = 'none';
            if (datosBlock) datosBlock.style.display = 'none';
            if (note) note.style.display = 'block';
            if (actualGroup) actualGroup.style.display = 'none';
        } else {
            if (cerrarX) cerrarX.style.display = 'block';
            if (btnCerrar) btnCerrar.style.display = 'inline-flex';
            if (datosBlock) datosBlock.style.display = 'grid';
            if (note) note.style.display = 'none';
            if (actualGroup) actualGroup.style.display = 'block';
        }

        modal.style.display = 'block';
    }

    cerrarPerfilTienda() {
        if (this.requiereCambioPassword) return;
        const modal = document.getElementById('modalPerfilTienda');
        if (modal) modal.style.display = 'none';
    }

    async cargarPerfilTienda() {
        try {
            const response = await fetch('http://localhost:3000/api/tiendas/mi-perfil', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });

            if (!response.ok) return;
            const data = await response.json();

            const nombreComercial = document.getElementById('perfilNombreComercial');
            const representante = document.getElementById('perfilRepresentante');
            const telefono = document.getElementById('perfilTelefono');
            const nit = document.getElementById('perfilNit');
            const correo = document.getElementById('perfilCorreo');

            if (nombreComercial) nombreComercial.value = data.nombre_comercial || '';
            if (representante) representante.value = data.nombre_representante || '';
            if (telefono) telefono.value = data.telefono || '';
            if (nit) nit.value = data.cedula_nit || '';
            if (correo) correo.value = data.correo || '';
        } catch (error) {
            console.error('Error cargando perfil tienda:', error);
        }
    }

    mostrarMensajePerfil(texto, tipo) {
        const msg = document.getElementById('perfilPasswordMsg');
        if (!msg) return;
        msg.textContent = texto;
        msg.style.display = 'block';
        msg.style.color = tipo === 'error' ? '#dc2626' : '#16a34a';
    }

    async cambiarPasswordTienda() {
        const actual = document.getElementById('perfilPasswordActual')?.value || '';
        const nueva = document.getElementById('perfilPasswordNueva')?.value || '';
        const confirmar = document.getElementById('perfilPasswordConfirmar')?.value || '';

        if (!nueva || nueva.length < 6) {
            this.mostrarMensajePerfil('La nueva contrasena debe tener al menos 6 caracteres', 'error');
            return;
        }

        if (nueva !== confirmar) {
            this.mostrarMensajePerfil('Las contrasenas no coinciden', 'error');
            return;
        }

        try {
            const response = await fetch('http://localhost:3000/api/tiendas/mi-perfil/password', {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify({ password_actual: actual || null, nueva_password: nueva })
            });

            const data = await response.json();
            if (response.ok) {
                this.mostrarMensajePerfil('Contrasena actualizada', 'success');
                this.requiereCambioPassword = false;
                const actualInput = document.getElementById('perfilPasswordActual');
                const nuevaInput = document.getElementById('perfilPasswordNueva');
                const confirmarInput = document.getElementById('perfilPasswordConfirmar');
                if (actualInput) actualInput.value = '';
                if (nuevaInput) nuevaInput.value = '';
                if (confirmarInput) confirmarInput.value = '';
                if (this.sesionActual) {
                    this.sesionActual.requiere_cambio_password = false;
                    if (this.sesionActual.usuario) {
                        this.sesionActual.usuario.requiere_cambio_password = false;
                    }
                    localStorage.setItem('sesionActual', JSON.stringify(this.sesionActual));
                }
                setTimeout(() => this.cerrarPerfilTienda(), 800);
            } else {
                this.mostrarMensajePerfil(data.error || 'No se pudo cambiar la contrasena', 'error');
            }
        } catch (error) {
            console.error('Error cambiando contrasena:', error);
            this.mostrarMensajePerfil('Error de conexion', 'error');
        }
    }
    
    // Verificar mensajes del administrador
    async verificarMensajesAdmin() {
        try {
            const token = localStorage.getItem('token');
            if (!token) {
                console.log('⚠️ No hay token para verificar mensajes');
                return;
            }
            
            console.log('📬 Verificando mensajes del admin...');
            const response = await fetch('http://localhost:3000/api/mensajes/para-tienda', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            
            if (response.status === 401) {
                console.log('⚠️ Token expirado o inválido para mensajes');
                return; // No fallar, solo ignorar
            }
            
            if (response.ok) {
                const mensajes = await response.json();
                console.log('📬 Mensajes recibidos:', mensajes);
                if (mensajes && mensajes.length > 0) {
                    this.mostrarMensajesAdmin(mensajes);
                } else {
                    console.log('📬 No hay mensajes nuevos');
                }
            } else {
                console.log('⚠️ Error respuesta mensajes:', response.status);
            }
        } catch (error) {
            console.error('Error verificando mensajes:', error);
            // Asegurar que el scroll no quede bloqueado
            document.body.style.overflow = '';
        }
    }
    
    mostrarMensajesAdmin(mensajes) {
        console.log('📬 Mostrando mensajes:', mensajes.length);
        
        // Crear modal de mensajes
        let modal = document.getElementById('modalMensajesAdmin');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'modalMensajesAdmin';
            modal.style.cssText = `
                position: fixed; top: 0; left: 0; right: 0; bottom: 0;
                background: rgba(0,0,0,0.7); z-index: 10000;
                display: flex; align-items: center; justify-content: center;
            `;
            modal.innerHTML = `
                <div style="background: white; border-radius: 15px; max-width: 600px; width: 90%; max-height: 80vh; overflow-y: auto; box-shadow: 0 10px 50px rgba(0,0,0,0.3);">
                    <div style="background: linear-gradient(135deg, #3b82f6, #1e40af); color: white; padding: 20px; border-radius: 15px 15px 0 0; display: flex; justify-content: space-between; align-items: center;">
                        <h3 style="margin: 0; font-size: 1.3rem;"><i class="fas fa-bullhorn"></i> Mensajes del Administrador</h3>
                        <button onclick="tiendaManager.cerrarMensajesAdmin()" style="background: none; border: none; color: white; font-size: 24px; cursor: pointer;">&times;</button>
                    </div>
                    <div id="contenidoMensajesAdmin" style="padding: 20px;">
                    </div>
                    <div style="padding: 15px 20px; border-top: 1px solid #eee; text-align: right;">
                        <button onclick="tiendaManager.cerrarMensajesAdmin()" style="background: linear-gradient(135deg, #3b82f6, #1e40af); color: white; border: none; padding: 12px 30px; border-radius: 8px; cursor: pointer; font-size: 1rem;">
                            <i class="fas fa-check"></i> Entendido
                        </button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
            
            // Cerrar al hacer click fuera del modal
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    this.cerrarMensajesAdmin();
                }
            });
        }
        
        const contenido = document.getElementById('contenidoMensajesAdmin');
        contenido.innerHTML = mensajes.map(msg => {
            const iconos = {
                info: 'fa-info-circle',
                warning: 'fa-exclamation-triangle',
                success: 'fa-check-circle',
                error: 'fa-times-circle'
            };
            const colores = {
                info: '#3498db',
                warning: '#f39c12',
                success: '#27ae60',
                error: '#e74c3c'
            };
            const imagenHtml = msg.imagen_url
                ? `<div style="margin: 10px 0;">
                        <img src="${msg.imagen_url}" alt="${msg.titulo || 'Mensaje'}" style="max-width: 100%; border-radius: 8px; cursor: pointer; box-shadow: 0 6px 20px rgba(0,0,0,0.12);" onclick="tiendaManager.ampliarImagenCompleta('${msg.imagen_url}', '${(msg.titulo || 'Mensaje').replace(/'/g, '')}')">
                   </div>`
                : '';
            const textoHtml = msg.mensaje
                ? `<p style="margin: 0 0 10px 0; color: #636e72; line-height: 1.5;">${msg.mensaje}</p>`
                : '';
            
            return `
                <div style="background: ${colores[msg.tipo] || '#3498db'}15; border-left: 4px solid ${colores[msg.tipo] || '#3498db'}; padding: 15px; margin-bottom: 15px; border-radius: 0 8px 8px 0;">
                    <div style="display: flex; align-items: flex-start; gap: 15px;">
                        <i class="fas ${iconos[msg.tipo] || 'fa-info-circle'}" style="color: ${colores[msg.tipo] || '#3498db'}; font-size: 24px; margin-top: 3px;"></i>
                        <div style="flex: 1;">
                            <h4 style="margin: 0 0 8px 0; color: #2d3436; font-size: 1.1rem;">${msg.titulo || 'Mensaje del Administrador'}</h4>
                            ${textoHtml}
                            ${imagenHtml}
                            <small style="color: #b2bec3;">Publicado: ${new Date(msg.fecha_inicio || msg.fecha_creacion).toLocaleDateString('es-CO')}</small>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
        
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        
        // Marcar como vistos
        mensajes.forEach(msg => this.marcarMensajeVisto(msg.id));
    }
    
    async marcarMensajeVisto(mensajeId) {
        try {
            await fetch(`http://localhost:3000/api/mensajes/marcar-visto/${mensajeId}`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
        } catch (error) {
            console.error('Error marcando mensaje como visto:', error);
        }
    }
    
    cerrarMensajesAdmin() {
        const modal = document.getElementById('modalMensajesAdmin');
        if (modal) {
            modal.style.display = 'none';
        }
        document.body.style.overflow = '';
    }
    
    // ===== MÓDULO DE PRODUCTOS =====
    configurarEventosProductos() {
        // Botón principal
        const btnProductos = document.getElementById('btnProductos');
        if (btnProductos) {
            btnProductos.addEventListener('click', () => this.abrirModalProductos());
            console.log('✅ Botón productos configurado');
        }
        
        // Modal principal
        const modalProductos = document.getElementById('modalProductos');
        const cerrarModalProductosX = document.getElementById('cerrarModalProductosX');
        
        if (cerrarModalProductosX) {
            cerrarModalProductosX.addEventListener('click', () => this.cerrarModalProductos());
        }
        if (modalProductos) {
            modalProductos.addEventListener('click', (e) => {
                if (e.target === modalProductos) this.cerrarModalProductos();
            });
        }
        
        // Tabs
        const productosTabs = document.querySelectorAll('.productos-tab');
        productosTabs.forEach(tab => {
            tab.addEventListener('click', () => {
                const tabId = tab.dataset.tab;
                this.cambiarTabProductos(tabId);
            });
        });
        
        // Botón crear producto
        const btnCrearProducto = document.getElementById('btnCrearProducto');
        if (btnCrearProducto) {
            btnCrearProducto.addEventListener('click', () => this.abrirModalCrearProducto());
        }
        
        // Botón actualizar productos
        const btnActualizarProductos = document.getElementById('btnActualizarProductos');
        if (btnActualizarProductos) {
            btnActualizarProductos.addEventListener('click', () => this.actualizarProductos());
        }
        
        // Modal form producto
        const modalFormProducto = document.getElementById('modalFormProducto');
        const cerrarModalFormProductoX = document.getElementById('cerrarModalFormProductoX');
        const btnCancelarProducto = document.getElementById('btnCancelarProducto');
        const formProducto = document.getElementById('formProducto');
        
        if (cerrarModalFormProductoX) {
            cerrarModalFormProductoX.addEventListener('click', () => this.cerrarModalFormProducto());
        }
        if (btnCancelarProducto) {
            btnCancelarProducto.addEventListener('click', () => this.cerrarModalFormProducto());
        }
        if (modalFormProducto) {
            modalFormProducto.addEventListener('click', (e) => {
                if (e.target === modalFormProducto) this.cerrarModalFormProducto();
            });
        }
        if (formProducto) {
            formProducto.addEventListener('submit', (e) => this.guardarProducto(e));
        }
        
        // Foto preview
        const productoFotoInput = document.getElementById('productoFoto');
        const productoFotoPreview = document.getElementById('productoFotoPreview');
        
        if (productoFotoInput && productoFotoPreview) {
            productoFotoPreview.addEventListener('click', () => productoFotoInput.click());
            productoFotoInput.addEventListener('change', (e) => this.previsualizarFotoProducto(e));
        }
        
        // Checkbox dropshipping - mostrar/ocultar precio
        const checkDropshipping = document.getElementById('productoPermiteDropshipping');
        const grupoDropshippingPrecio = document.getElementById('grupoDropshippingPrecio');
        if (checkDropshipping && grupoDropshippingPrecio) {
            checkDropshipping.addEventListener('change', () => {
                grupoDropshippingPrecio.style.display = checkDropshipping.checked ? 'block' : 'none';
            });
        }
        
        // Inventario - Registro de movimiento
        const btnIngreso = document.getElementById('btnIngresoInventario');
        const btnSalida = document.getElementById('btnSalidaInventario');
        
        if (btnIngreso) {
            btnIngreso.addEventListener('click', () => this.registrarMovimientoInventario('ingreso'));
        }
        if (btnSalida) {
            btnSalida.addEventListener('click', () => this.registrarMovimientoInventario('salida'));
        }
        
        // Inventario - Filtros del historial
        const filtroProductoHistorial = document.getElementById('filtroProductoHistorial');
        const filtroBodegaHistorial = document.getElementById('filtroBodegaHistorial');
        
        if (filtroProductoHistorial) {
            filtroProductoHistorial.addEventListener('change', () => this.cargarMovimientosInventario());
        }
        if (filtroBodegaHistorial) {
            filtroBodegaHistorial.addEventListener('change', () => this.cargarMovimientosInventario());
        }
        
        // Botón exportar inventario
        const btnExportarInventario = document.getElementById('btnExportarInventario');
        if (btnExportarInventario) {
            btnExportarInventario.addEventListener('click', () => this.exportarInventario());
        }
        
        // Botón exportar productos
        const btnExportarProductos = document.getElementById('btnExportarProductos');
        if (btnExportarProductos) {
            btnExportarProductos.addEventListener('click', () => this.exportarProductosStock());
        }
        
        // Dropshipping grid delegation
        const dropshippingGrid = document.getElementById('dropshippingGrid');
        if (dropshippingGrid) {
            dropshippingGrid.addEventListener('click', (e) => {
                const btn = e.target.closest('.btn-agregar-dropshipping');
                if (btn && !btn.classList.contains('agregado')) {
                    const productoId = btn.dataset.productoId;
                    this.agregarProductoDropshipping(productoId);
                }
            });
        }
    }
    
    async abrirModalProductos() {
        const modal = document.getElementById('modalProductos');
        if (!modal) return;
        
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        
        // Cargar datos iniciales
        await this.cargarMisProductos();
        await this.cargarBodegasSelect();
        this.cambiarTabProductos('tabMisProductos');
    }
    
    cerrarModalProductos() {
        const modal = document.getElementById('modalProductos');
        if (modal) modal.style.display = 'none';
        document.body.style.overflow = '';
    }
    
    cambiarTabProductos(tabId) {
        // Actualizar tabs
        document.querySelectorAll('.productos-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.productos-tab-content').forEach(c => c.classList.remove('active'));
        
        const tab = document.querySelector(`.productos-tab[data-tab="${tabId}"]`);
        const content = document.getElementById(tabId);
        
        if (tab) tab.classList.add('active');
        if (content) content.classList.add('active');
        
        // Cargar datos según tab
        if (tabId === 'tabMisProductos') {
            this.cargarMisProductos();
        } else if (tabId === 'tabInventario') {
            this.cargarProductosSelect();
            this.cargarFiltrosHistorial();
            this.cargarMovimientosInventario();
        } else if (tabId === 'tabDropshipping') {
            this.cargarProductosDropshipping();
        }
    }
    
    async cargarMisProductos() {
        const tbody = document.getElementById('productosGrid');
        const cardsContainer = document.getElementById('productosCardsMobile');
        if (!tbody) return;
        
        tbody.innerHTML = '<tr><td colspan="7" class="productos-empty-row"><i class="fas fa-spinner fa-spin"></i> Cargando productos...</td></tr>';
        if (cardsContainer) cardsContainer.innerHTML = '<div style="text-align:center;padding:20px;"><i class="fas fa-spinner fa-spin"></i> Cargando...</div>';
        
        try {
            const response = await fetch('http://localhost:3000/api/productos', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (!response.ok) throw new Error('Error cargando productos');
            
            const productos = await response.json();
            
            if (productos.length === 0) {
                tbody.innerHTML = `
                    <tr><td colspan="7" class="productos-empty-row">
                        <i class="fas fa-box-open"></i>
                        <p>No tienes productos registrados</p>
                        <small>Crea tu primer producto para comenzar</small>
                    </td></tr>
                `;
                if (cardsContainer) {
                    cardsContainer.innerHTML = `
                        <div style="text-align:center;padding:30px;color:#666;">
                            <i class="fas fa-box-open" style="font-size:2rem;margin-bottom:10px;"></i>
                            <p>No tienes productos registrados</p>
                        </div>
                    `;
                }
                return;
            }
            
            tbody.innerHTML = productos.map(p => this.renderProductoRow(p)).join('');
            if (cardsContainer) {
                cardsContainer.innerHTML = productos.map(p => this.renderProductoCardMobile(p)).join('');
            }
            
        } catch (error) {
            console.error('Error cargando productos:', error);
            tbody.innerHTML = '<tr><td colspan="7" class="productos-empty-row"><i class="fas fa-exclamation-triangle"></i> Error cargando productos</td></tr>';
            if (cardsContainer) {
                cardsContainer.innerHTML = '<div style="text-align:center;padding:20px;color:#dc2626;"><i class="fas fa-exclamation-triangle"></i> Error cargando productos</div>';
            }
        }
    }
    
    async actualizarProductos() {
        const btn = document.getElementById('btnActualizarProductos');
        if (btn) {
            btn.classList.add('loading');
        }
        
        await this.cargarMisProductos();
        
        if (btn) {
            btn.classList.remove('loading');
        }
        
        this.mostrarNotificacion('Productos actualizados', 'success');
    }
    
    renderProductoRow(producto) {
        const stockTotal = parseInt(producto.stock_total) || 0;
        const stockBodegas = producto.stock_bodegas || [];
        const fotoUrl = producto.foto_url ? 
            `http://localhost:3000${producto.foto_url}` : '';
        
        console.log('📦 Producto:', producto.nombre, 'Stock bodegas:', stockBodegas);
        
        // Generar HTML de stock por bodega - SIEMPRE VISIBLE
        let stockBodegasHtml = '';
        if (stockBodegas.length > 0 && stockBodegas[0]?.bodega_id) {
            stockBodegasHtml = stockBodegas.map(b => `
                <div style="display: flex; justify-content: space-between; font-size: 0.75rem; padding: 2px 0; border-bottom: 1px solid #f1f5f9;">
                    <span style="color: #64748b;"><i class="fas fa-warehouse" style="color: #6366f1; margin-right: 4px;"></i>${b.bodega_nombre}</span>
                    <span style="font-weight: 600; color: ${b.cantidad > 0 ? '#059669' : '#dc2626'};">${b.cantidad}</span>
                </div>
            `).join('');
        } else {
            stockBodegasHtml = '<div style="font-size: 0.7rem; color: #94a3b8; text-align: center;">Sin inventario</div>';
        }
        
        return `
            <tr data-producto-id="${producto.id}">
                <td class="producto-foto-cell">
                    ${fotoUrl ? `<img src="${fotoUrl}" alt="${producto.nombre}">` : '<i class="fas fa-box"></i>'}
                </td>
                <td class="producto-id-cell">${producto.id}</td>
                <td>
                    <div class="producto-nombre-cell">${producto.nombre}</div>
                    <div class="producto-desc-cell">${producto.caracteristicas || ''}</div>
                </td>
                <td class="producto-precio-cell">$${this.formatearNumero(producto.costo)}</td>
                <td class="producto-precio-cell precio-venta">$${this.formatearNumero(producto.precio_cliente)}</td>
                <td class="producto-dropshipping-cell">
                    ${producto.permite_dropshipping 
                        ? `<span class="badge-si">Sí</span><br><small>$${this.formatearNumero(producto.precio_dropshipping)}</small>` 
                        : '<span class="badge-no">No</span>'}
                </td>
                <td class="producto-stock-cell">
                    <div style="text-align: center;">
                        <div style="font-weight: 700; font-size: 1.1rem; color: ${stockTotal > 0 ? '#059669' : '#dc2626'}; margin-bottom: 5px;">
                            ${stockTotal}
                        </div>
                        <div style="background: #f8fafc; padding: 6px 8px; border-radius: 8px; min-width: 120px;">
                            <div style="font-size: 0.7rem; font-weight: 600; color: #475569; margin-bottom: 4px; border-bottom: 1px solid #e2e8f0; padding-bottom: 3px;">
                                <i class="fas fa-boxes"></i> Por Bodega
                            </div>
                            ${stockBodegasHtml}
                        </div>
                    </div>
                </td>
                <td class="producto-estado-cell">
                    <span class="estado-badge ${producto.activo ? 'activo' : 'inactivo'}">
                        ${producto.activo ? 'Activo' : 'Inactivo'}
                    </span>
                </td>
            </tr>
        `;
    }
    
    // Mantener renderProductoCard para dropshipping
    renderProductoCard(producto) {
        const fotoUrl = producto.foto_url ? 
            `http://localhost:3000${producto.foto_url}` : '';
        
        return `
            <div class="producto-card" data-producto-id="${producto.id}">
                <div class="producto-card-img">
                    ${fotoUrl ? `<img src="${fotoUrl}" alt="${producto.nombre}">` : '<i class="fas fa-box"></i>'}
                </div>
                <div class="producto-card-body">
                    <div class="producto-card-id">ID: ${producto.id}</div>
                    <div class="producto-card-nombre">${producto.nombre}</div>
                    <div class="producto-card-caracteristicas">${producto.caracteristicas || ''}</div>
                    <div class="producto-card-precios">
                        <span class="producto-precio-dropshipping">$${this.formatearNumero(producto.precio_dropshipping)}</span>
                    </div>
                    <button class="btn-agregar-dropshipping" onclick="tiendaManager.agregarDropshipping(${producto.id})">
                        <i class="fas fa-plus"></i> Agregar
                    </button>
                </div>
            </div>
        `;
    }
    
    // Card para vista móvil de Mis Productos
    renderProductoCardMobile(producto) {
        const stockTotal = parseInt(producto.stock_total) || 0;
        const stockBodegas = producto.stock_bodegas || [];
        const fotoUrl = producto.foto_url ? 
            `http://localhost:3000${producto.foto_url}` : '';
        
        let stockBodegasHtml = '';
        if (stockBodegas.length > 0 && stockBodegas[0]?.bodega_id) {
            stockBodegasHtml = stockBodegas.map(b => `
                <span style="font-size:0.75rem;">${b.bodega_nombre}: <strong style="color:${b.cantidad > 0 ? '#059669' : '#dc2626'}">${b.cantidad}</strong></span>
            `).join(' | ');
        }
        
        return `
            <div class="producto-card-mobile" data-producto-id="${producto.id}">
                <div class="producto-header">
                    ${fotoUrl 
                        ? `<img class="producto-imagen" src="${fotoUrl}" alt="${producto.nombre}">` 
                        : `<div class="producto-imagen" style="display:flex;align-items:center;justify-content:center;"><i class="fas fa-box" style="font-size:1.5rem;color:#9ca3af;"></i></div>`
                    }
                    <div class="producto-info">
                        <div class="producto-nombre">${producto.nombre}</div>
                        <div class="producto-descripcion">${producto.caracteristicas || 'Sin descripción'}</div>
                    </div>
                </div>
                <div class="producto-datos">
                    <div class="dato-item">
                        <div class="dato-label">Costo</div>
                        <div class="dato-valor">$${this.formatearNumero(producto.costo)}</div>
                    </div>
                    <div class="dato-item">
                        <div class="dato-label">Precio Venta</div>
                        <div class="dato-valor" style="color:#059669;">$${this.formatearNumero(producto.precio_cliente)}</div>
                    </div>
                    <div class="dato-item">
                        <div class="dato-label">Stock Total</div>
                        <div class="dato-valor" style="color:${stockTotal > 0 ? '#059669' : '#dc2626'}">${stockTotal}</div>
                    </div>
                    <div class="dato-item">
                        <div class="dato-label">Estado</div>
                        <div class="dato-valor">
                            <span style="padding:2px 8px;border-radius:10px;font-size:0.75rem;background:${producto.activo ? '#dcfce7' : '#fee2e2'};color:${producto.activo ? '#166534' : '#991b1b'}">
                                ${producto.activo ? 'Activo' : 'Inactivo'}
                            </span>
                        </div>
                    </div>
                </div>
                ${stockBodegasHtml ? `<div style="font-size:0.8rem;color:#666;margin-bottom:10px;"><i class="fas fa-warehouse"></i> ${stockBodegasHtml}</div>` : ''}
                <div style="font-size:0.8rem;color:#666;margin-bottom:8px;">
                    <i class="fas fa-tag"></i> Dropshipping: ${producto.permite_dropshipping ? `<span style="color:#059669">Sí - $${this.formatearNumero(producto.precio_dropshipping)}</span>` : '<span style="color:#9ca3af">No</span>'}
                </div>
            </div>
        `;
    }
    
    async cargarBodegasSelect() {
        try {
            const response = await fetch('http://localhost:3000/api/bodegas', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (!response.ok) throw new Error('Error cargando bodegas');
            
            const bodegas = await response.json();
            
            const selectInventario = document.getElementById('selectBodegaInventario');
            if (selectInventario) {
                selectInventario.innerHTML = '<option value="">Seleccionar bodega...</option>' +
                    bodegas.map(b => `<option value="${b.id}">${b.nombre}</option>`).join('');
            }
            
        } catch (error) {
            console.error('Error cargando bodegas:', error);
        }
    }
    
    async cargarProductosSelect() {
        try {
            const response = await fetch('http://localhost:3000/api/productos', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (!response.ok) throw new Error('Error cargando productos');
            
            const productos = await response.json();
            
            const selectInventario = document.getElementById('selectProductoInventario');
            if (selectInventario) {
                selectInventario.innerHTML = '<option value="">Seleccionar producto...</option>' +
                    productos.map(p => `<option value="${p.id}">${p.nombre}</option>`).join('');
            }
            
        } catch (error) {
            console.error('Error cargando productos:', error);
        }
    }
    
    abrirModalCrearProducto() {
        const modal = document.getElementById('modalFormProducto');
        const form = document.getElementById('formProducto');
        const titulo = document.getElementById('modalFormProductoTitulo');
        const preview = document.getElementById('productoFotoPreview');
        
        if (form) form.reset();
        if (titulo) titulo.textContent = 'Nuevo Producto';
        if (preview) preview.innerHTML = '<i class="fas fa-camera"></i><span>Clic para añadir foto</span>';
        
        document.getElementById('productoId').value = '';
        
        if (modal) {
            modal.style.display = 'flex';
        }
    }
    
    cerrarModalFormProducto() {
        const modal = document.getElementById('modalFormProducto');
        if (modal) modal.style.display = 'none';
    }
    
    previsualizarFotoProducto(e) {
        const file = e.target.files[0];
        const preview = document.getElementById('productoFotoPreview');
        
        if (!file || !preview) return;
        
        const reader = new FileReader();
        reader.onload = function(e) {
            preview.innerHTML = `<img src="${e.target.result}" alt="Preview">`;
        };
        reader.readAsDataURL(file);
    }
    
    async guardarProducto(e) {
        e.preventDefault();
        
        const form = e.target;
        const formData = new FormData(form);
        
        const productoId = document.getElementById('productoId').value;
        const url = productoId ? 
            `http://localhost:3000/api/productos/${productoId}` : 
            'http://localhost:3000/api/productos';
        const method = productoId ? 'PUT' : 'POST';
        
        try {
            const response = await fetch(url, {
                method,
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` },
                body: formData
            });
            
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Error guardando producto');
            }
            
            this.mostrarNotificacion(productoId ? 'Producto actualizado' : 'Producto creado', 'success');
            this.cerrarModalFormProducto();
            this.cargarMisProductos();
            
        } catch (error) {
            console.error('Error guardando producto:', error);
            this.mostrarNotificacion(error.message, 'error');
        }
    }
    
    async registrarMovimientoInventario(tipo) {
        const productoId = document.getElementById('selectProductoInventario').value;
        const bodegaId = document.getElementById('selectBodegaInventario').value;
        const cantidad = parseInt(document.getElementById('cantidadInventario').value);
        
        if (!productoId || !bodegaId || !cantidad || cantidad <= 0) {
            this.mostrarNotificacion('Complete todos los campos correctamente', 'warning');
            return;
        }
        
        try {
            const response = await fetch('http://localhost:3000/api/productos/inventario/movimiento', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify({
                    producto_id: productoId,
                    bodega_id: bodegaId,
                    tipo_movimiento: tipo,
                    cantidad
                })
            });
            
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Error registrando movimiento');
            }
            
            this.mostrarNotificacion(`${tipo === 'ingreso' ? 'Ingreso' : 'Salida'} registrado correctamente`, 'success');
            document.getElementById('cantidadInventario').value = '1';
            this.cargarMovimientosInventario();
            this.cargarMisProductos();
            
        } catch (error) {
            console.error('Error registrando movimiento:', error);
            this.mostrarNotificacion(error.message, 'error');
        }
    }
    
    async cargarMovimientosInventario() {
        // Los filtros del historial (separados de los selects de registro)
        const filtroProducto = document.getElementById('filtroProductoHistorial')?.value;
        const filtroBodega = document.getElementById('filtroBodegaHistorial')?.value;
        const tbody = document.getElementById('inventarioHistorial');
        const cardsContainer = document.getElementById('inventarioCardsMobile');
        
        if (!tbody) return;
        
        tbody.innerHTML = '<tr><td colspan="6" class="inventario-empty"><i class="fas fa-spinner fa-spin"></i> Cargando...</td></tr>';
        if (cardsContainer) cardsContainer.innerHTML = '<div style="text-align:center;padding:20px;"><i class="fas fa-spinner fa-spin"></i> Cargando...</div>';
        
        try {
            let url = `http://localhost:3000/api/productos/inventario/movimientos?limite=200`;
            if (filtroProducto) url += `&producto_id=${filtroProducto}`;
            if (filtroBodega) url += `&bodega_id=${filtroBodega}`;
            
            const response = await fetch(url, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (!response.ok) throw new Error('Error cargando movimientos');
            
            this.movimientosInventario = await response.json();
            
            if (this.movimientosInventario.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" class="inventario-empty"><i class="fas fa-inbox"></i> Sin movimientos registrados</td></tr>';
                if (cardsContainer) {
                    cardsContainer.innerHTML = '<div style="text-align:center;padding:30px;color:#666;"><i class="fas fa-inbox" style="font-size:2rem;margin-bottom:10px;"></i><p>Sin movimientos registrados</p></div>';
                }
                return;
            }
            
            tbody.innerHTML = this.movimientosInventario.map(m => `
                <tr>
                    <td>${new Date(m.fecha).toLocaleDateString('es-CO')} ${new Date(m.fecha).toLocaleTimeString('es-CO', {hour: '2-digit', minute: '2-digit'})}</td>
                    <td>${m.producto_nombre || '-'}</td>
                    <td>${m.bodega_nombre || '-'}</td>
                    <td><span class="tipo-movimiento ${m.tipo}">${m.tipo.toUpperCase()}</span></td>
                    <td>${m.cantidad}</td>
                    <td>${m.stock_nuevo}</td>
                </tr>
            `).join('');
            
            // Renderizar cards para móvil
            if (cardsContainer) {
                cardsContainer.innerHTML = this.movimientosInventario.map(m => this.renderInventarioCardMobile(m)).join('');
            }
            
        } catch (error) {
            console.error('Error cargando movimientos:', error);
            tbody.innerHTML = '<tr><td colspan="6" class="inventario-empty"><i class="fas fa-exclamation-triangle"></i> Error cargando movimientos</td></tr>';
            if (cardsContainer) {
                cardsContainer.innerHTML = '<div style="text-align:center;padding:20px;color:#dc2626;"><i class="fas fa-exclamation-triangle"></i> Error cargando</div>';
            }
        }
    }
    
    renderInventarioCardMobile(mov) {
        const fecha = new Date(mov.fecha);
        const fechaStr = fecha.toLocaleDateString('es-CO');
        const horaStr = fecha.toLocaleTimeString('es-CO', {hour: '2-digit', minute: '2-digit'});
        const esEntrada = mov.tipo === 'entrada';
        
        return `
            <div class="inventario-card-mobile">
                <div class="inv-header">
                    <span class="inv-fecha"><i class="fas fa-calendar"></i> ${fechaStr} ${horaStr}</span>
                    <span class="inv-tipo ${esEntrada ? 'entrada' : 'salida'}">
                        <i class="fas fa-${esEntrada ? 'arrow-down' : 'arrow-up'}"></i> ${mov.tipo.toUpperCase()}
                    </span>
                </div>
                <div class="inv-producto"><i class="fas fa-box"></i> ${mov.producto_nombre || '-'}</div>
                <div class="inv-detalle">
                    <span><i class="fas fa-warehouse"></i> ${mov.bodega_nombre || '-'}</span>
                    <span class="inv-cantidad" style="color:${esEntrada ? '#059669' : '#dc2626'}">
                        ${esEntrada ? '+' : '-'}${mov.cantidad}
                    </span>
                    <span class="inv-stock">Stock: <strong>${mov.stock_nuevo}</strong></span>
                </div>
            </div>
        `;
    }
    
    async cargarFiltrosHistorial() {
        // Cargar opciones en los filtros del historial
        try {
            // Productos
            const responseProd = await fetch('http://localhost:3000/api/productos', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            const productos = await responseProd.json();
            
            const filtroProducto = document.getElementById('filtroProductoHistorial');
            if (filtroProducto) {
                filtroProducto.innerHTML = '<option value="">Todos los productos</option>' +
                    productos.map(p => `<option value="${p.id}">${p.nombre}</option>`).join('');
            }
            
            // Bodegas
            const responseBod = await fetch('http://localhost:3000/api/bodegas', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            const bodegas = await responseBod.json();
            
            const filtroBodega = document.getElementById('filtroBodegaHistorial');
            if (filtroBodega) {
                filtroBodega.innerHTML = '<option value="">Todas las bodegas</option>' +
                    bodegas.map(b => `<option value="${b.id}">${b.nombre}</option>`).join('');
            }
        } catch (error) {
            console.error('Error cargando filtros:', error);
        }
    }
    
    exportarInventario() {
        if (!this.movimientosInventario || this.movimientosInventario.length === 0) {
            this.mostrarNotificacion('No hay movimientos para exportar', 'error');
            return;
        }
        
        const data = this.movimientosInventario.map(m => ({
            'Fecha': new Date(m.fecha).toLocaleDateString('es-CO'),
            'Hora': new Date(m.fecha).toLocaleTimeString('es-CO', {hour: '2-digit', minute: '2-digit'}),
            'Producto': m.producto_nombre || '-',
            'Bodega': m.bodega_nombre || '-',
            'Tipo': m.tipo.toUpperCase(),
            'Cantidad': m.cantidad,
            'Stock Resultante': m.stock_nuevo
        }));
        
        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Movimientos');
        
        // Ajustar anchos de columna
        ws['!cols'] = [
            {wch: 12}, {wch: 8}, {wch: 25}, {wch: 15}, {wch: 12}, {wch: 10}, {wch: 15}
        ];
        
        const fecha = new Date().toISOString().split('T')[0];
        XLSX.writeFile(wb, `Inventario_Movimientos_${fecha}.xlsx`);
        this.mostrarNotificacion('Inventario exportado correctamente', 'success');
    }
    
    async exportarProductosStock() {
        try {
            const response = await fetch('http://localhost:3000/api/productos', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            const productos = await response.json();
            
            if (productos.length === 0) {
                this.mostrarNotificacion('No hay productos para exportar', 'error');
                return;
            }
            
            // Preparar datos con desglose por bodega
            const data = [];
            productos.forEach(p => {
                const stockBodegas = p.stock_bodegas || [];
                const stockTotal = parseInt(p.stock_total) || 0;
                
                if (stockBodegas.length > 0 && stockBodegas[0].bodega_id) {
                    // Si hay stock por bodega, agregar una fila por cada bodega
                    stockBodegas.forEach(b => {
                        data.push({
                            'Producto': p.nombre,
                            'Bodega': b.bodega_nombre,
                            'Stock': b.cantidad,
                            'Costo': parseFloat(p.costo) || 0,
                            'Precio Venta': parseFloat(p.precio_cliente) || 0,
                            'Dropshipping': p.permite_dropshipping ? 'Sí' : 'No',
                            'Estado': p.activo ? 'Activo' : 'Inactivo'
                        });
                    });
                } else {
                    // Sin desglose, agregar una sola fila
                    data.push({
                        'Producto': p.nombre,
                        'Bodega': 'Sin asignar',
                        'Stock': stockTotal,
                        'Costo': parseFloat(p.costo) || 0,
                        'Precio Venta': parseFloat(p.precio_cliente) || 0,
                        'Dropshipping': p.permite_dropshipping ? 'Sí' : 'No',
                        'Estado': p.activo ? 'Activo' : 'Inactivo'
                    });
                }
            });
            
            const ws = XLSX.utils.json_to_sheet(data);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Stock Productos');
            
            // Ajustar anchos
            ws['!cols'] = [
                {wch: 30}, {wch: 18}, {wch: 10}, {wch: 12}, {wch: 14}, {wch: 12}, {wch: 10}
            ];
            
            const fecha = new Date().toISOString().split('T')[0];
            XLSX.writeFile(wb, `Stock_Productos_${fecha}.xlsx`);
            this.mostrarNotificacion('Stock exportado correctamente', 'success');
        } catch (error) {
            console.error('Error exportando productos:', error);
            this.mostrarNotificacion('Error al exportar', 'error');
        }
    }
    
    async cargarProductosDropshipping() {
        const grid = document.getElementById('dropshippingGrid');
        if (!grid) return;
        
        grid.innerHTML = '<div class="productos-empty"><i class="fas fa-spinner fa-spin"></i><p>Cargando productos disponibles...</p></div>';
        
        try {
            const response = await fetch('http://localhost:3000/api/productos/dropshipping/disponibles', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            
            if (!response.ok) throw new Error('Error cargando productos dropshipping');
            
            const productos = await response.json();
            
            if (productos.length === 0) {
                grid.innerHTML = `
                    <div class="productos-empty">
                        <i class="fas fa-store-slash"></i>
                        <p>No hay productos disponibles para dropshipping</p>
                        <p style="font-size: 0.9rem;">Los productos de otras tiendas aparecerán aquí</p>
                    </div>
                `;
                return;
            }
            
            grid.innerHTML = productos.map(p => this.renderDropshippingCard(p)).join('');
            
        } catch (error) {
            console.error('Error cargando productos dropshipping:', error);
            grid.innerHTML = '<div class="productos-empty"><i class="fas fa-exclamation-triangle"></i><p>Error cargando productos</p></div>';
        }
    }
    
    renderDropshippingCard(producto) {
        const fotoUrl = producto.foto_url ? 
            `http://localhost:3000${producto.foto_url}` : '';
        
        const stockTotal = parseInt(producto.stock_total) || 0;
        const stockBodegas = producto.stock_bodegas || [];
        
        // Generar HTML del desglose por bodega
        let stockBodegasHtml = '';
        if (stockBodegas.length > 0 && stockBodegas[0].bodega_id) {
            stockBodegasHtml = stockBodegas.slice(0, 5).map(b => 
                `<div class="drop-stock-item"><i class="fas fa-map-marker-alt"></i> ${b.bodega_nombre}: <strong>${b.cantidad}</strong></div>`
            ).join('');
            if (stockBodegas.length > 5) {
                stockBodegasHtml += `<div class="drop-stock-item more">+${stockBodegas.length - 5} más...</div>`;
            }
        }
        
        return `
            <div class="dropshipping-card" data-producto-id="${producto.id}">
                <div class="dropshipping-card-img">
                    ${fotoUrl ? `<img src="${fotoUrl}" alt="${producto.nombre}">` : '<i class="fas fa-box"></i>'}
                </div>
                <div class="dropshipping-card-body">
                    <div class="dropshipping-card-nombre">${producto.nombre}</div>
                    <div class="dropshipping-card-tienda"><i class="fas fa-store"></i> ${producto.tienda_nombre}</div>
                    <div class="dropshipping-card-precios">
                        <span class="dropshipping-precio">$${this.formatearNumero(producto.precio_dropshipping)}</span>
                        <span class="dropshipping-stock">${stockTotal} uds</span>
                    </div>
                    ${stockBodegasHtml ? `<div class="dropshipping-stock-detail">${stockBodegasHtml}</div>` : ''}
                    <button class="btn-agregar-dropshipping ${producto.ya_agregado ? 'agregado' : ''}" data-producto-id="${producto.id}">
                        ${producto.ya_agregado ? '<i class="fas fa-check"></i> Agregado' : '<i class="fas fa-plus"></i> Agregar a mi tienda'}
                    </button>
                </div>
            </div>
        `;
    }
    
    async agregarProductoDropshipping(productoId) {
        try {
            const response = await fetch('http://localhost:3000/api/productos/dropshipping/agregar', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify({ producto_id: productoId })
            });
            
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Error agregando producto');
            }
            
            this.mostrarNotificacion('Producto agregado a tu catálogo', 'success');
            
            // Actualizar botón
            const btn = document.querySelector(`.btn-agregar-dropshipping[data-producto-id="${productoId}"]`);
            if (btn) {
                btn.classList.add('agregado');
                btn.innerHTML = '<i class="fas fa-check"></i> Agregado';
            }
            
        } catch (error) {
            console.error('Error agregando producto dropshipping:', error);
            this.mostrarNotificacion(error.message, 'error');
        }
    }
    
    formatearNumero(numero) {
        return (parseFloat(numero) || 0).toLocaleString('es-CO');
    }

    abrirModalAnulacion(pedidoId) {
        const pedido = this.pedidos.find(p => p.id == pedidoId);
        if (!pedido) {
            this.mostrarNotificacion('No se encontró el pedido seleccionado', 'error');
            return;
        }

        if (!this.puedeSolicitarAnulacion(pedido)) {
            this.mostrarNotificacion('Este pedido no puede solicitar anulación', 'warning');
            return;
        }

        const modal = document.getElementById('modalSolicitarAnulacion');
        const inputId = document.getElementById('anulacionPedidoId');
        const ref = document.getElementById('anulacionPedidoRef');
        const cliente = document.getElementById('anulacionPedidoCliente');
        const motivo = document.getElementById('anulacionMotivo');

        if (inputId) inputId.value = pedido.id;
        if (ref) ref.textContent = pedido.guia ? `#${pedido.id} (${pedido.guia})` : `#${pedido.id}`;
        if (cliente) cliente.textContent = pedido.cliente || 'N/A';
        if (motivo) motivo.value = '';

        if (modal) modal.style.display = 'block';
        if (motivo) setTimeout(() => motivo.focus(), 0);
    }

    cerrarModalAnulacion() {
        const modal = document.getElementById('modalSolicitarAnulacion');
        if (modal) modal.style.display = 'none';
    }

    async confirmarAnulacion() {
        const pedidoId = document.getElementById('anulacionPedidoId')?.value;
        const motivo = (document.getElementById('anulacionMotivo')?.value || '').trim();

        if (!pedidoId) {
            this.mostrarNotificacion('No se encontró el pedido para anular', 'error');
            return;
        }

        if (!motivo) {
            this.mostrarNotificacion('Debes indicar el motivo de la anulación', 'warning');
            return;
        }

        try {
            const response = await fetch(`http://localhost:3000/api/pedidos/${pedidoId}/anulacion`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify({ motivo })
            });

            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.error || 'No se pudo solicitar la anulación');
            }

            this.cerrarModalAnulacion();
            this.mostrarNotificacion('Solicitud de anulación enviada', 'success');
            await this.actualizarDatos();
        } catch (error) {
            console.error('Error solicitando anulación:', error);
            this.mostrarNotificacion(error.message || 'Error solicitando anulación', 'error');
        }
    }
    
    cerrarSesion() {
        const modal = document.getElementById('modalCerrarSesionTienda');
        if (modal) modal.style.display = 'block';
    }

    cerrarModalCerrarSesion() {
        const modal = document.getElementById('modalCerrarSesionTienda');
        if (modal) modal.style.display = 'none';
    }

    confirmarCerrarSesion() {
        localStorage.removeItem('token');
        localStorage.removeItem('sesionActual');
        window.location.replace('index.html');
    }
    
    // Mostrar notificación tipo toast
    mostrarNotificacion(mensaje, tipo = 'info') {
        const notification = document.createElement('div');
        notification.className = `notification notification-${tipo}`;
        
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
            border-radius: 8px;
            box-shadow: 0 4px 15px rgba(0,0,0,0.2);
            z-index: 99999;
            opacity: 0;
            transform: translateX(100%);
            transition: all 0.3s ease;
            font-weight: 500;
            font-family: 'Poppins', sans-serif;
        `;
        notification.innerHTML = `
            <i class="fas fa-${tipo === 'success' ? 'check' : tipo === 'warning' ? 'exclamation-triangle' : tipo === 'error' ? 'times' : 'info-circle'}"></i>
            ${mensaje}
        `;

        document.body.appendChild(notification);

        setTimeout(() => {
            notification.style.opacity = '1';
            notification.style.transform = 'translateX(0)';
        }, 100);

        setTimeout(() => {
            notification.style.opacity = '0';
            notification.style.transform = 'translateX(100%)';
            setTimeout(() => {
                if (notification.parentNode) {
                    document.body.removeChild(notification);
                }
            }, 300);
        }, 3000);
    }
}

// Estilos de animación
const style = document.createElement('style');
style.textContent = `
    @keyframes slideIn {
        from { opacity: 0; transform: translateX(100%); }
        to { opacity: 1; transform: translateX(0); }
    }
`;
document.head.appendChild(style);

// Inicializar
document.addEventListener('DOMContentLoaded', () => {
    console.log('🏪 Iniciando Portal de Tienda (v2.0)...');
    window.tiendaManager = new TiendaManager();
});
