# 📊 Sistema de Gestión de Pedidos - Logística Última Milla

## 🌟 **DESCRIPCIÓN**
Sistema completo de gestión de pedidos para múltiples bodegas con autenticación, control de acceso por ciudad, funcionalidades de exportación Excel y operaciones masivas.

## 🚀 **CARACTERÍSTICAS PRINCIPALES**

### ✅ **Sistema de Autenticación**
- Login con email y contraseña
- Sesiones de 24 horas
- Control de acceso por ciudad
- Roles: Admin (acceso completo) y Usuario de Bodega (solo lectura)

### ✅ **Gestión Multi-Bodega**
- 18 ciudades disponibles
- Datos independientes por bodega
- Filtrado automático según permisos de usuario

### ✅ **Funcionalidades de Pedidos**
- ➕ **Crear** pedidos con información completa
- ✏️ **Editar** pedidos existentes  
- 🎨 **Sistema de colores** para categorización
- 📅 **Programación** con calendario
- 📋 **Gestión de novedades** y seguimiento
- 📊 **Estados**: Pendiente, En ruta, Entregada, Aplazada, Devuelta

### ✅ **Multi-Selección y Operaciones Masivas**
- ☑️ Selección individual con checkboxes
- ☑️ "Seleccionar todos" desde header
- 🎯 Resaltado visual de elementos seleccionados
- 📦 Marcar múltiples pedidos como entregados
- 📅 Fecha única para entregas masivas

### ✅ **Exportación y Reportes**
- 📤 **Exportar a Excel** con formato profesional
- 🔍 **Filtros avanzados** (fecha, color, estado, búsqueda)
- 📈 **Estadísticas en tiempo real**
- 🎨 **Colores** en exportación Excel

### ✅ **Búsqueda y Filtros**
- 🔍 Búsqueda por guía, cliente o celular
- 📅 Filtro por fecha
- 🎨 Filtro por colores
- 📊 Filtro por estado

## 📁 **ESTRUCTURA DEL PROYECTO**
```
hojaDeExcel/
├── frontend/
│   ├── css/
│   │   └── styles.css          # Estilos principales + multi-select
│   ├── js/
│   │   └── app.js              # Lógica completa del sistema
│   ├── images/
│   │   └── logo.png            # Logo de la empresa
│   └── index.html              # Aplicación principal
├── CREDENCIALES_SISTEMA.md     # Usuarios y contraseñas
└── RESUMEN_MULTISELECT.md      # Documentación técnica multi-select
```

## 🔐 **CREDENCIALES DE ACCESO**

### **👨‍💼 Administrador (Acceso Completo)**
- **Email**: `admin@logistica.com`
- **Contraseña**: `admin123`
- **Permisos**: Todas las bodegas, crear/editar/eliminar

### **👷‍♀️ Usuarios por Ciudad**
| Ciudad | Email | Contraseña |
|--------|-------|------------|
| Cali | `cali@logistica.com` | `cali123` |
| Barranquilla | `barranquilla@logistica.com` | `barranquilla123` |
| Bogotá | `bogota@logistica.com` | `bogota123` |
| Y más... (ver CREDENCIALES_SISTEMA.md) |

## 🚀 **INSTRUCCIONES DE USO**

### **1. Iniciar el Sistema**
```bash
# Navegar al directorio
cd frontend

# Abrir index.html en navegador
# O servir con servidor local si es necesario
```

### **2. Primer Uso**
1. **Abrir** `frontend/index.html` en navegador
2. **Iniciar sesión** con credenciales apropiadas
3. **Sistema creará** datos iniciales automáticamente
4. **Comenzar** a gestionar pedidos

### **3. Operaciones Básicas**
- **➕ Nuevo Pedido**: Botón "Nuevo Pedido" → Llenar formulario
- **✏️ Editar**: Click en ícono de lápiz en tabla
- **🎨 Asignar Color**: Click derecho en fila → Seleccionar color
- **📅 Programar**: Campo calendario en formulario/edición
- **📤 Exportar**: Botón "Exportar" → Seleccionar filtros

### **4. Multi-Selección (Solo Admin)**
1. **Seleccionar** pedidos con checkboxes individuales
2. **O usar** "Seleccionar todos" en header
3. **Aparecerá** botón verde "Marcar X como entregados"
4. **Click en botón** → Seleccionar fecha → Confirmar
5. **Todos los pedidos** se marcan como entregados

## 🔧 **FUNCIONES TÉCNICAS DESTACADAS**

### **Multi-Selección**
```javascript
// Métodos principales
togglePedidoSelection(id)     // Selección individual
toggleSelectAll()             // Selección masiva  
processBatchDelivery()        // Entrega masiva
updateSelectAllCheckbox()     // Estados intermedios
```

### **Sistema de Colores**
```javascript
// Colores disponibles
🔴 Corrección urgente
🟡 Revisión pendiente  
🟢 Verificado/Corregido
🔵 En proceso
🟣 Caso especial
⚪ Sin color
```

### **Control de Acceso**
```javascript
// Validación de permisos
sesionActual.esAdmin          // Admin completo
sesionActual.ciudad           // Acceso por ciudad
verificarAutenticacion()      // Validar sesión
```

## 💾 **ALMACENAMIENTO DE DATOS**
- **LocalStorage** del navegador
- **Persistencia** automática
- **Sincronización** entre pestañas
- **Respaldo** manual con exportación

## 🔄 **LIMPIAR DATOS (Si es necesario)**
```javascript
// Ejecutar en consola del navegador (F12)
localStorage.removeItem('pedidosPorBodega');
localStorage.removeItem('ciudades'); 
localStorage.removeItem('sesionUsuario');
location.reload();
```

## 🎯 **CASOS DE USO COMUNES**

### **📦 Para Usuario de Bodega**
1. Login con email de ciudad
2. Ver pedidos de su bodega únicamente
3. Exportar reportes
4. Ver detalles de pedidos

### **👨‍💼 Para Administrador**
1. Login con admin@logistica.com
2. Acceder a todas las bodegas
3. Crear/editar/eliminar pedidos
4. Usar multi-selección para entregas masivas
5. Gestionar configuración global

## 🛠️ **SOPORTE Y MANTENIMIENTO**
- **Actualización automática** de estadísticas
- **Validación** de datos en tiempo real
- **Notificaciones** de éxito/error
- **Interfaz responsive** para diferentes pantallas

---

## 📋 **CHANGELOG RECIENTE**
- ✅ **Multi-selección** implementada completamente
- ✅ **Búsqueda mejorada** (guía/cliente/celular)
- ✅ **Sistema de colores** con exportación
- ✅ **Control de acceso** por roles
- ✅ **Calendario** para programación
- ✅ **Operaciones masivas** para entregas

**🏢 Desarrollado para Logística Última Milla**
**📧 Sistema de Gestión de Pedidos v2.0**