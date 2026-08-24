# Configuración para Conexión Externa

Este archivo documenta cómo configurar RPG Live para acceso externo (usuarios que se conectan desde fuera de tu red local).

## IP Pública configurada
**89.130.195.161**

## Puertos abiertos en el router
- **3000** (TCP) → Frontend (Next.js)
- **3001** (TCP) → Backend (NestJS + Socket.IO)

**Nota**: La base de datos PostgreSQL (Neon) está en la nube — no necesitas abrir ningún puerto adicional para ella.

## Configuración aplicada

### Backend (`backend/.env`)
```env
PORT=3001
DATABASE_URL="postgresql://..." # Ya está en la nube (Neon)
JWT_SECRET="..." # Mantén esto secreto
```

**Nota**: CORS está configurado en `backend/src/main.ts` para aceptar:
- `http://localhost:3000` (desarrollo local)
- `http://89.130.195.161:3000` (acceso externo)
- `http://192.168.1.22:3000` (LAN local)

Esto es necesario porque las cookies HTTP-only requieren orígenes específicos.

### Frontend (`frontend/.env.local`)
```env
NEXT_PUBLIC_API_URL=http://89.130.195.161:3001/api
NEXT_PUBLIC_SOCKET_URL=http://89.130.195.161:3001
```

## Cómo acceden los usuarios externos

Los usuarios abren en su navegador:
```
http://89.130.195.161:3000/lobby
```

Desde ahí pueden:
1. **Registrarse** con email/contraseña
2. **Crear personajes** con el wizard interactivo
3. **Unirse a campañas** con el código que les des
4. **Crear campañas** (se vuelven másters automáticamente)

## Checklist antes de arrancar

- [x] Frontend configurado con IP pública en `.env.local`
- [x] Backend con CORS abierto (`FRONTEND_URL="*"`)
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

1. Abre: `http://89.130.195.161:3000/lobby`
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
- Con cookies HTTP-only, CORS no puede usar `origin: '*'`
- Los orígenes permitidos están en `backend/src/main.ts` (array `allowedOrigins`)
- Si cambias tu IP pública/local, actualiza el array y reinicia el backend
- Las cookies solo funcionan con orígenes explícitamente permitidos

## Conexión desde LAN (opcional)

Si quieres que usuarios en tu misma red local se conecten sin usar la IP pública:

1. Averigua tu IP local: `ipconfig` (Windows) / `ifconfig` (Linux/Mac)
2. Comparte: `http://TU_IP_LOCAL:3000/lobby`
3. Esto evita que el tráfico salga y vuelva a entrar por el router

## Seguridad

**Importante**:
- `FRONTEND_URL="*"` es permisivo — en producción real deberías especificar el dominio exacto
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
