class MensajeroApp {
    constructor() {
        this.sesion = this.obtenerSesion();
        if (!this.sesion) {
            window.location.href = 'index.html';
            return;
        }
        this.pedidos = [];
        this.tabActual = 'pendientes';
        this.pedidoNovedad = null;
        this.filtroGanancias = 'dia';
        this.gananciasData = null;
        this.configurarEventos();
        this.cargarPedidos();
        this.mostrarUsuario();
    }

    obtenerSesion() {
        const sesion = localStorage.getItem('sesionActual');
        if (!sesion) return null;
        try {
            const sesionData = JSON.parse(sesion);
            if (!sesionData.tipo || sesionData.tipo !== 'mensajero') {
                return null;
            }
            return sesionData;
        } catch (error) {
            return null;
        }
    }

    mostrarUsuario() {
        const userInfo = document.getElementById('userInfo');
        const nombre = this.sesion?.usuario?.nombre || this.sesion?.nombre || 'Mensajero';
        const bodega = this.sesion?.usuario?.bodega_nombre || this.sesion?.bodega_nombre || '';
        if (userInfo) {
            userInfo.textContent = bodega ? `${nombre} - ${bodega}` : nombre;
        }
    }

    configurarEventos() {
        document.getElementById('btnCerrarSesion').addEventListener('click', () => {
            localStorage.removeItem('sesionActual');
            localStorage.removeItem('token');
            window.location.href = 'index.html';
        });

        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.tabActual = btn.dataset.tab;
                this.manejarCambioTab();
            });
        });

        // Filtros de ganancias
        document.querySelectorAll('.filtro-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.filtro-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.filtroGanancias = btn.dataset.filtro;
                this.cargarGanancias();
            });
        });

        document.getElementById('searchInput').addEventListener('input', () => this.renderizarTabla());
        document.getElementById('searchProducto').addEventListener('input', () => this.renderizarTabla());

        document.getElementById('cerrarNovedad').addEventListener('click', () => this.cerrarModalNovedad());
        document.getElementById('cancelarNovedad').addEventListener('click', () => this.cerrarModalNovedad());
        document.getElementById('guardarNovedad').addEventListener('click', () => this.guardarNovedad());

        const modal = document.getElementById('novedadModal');
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                this.cerrarModalNovedad();
            }
        });
    }

    manejarCambioTab() {
        const panelPedidos = document.getElementById('panelPedidos');
        const panelGanancias = document.getElementById('panelGanancias');
        
        if (this.tabActual === 'ganancias') {
            panelPedidos.classList.add('hidden');
            panelGanancias.classList.add('active');
            this.cargarGanancias();
        } else {
            panelPedidos.classList.remove('hidden');
            panelGanancias.classList.remove('active');
            this.renderizarTabla();
        }
    }

    async cargarPedidos() {
        try {
            const response = await fetch('http://localhost:3000/api/mensajeros/mis-pedidos', {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            if (!response.ok) {
                throw new Error('Error cargando pedidos');
            }
            const data = await response.json();
            this.pedidos = Array.isArray(data) ? data : [];
            this.renderizarTabla();
        } catch (error) {
            console.error('Error cargando pedidos:', error);
            const tbody = document.getElementById('tablaPedidos');
            if (tbody) {
                tbody.innerHTML = '<tr><td colspan="7" class="empty">Error cargando pedidos</td></tr>';
            }
        }
    }

    filtrarPedidos() {
        const search = (document.getElementById('searchInput').value || '').toLowerCase().trim();
        const searchProducto = (document.getElementById('searchProducto').value || '').toLowerCase().trim();

        return this.pedidos.filter(pedido => {
            const texto = `${pedido.guia || ''} ${pedido.cliente || ''} ${pedido.direccion || ''}`.toLowerCase();
            const producto = (pedido.producto || '').toLowerCase();

            const matchSearch = !search || texto.includes(search);
            const matchProducto = !searchProducto || producto.includes(searchProducto);

            if (this.tabActual === 'entregadas') {
                return matchSearch && matchProducto && pedido.estado === 'entregada';
            }

            return matchSearch && matchProducto && pedido.estado !== 'entregada' && pedido.estado !== 'pagado';
        });
    }

    renderizarTabla() {
        const tbody = document.getElementById('tablaPedidos');
        const cardsContainer = document.getElementById('cardsPedidos');
        const thead = document.getElementById('tablaHeader');
        
        const pedidos = this.filtrarPedidos();
        const esEntregadas = this.tabActual === 'entregadas';
        
        // Actualizar encabezados según la pestaña
        if (thead) {
            if (esEntregadas) {
                thead.innerHTML = `
                    <tr>
                        <th>Guía</th>
                        <th>Cliente</th>
                        <th>Estado</th>
                    </tr>
                `;
            } else {
                thead.innerHTML = `
                    <tr>
                        <th>Guía</th>
                        <th>Cliente</th>
                        <th>Dirección</th>
                        <th>Producto</th>
                        <th>Recaudo</th>
                        <th>Estado</th>
                        <th>Acciones</th>
                    </tr>
                `;
            }
        }
        
        // Renderizar tabla (para desktop)
        if (tbody) {
            if (pedidos.length === 0) {
                const colspan = esEntregadas ? 3 : 7;
                tbody.innerHTML = `<tr><td colspan="${colspan}" class="empty">No hay pedidos para mostrar</td></tr>`;
            } else {
                tbody.innerHTML = pedidos.map(pedido => {
                    const estadoClass = `estado ${pedido.estado || 'gestionada'}`;
                    const recaudo = `$${(parseFloat(pedido.recaudo) || 0).toLocaleString('es-CO')}`;
                    
                    if (esEntregadas) {
                        // Vista simplificada para entregados
                        return `
                            <tr>
                                <td><strong>${pedido.guia || pedido.id}</strong></td>
                                <td>${pedido.cliente || 'N/A'}</td>
                                <td><span class="${estadoClass}">${(pedido.estado || '').toUpperCase()}</span></td>
                            </tr>
                        `;
                    }
                    
                    return `
                        <tr>
                            <td><strong>${pedido.guia || pedido.id}</strong></td>
                            <td>
                                <div>${pedido.cliente || 'N/A'}</div>
                                <small>${pedido.celular || ''}</small>
                            </td>
                            <td>${pedido.direccion || ''}</td>
                            <td>${pedido.producto || ''}</td>
                            <td>${recaudo}</td>
                            <td><span class="${estadoClass}">${(pedido.estado || '').toUpperCase()}</span></td>
                            <td>
                                <div class="acciones">
                                    ${pedido.estado !== 'entregada' ? `<button class="btn-action entregar" data-action="entregar" data-id="${pedido.id}"><i class="fas fa-check"></i> Entregado</button>` : ''}
                                    <button class="btn-action novedad" data-action="novedad" data-id="${pedido.id}"><i class="fas fa-flag"></i> Novedad</button>
                                    <button class="btn-action llamar" data-action="llamar" data-id="${pedido.id}"><i class="fas fa-phone"></i> Llamar</button>
                                    <button class="btn-action whatsapp" data-action="whatsapp" data-id="${pedido.id}"><i class="fab fa-whatsapp"></i> WhatsApp</button>
                                </div>
                            </td>
                        </tr>
                    `;
                }).join('');
            }
        }

        // Renderizar cards (para móvil)
        if (cardsContainer) {
            if (pedidos.length === 0) {
                cardsContainer.innerHTML = `
                    <div class="card-empty">
                        <i class="fas fa-inbox"></i>
                        <p>No hay pedidos para mostrar</p>
                    </div>
                `;
            } else {
                cardsContainer.innerHTML = pedidos.map(pedido => {
                    const estadoClass = `estado ${pedido.estado || 'gestionada'}`;
                    const recaudo = `$${(parseFloat(pedido.recaudo) || 0).toLocaleString('es-CO')}`;
                    
                    if (esEntregadas) {
                        // Vista simplificada para entregados (cards)
                        return `
                            <div class="pedido-card">
                                <div class="card-header">
                                    <span class="card-guia">${pedido.guia || pedido.id}</span>
                                    <span class="${estadoClass}">${(pedido.estado || '').toUpperCase()}</span>
                                </div>
                                <div class="card-body">
                                    <div class="card-row">
                                        <i class="fas fa-user"></i>
                                        <span class="card-cliente">${pedido.cliente || 'N/A'}</span>
                                    </div>
                                </div>
                            </div>
                        `;
                    }
                    
                    return `
                        <div class="pedido-card">
                            <div class="card-header">
                                <span class="card-guia">${pedido.guia || pedido.id}</span>
                                <span class="${estadoClass}">${(pedido.estado || '').toUpperCase()}</span>
                            </div>
                            <div class="card-body">
                                <div class="card-row">
                                    <i class="fas fa-user"></i>
                                    <span class="card-cliente">${pedido.cliente || 'N/A'}</span>
                                </div>
                                <div class="card-row">
                                    <i class="fas fa-phone"></i>
                                    <span>${pedido.celular || 'Sin teléfono'}</span>
                                </div>
                                <div class="card-row">
                                    <i class="fas fa-map-marker-alt"></i>
                                    <span>${pedido.direccion || 'Sin dirección'}</span>
                                </div>
                                <div class="card-row">
                                    <i class="fas fa-box"></i>
                                    <span>${pedido.producto || 'Sin producto'}</span>
                                </div>
                                <div class="card-row">
                                    <i class="fas fa-money-bill-wave"></i>
                                    <span class="card-recaudo">${recaudo}</span>
                                </div>
                            </div>
                            <div class="card-actions">
                                ${pedido.estado !== 'entregada' ? `<button class="btn-action entregar" data-action="entregar" data-id="${pedido.id}"><i class="fas fa-check"></i> Entregado</button>` : '<span></span>'}
                                <button class="btn-action novedad" data-action="novedad" data-id="${pedido.id}"><i class="fas fa-flag"></i> Novedad</button>
                                <button class="btn-action llamar" data-action="llamar" data-id="${pedido.id}"><i class="fas fa-phone"></i> Llamar</button>
                                <button class="btn-action whatsapp" data-action="whatsapp" data-id="${pedido.id}"><i class="fab fa-whatsapp"></i> WhatsApp</button>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }

        // Configurar eventos para ambas vistas
        this.configurarEventosAcciones();
    }

    configurarEventosAcciones() {
        document.querySelectorAll('button[data-action]').forEach(btn => {
            btn.addEventListener('click', () => {
                const pedidoId = btn.dataset.id;
                const action = btn.dataset.action;
                const pedido = this.pedidos.find(p => String(p.id) === String(pedidoId));
                if (!pedido) return;

                if (action === 'entregar') {
                    this.marcarEntregado(pedidoId);
                } else if (action === 'novedad') {
                    this.abrirModalNovedad(pedidoId);
                } else if (action === 'llamar') {
                    this.llamarCliente(pedido.celular);
                } else if (action === 'whatsapp') {
                    this.enviarWhatsapp(pedido);
                }
            });
        });
    }

    async marcarEntregado(pedidoId) {
        try {
            const response = await fetch(`http://localhost:3000/api/mensajeros/pedidos/${pedidoId}/entregado`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            if (!response.ok) {
                const data = await response.json();
                throw new Error(data.error || 'Error al marcar entregado');
            }
            await this.cargarPedidos();
        } catch (error) {
            console.error('Error entregando pedido:', error);
            alert(error.message || 'Error al marcar entregado');
        }
    }

    abrirModalNovedad(pedidoId) {
        this.pedidoNovedad = pedidoId;
        document.getElementById('novedadTexto').value = '';
        document.getElementById('novedadModal').style.display = 'flex';
    }

    cerrarModalNovedad() {
        document.getElementById('novedadModal').style.display = 'none';
        this.pedidoNovedad = null;
    }

    async guardarNovedad() {
        const texto = document.getElementById('novedadTexto').value.trim();
        if (!texto || !this.pedidoNovedad) {
            return;
        }

        try {
            const response = await fetch('http://localhost:3000/api/novedades', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
                },
                body: JSON.stringify({
                    pedido_id: this.pedidoNovedad,
                    novedad: texto
                })
            });

            if (!response.ok) {
                const data = await response.json();
                throw new Error(data.error || 'Error registrando novedad');
            }

            this.cerrarModalNovedad();
            await this.cargarPedidos();
        } catch (error) {
            console.error('Error registrando novedad:', error);
            alert(error.message || 'Error registrando novedad');
        }
    }

    llamarCliente(telefono) {
        const numero = this.normalizarTelefono(telefono);
        if (!numero) {
            alert('No hay numero de telefono');
            return;
        }
        window.location.href = `tel:${numero}`;
    }

    enviarWhatsapp(pedido) {
        const numero = this.normalizarTelefono(pedido.celular);
        if (!numero) {
            alert('No hay numero de telefono');
            return;
        }

        const monto = `$${(parseFloat(pedido.recaudo) || 0).toLocaleString('es-CO')}`;
        const nombreMensajero = this.sesion?.usuario?.nombre || this.sesion?.nombre || 'tu mensajero';
        
        const mensaje = `Hola ${pedido.cliente || ''}, mucho gusto, soy *${nombreMensajero}* tu mensajero. Quiero confirmarte si hoy podemos realizarte la entrega de *${pedido.producto || ''}* en la dirección *${pedido.direccion || ''}* por un valor de *${monto}*.\n\n` +
            `¿Confirmas que puedes recibir hoy y si la dirección de entrega es correcta?`;

        const url = `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
        window.open(url, '_blank');
    }

    normalizarTelefono(telefono) {
        if (!telefono) return '';
        const digits = String(telefono).replace(/\D/g, '');
        if (!digits) return '';
        if (digits.startsWith('57')) return digits;
        if (digits.length === 10) return `57${digits}`;
        return digits;
    }

    // ===== FUNCIONES DE GANANCIAS =====
    async cargarGanancias() {
        try {
            const response = await fetch(`http://localhost:3000/api/mensajeros/mis-ganancias?filtro=${this.filtroGanancias}`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token') || ''}` }
            });
            
            if (!response.ok) {
                throw new Error('Error cargando ganancias');
            }
            
            this.gananciasData = await response.json();
            this.renderizarGanancias();
        } catch (error) {
            console.error('Error cargando ganancias:', error);
            document.getElementById('gananciasLista').innerHTML = `
                <div class="empty-ganancias">
                    <i class="fas fa-exclamation-circle"></i>
                    <p>Error cargando ganancias</p>
                </div>
            `;
        }
    }

    renderizarGanancias() {
        if (!this.gananciasData) return;
        
        const { pedidos, resumen } = this.gananciasData;
        const formatMoney = (v) => `$${(parseFloat(v) || 0).toLocaleString('es-CO')}`;
        
        // Actualizar resumen
        document.getElementById('totalPedidos').textContent = resumen.totalPedidos;
        document.getElementById('totalGanancia').textContent = formatMoney(resumen.totalGanancia);
        
        const promedio = resumen.totalPedidos > 0 ? resumen.totalGanancia / resumen.totalPedidos : 0;
        document.getElementById('promedioGanancia').textContent = formatMoney(promedio);
        
        // Renderizar lista por día
        const listaContainer = document.getElementById('gananciasLista');
        
        if (pedidos.length === 0) {
            listaContainer.innerHTML = `
                <div class="empty-ganancias">
                    <i class="fas fa-inbox"></i>
                    <p>No hay entregas en este periodo</p>
                </div>
            `;
            return;
        }
        
        // Agrupar por día
        const gananciasPorDia = resumen.gananciasPorDia;
        const diasOrdenados = Object.keys(gananciasPorDia).sort((a, b) => new Date(b) - new Date(a));
        
        let html = '';
        diasOrdenados.forEach(fecha => {
            const dia = gananciasPorDia[fecha];
            const pedidosDia = pedidos.filter(p => {
                const fechaPedido = p.fecha_entrega ? new Date(p.fecha_entrega).toISOString().split('T')[0] : 'Sin fecha';
                return fechaPedido === fecha;
            });
            
            const fechaFormateada = this.formatearFecha(fecha);
            
            html += `
                <div class="ganancias-dia">
                    <div class="ganancias-dia-header">
                        <span class="fecha"><i class="fas fa-calendar-day"></i> ${fechaFormateada}</span>
                        <span class="monto">${dia.pedidos} pedidos - ${formatMoney(dia.ganancia)}</span>
                    </div>
                    <div class="ganancias-dia-body">
                        ${pedidosDia.map(p => `
                            <div class="ganancia-item">
                                <div class="ganancia-info">
                                    <div class="guia"><i class="fas fa-box"></i> ${p.guia || p.id}</div>
                                    <div class="cliente">${p.cliente || ''} - ${p.ciudad_nombre || ''}</div>
                                </div>
                                <div class="ganancia-monto">${formatMoney(p.ganancia_mensajero)}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        });
        
        listaContainer.innerHTML = html;
    }

    formatearFecha(fechaStr) {
        if (fechaStr === 'Sin fecha') return fechaStr;
        
        const fecha = new Date(fechaStr + 'T00:00:00');
        const hoy = new Date();
        hoy.setHours(0, 0, 0, 0);
        
        const ayer = new Date(hoy);
        ayer.setDate(ayer.getDate() - 1);
        
        if (fecha.toDateString() === hoy.toDateString()) {
            return 'Hoy';
        } else if (fecha.toDateString() === ayer.toDateString()) {
            return 'Ayer';
        } else {
            const opciones = { weekday: 'long', day: 'numeric', month: 'short' };
            return fecha.toLocaleDateString('es-CO', opciones);
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new MensajeroApp();
});
