# 🐘 GUÍA DE CONFIGURACIÓN POSTGRESQL

## 📋 **PASOS PARA CONECTAR CON POSTGRESQL**

### 1️⃣ **Verificar PostgreSQL y pgAdmin4**
```bash
# Verificar que PostgreSQL esté funcionando
psql --version

# Si no responde, instalar o iniciar servicio:
# Windows: Verificar en Services.msc que "postgresql" esté corriendo
```

### 2️⃣ **Crear la Base de Datos en pgAdmin4**

1. **Abrir pgAdmin4**
2. **Conectar al servidor PostgreSQL local**
3. **Crear nueva base de datos:**
   - Clic derecho en "Databases" 
   - "Create" > "Database"
   - Nombre: `logistica_pedidos`
   - Owner: `postgres`
   - Click "Save"

### 3️⃣ **Ejecutar los Scripts SQL**

**En pgAdmin4, abrir Query Tool:**
1. Clic derecho en `logistica_pedidos` > "Query Tool"
2. **Ejecutar el primer script:**
   - Abrir archivo: `backend/scripts-sql/01-schema.sql`
   - Copiar todo el contenido
   - Pegar en Query Tool y presionar F5 (Execute)
3. **Ejecutar el segundo script:**
   - Abrir archivo: `backend/scripts-sql/02-seed.sql`
   - Copiar todo el contenido
   - Pegar en Query Tool y presionar F5 (Execute)

### 4️⃣ **Configurar el Archivo .env**

Editar `backend/.env` y cambiar:
```env
DB_PASSWORD=TU_PASSWORD_REAL_AQUI
```
*Usar la contraseña que configuraste para el usuario `postgres`*

### 5️⃣ **Instalar Dependencias y Ejecutar**

```bash
# Instalar dependencias limpias
cd backend
npm install

# Ejecutar el servidor
npm run dev
```

### 6️⃣ **Verificar Conexión**

Si todo está bien, deberías ver en consola:
```
✅ Conexión exitosa a PostgreSQL
🚀 Servidor ejecutándose en puerto 3000
```

### 7️⃣ **Probar la Aplicación**

1. Abrir `frontend/index.html` en el navegador
2. Loguearse con:
   - **Email:** `admin@logistica.com`
   - **Password:** `admin123`

---

## 🔧 **ESTRUCTURA DE LA BASE DE DATOS**

```
📊 TABLAS PRINCIPALES:
├── 🏢 ciudades (id, nombre, codigo, activa)
├── 🏪 bodegas (id, ciudad_id, nombre, activa)  
├── 👥 usuarios (id, email, password_hash, nombre, ciudad_id, rol)
└── 📦 pedidos (id, guia, cliente, celular, direccion, ciudad_id, estado, etc.)

🔗 RELACIONES:
- bodegas.ciudad_id → ciudades.id
- usuarios.ciudad_id → ciudades.id  
- pedidos.ciudad_id → ciudades.id
- pedidos.usuario_id → usuarios.id
```

## ❓ **SOLUCIÓN DE PROBLEMAS**

### Error de conexión:
- Verificar que PostgreSQL esté corriendo
- Revisar password en `.env`
- Confirmar que la base de datos `logistica_pedidos` existe

### Error de puerto:
- PostgreSQL por defecto usa puerto 5432
- Verificar en pgAdmin4 qué puerto está usando

### Error de autenticación:
- Verificar usuario `postgres` y su contraseña
- En Windows, revisar configuración en `pg_hba.conf`

---

## 🎯 **PRÓXIMOS PASOS**

1. ✅ Configurar PostgreSQL 
2. ✅ Ejecutar scripts SQL
3. ✅ Configurar .env
4. ✅ Probar conexión
5. 🔄 **Crear primera ciudad/bodega desde la app**
6. 📦 Agregar primer pedido
7. 🧪 Probar todas las funcionalidades