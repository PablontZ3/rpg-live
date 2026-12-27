# Configuración para Conexión Externa

Este archivo documenta cómo configurar RPG Live para acceso externo (usuarios que se conectan desde fuera de tu red local).

Para publicarla gratis sin usar tu PC, ver `PUBLICAR.md`.

## Puertos abiertos en el router
- **3000** (TCP) → Frontend (Next.js)
- **3001** (TCP) → Backend (NestJS + Socket.IO)

**Nota**: La base de datos PostgreSQL (Neon) está en la nube — no necesitas abrir ningún puerto adicional para ella.

## Configuración

No hay que escribir tu IP en ningún archivo. La web llama al puerto 3001 de la misma
máquina desde la que se abre, y el backend acepta la web que se sirve desde su mismo host.
Funciona igual con `localhost`, con la IP de tu red local y con tu IP pública, aunque cambie.

- **No crees `frontend/.env.local`** (y si tienes uno con una IP antigua, bórralo).
- `backend/.env` necesita solo lo de siempre:

```env
PORT=3001
DATABASE_URL="postgresql://..." # Ya está en la nube (Neon)
JWT_SECRET="..." # Una cadena larga y aleatoria, solo tuya
```

Solo si la web y el backend están en **dominios distintos** hace falta configurarlo a mano:
`NEXT_PUBLIC_API_URL` y `NEXT_PUBLIC_SOCKET_URL` en `frontend/.env.local`, y
`FRONTEND_URL="https://tu-web.com"` en `backend/.env` (admite varias separadas por comas).

## Cómo acceden los usuarios externos

Los usuarios abren en su navegador:
```
http://TU_IP_PUBLICA:3000/lobby
```

Desde ahí pueden:
1. **Registrarse** con email/contraseña
2. **Crear personajes** con el wizard interactivo
3. **Unirse a campañas** con el código que les des
4. **Crear campañas** (se vuelven másters automáticamente)

## Checklist antes de arrancar

- [x] Sin `frontend/.env.local`, o sin IPs antiguas en él
- [x] Puerto **3000** abierto en router → tu PC (TCP)
- [x] Puerto **3001** abierto en router → tu PC (TCP)
- [x] Firewall de Windows permite entrantes en 3000 y 3001
- [x] Base de datos PostgreSQL accesible (Neon en la nube)

## Comandos para arrancar

```bash
# Terminal 1 - Backend
cd backend
npm run start:dev
# Espera a ver: "Nest application successfully started"

# Terminal 2 - Frontend  
cd frontend
npm run dev
# Espera a ver: "Local: http://localhost:3000"
```

## Verificación local antes de compartir

Antes de que alguien externo pruebe, verifica tú mismo desde **dentro de tu red**:

1. Abre: `http://TU_IP_PUBLICA:3000/lobby`
2. Regístrate / inicia sesión
3. Crea un personaje
4. Crea una campaña de prueba

Si funciona desde tu propia red usando la IP pública, debería funcionar desde fuera una vez los puertos estén correctamente redirigidos en el router.

## Firewall de Windows

Si Windows bloquea las conexiones entrantes, ejecuta **como administrador**:

```powershell
netsh advfirewall firewall add rule name="RPG Live Frontend" dir=in action=allow protocol=TCP localport=3000
netsh advfirewall firewall add rule name="RPG Live Backend" dir=in action=allow protocol=TCP localport=3001
```

## Troubleshooting

**Los usuarios externos no pueden conectar:**
- Verifica que tu IP pública no haya cambiado (puede cambiar si tu ISP usa IP dinámica)
- Confirma que el router tiene el port forwarding activo
- Asegúrate de que ambos servicios (frontend y backend) están corriendo

**WebSockets no funcionan:**
- Socket.IO necesita que el puerto 3001 esté abierto para el protocolo de upgrade HTTP → WS
- El firewall debe permitir conexiones TCP persistentes (no solo HTTP request/response)

**Problemas de CORS:**
- El backend acepta la web servida desde su mismo host y los orígenes de `FRONTEND_URL` (`backend/.env`)
- Si usas un dominio distinto para la web, añádelo a `FRONTEND_URL` y reinicia el backend

## Conexión desde LAN (opcional)

Si quieres que usuarios en tu misma red local se conecten sin usar la IP pública:

1. Averigua tu IP local: `ipconfig` (Windows) / `ifconfig` (Linux/Mac)
2. Comparte: `http://TU_IP_LOCAL:3000/lobby`
3. Esto evita que el tráfico salga y vuelva a entrar por el router

## Seguridad

**Importante**:
- No escribas tu IP pública en archivos del repositorio: es público
- `JWT_SECRET` debe ser una cadena aleatoria larga y secreta
- Nunca compartas tu `DATABASE_URL` públicamente
- Los usuarios no necesitan acceso directo a la base de datos — solo al backend en el puerto 3001

## Estado actual (última actualización: 2026-08-24)

✅ Sistema de combate táctico con mapa 10×10
✅ Movimiento manual + ataques de oportunidad
✅ 13 clases, 11 razas, 31 enemigos, 38 items
✅ Sistema de habilidades con mejoras (ranks I-IV)
✅ Creación de personaje con wizard interactivo
✅ Catálogos categorizados con tooltips universales
✅ Sincronización en tiempo real de todas las pantallas

Todo funcionando y listo para probar con usuarios externos.
