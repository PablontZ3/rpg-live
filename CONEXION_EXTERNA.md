# Configuración para Conexión Externa

## IP Pública configurada
**89.130.195.161**

## Puertos abiertos en el router
- **3000** → Frontend (Next.js)
- **3001** → Backend (NestJS + Socket.IO)

## Configuración aplicada

### Backend
- CORS: `FRONTEND_URL="*"` (permite conexiones desde cualquier origen)
- Puerto: 3001

### Frontend
- API: `http://89.130.195.161:3001/api`
- WebSockets: `http://89.130.195.161:3001`

## Cómo acceder desde fuera

Los usuarios externos abren en su navegador:
```
http://89.130.195.161:3000
```

## Checklist antes de probar

- [x] Frontend configurado con IP pública
- [x] Backend con CORS abierto
- [x] Puerto 3000 abierto en router → tu PC
- [x] Puerto 3001 abierto en router → tu PC
- [x] Firewall de Windows permite entrantes en 3000 y 3001
- [x] Backend corriendo: `cd backend && npm run start:dev`
- [x] Frontend corriendo: `cd frontend && npm run dev`

## Comandos para arrancar

```bash
# Terminal 1 - Backend
cd backend
npm run start:dev

# Terminal 2 - Frontend
cd frontend
npm run dev
```

## Verificación local antes de abrir puertos

Antes de que alguien externo pruebe, verifica tú localmente:
```
http://89.130.195.161:3000
```

Si funciona desde tu propia red, debería funcionar desde fuera una vez los puertos estén abiertos.

## Firewall de Windows

Si Windows bloquea, ejecuta como administrador:
```powershell
netsh advfirewall firewall add rule name="RPG Live Frontend" dir=in action=allow protocol=TCP localport=3000
netsh advfirewall firewall add rule name="RPG Live Backend" dir=in action=allow protocol=TCP localport=3001
```
