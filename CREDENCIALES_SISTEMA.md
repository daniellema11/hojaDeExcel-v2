# 🔐 Sistema de Autenticación - Credenciales de Acceso

# 🔐 Sistema de Autenticación - Logística Última Milla

## 📋 Credenciales por Ciudad

### 🏙️ **Usuarios de Ciudad** (Acceso restringido a su ciudad)

| Ciudad | Email | Contraseña | Acceso |
|--------|-------|------------|---------|
| **Cali** | `cali@logistica.com` | `cali2024` | Solo Cali |
| **Barranquilla** | `barranquilla@logistica.com` | `baq2024` | Solo Barranquilla |
| **Bogotá** | `bogota@logistica.com` | `bog2024` | Solo Bogotá |
| **Pereira** | `pereira@logistica.com` | `per2024` | Solo Pereira |
| **Bucaramanga** | `bucaramanga@logistica.com` | `buc2024` | Solo Bucaramanga |
| **Ibagué** | `ibague@logistica.com` | `iba2024` | Solo Ibagué |
| **Neiva** | `neiva@logistica.com` | `nei2024` | Solo Neiva |
| **Cartagena** | `cartagena@logistica.com` | `ctg2024` | Solo Cartagena |
| **Santa Marta** | `santamarta@logistica.com` | `smt2024` | Solo Santa Marta |
| **Cúcuta** | `cucuta@logistica.com` | `cuc2024` | Solo Cúcuta |
| **Valledupar** | `valledupar@logistica.com` | `val2024` | Solo Valledupar |
| **Manizales** | `manizales@logistica.com` | `man2024` | Solo Manizales |
| **Medellín** | `medellin@logistica.com` | `med2024` | Solo Medellín |
| **Montería** | `monteria@logistica.com` | `mon2024` | Solo Montería |
| **Pasto** | `pasto@logistica.com` | `pas2024` | Solo Pasto |
| **Popayán** | `popayan@logistica.com` | `pop2024` | Solo Popayán |
| **Sincelejo** | `sincelejo@logistica.com` | `sin2024` | Solo Sincelejo |
| **Tunja** | `tunja@logistica.com` | `tun2024` | Solo Tunja |

### 👑 **Usuario Administrador** (Acceso completo)

| Email | Contraseña | Acceso |
|-------|------------|---------|
| **admin@logistica.com** | `admin123` | Todas las ciudades + Configuración |

---

## 🚀 **Instrucciones de Uso**

### **Método 1 - Con Email Completo:**
1. Abrir: `login.html`
2. Escribir el email completo (ej: `cali@logistica.com`)
3. Ingresar la contraseña correspondiente
4. ¡Listo! Solo verán los pedidos de su ciudad

### **Método 2 - Selección de Ciudad:**
1. Abrir: `login.html`
2. Hacer clic en "¿Olvidaste tu contraseña?"
3. Seleccionar la ciudad en el dropdown
4. Usar solo la contraseña (ej: `cali2024`)

### **Para Administradores:**
1. Usar email: `admin@logistica.com`
2. Contraseña: `admin123`
3. Tendrán acceso completo a todas las ciudades

---

## 🔒 **Características de Seguridad**

- ✅ **Sesiones**: Las sesiones duran 24 horas
- ✅ **Restricciones**: Cada ciudad solo ve sus propios datos
- ✅ **Logout**: Botón para cerrar sesión segura
- ✅ **Redirección**: Redirige automáticamente si no hay sesión válida

---

## 🔧 **Archivos del Sistema de Autenticación**

- `login.html` - Página de inicio de sesión
- `css/login.css` - Estilos de la página de login
- `js/login.js` - Lógica de autenticación
- `js/app.js` - Modificado para verificar sesiones

---

## 📝 **Notas Importantes**

1. **Contraseñas simples**: Las contraseñas son sencillas para facilitar el uso del equipo
2. **Almacenamiento local**: Las sesiones se guardan en localStorage del navegador
3. **Sin servidor**: No requiere configuración de servidor, funciona completamente en el navegador
4. **Escalable**: Fácil agregar nuevas ciudades o cambiar contraseñas

---

## 🛡️ **Recomendaciones de Seguridad**

- Cambiar las contraseñas periódicamente
- No compartir credenciales entre ciudades
- Siempre cerrar sesión al terminar
- Usar el navegador en modo privado en equipos compartidos

---

**¡El sistema está listo para implementar con tu equipo!** 🎉