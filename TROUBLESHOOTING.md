# Solución de problemas comunes

Los comandos se escriben en una terminal abierta en la carpeta del proyecto. Donde cambian, se da el de PowerShell (Windows) y el de Linux o Mac.

- [Sesión](#sesión)
- [El servidor no arranca](#el-servidor-no-arranca)
- [Base de datos](#base-de-datos)
- [La web no conecta con el servidor](#la-web-no-conecta-con-el-servidor)
- [Durante la partida](#durante-la-partida)
- [La versión publicada en internet](#la-versión-publicada-en-internet)
- [Ver los errores](#ver-los-errores)
- [Empezar de cero](#empezar-de-cero)

---

## Sesión

### "Tu sesión ha caducado" o la web te devuelve al inicio de sesión

La sesión dura 7 días. También deja de valer si se cambia `JWT_SECRET`. Vuelve a entrar.

### Tras borrar la base de datos no sale nada y crear un personaje falla

El navegador conserva la sesión de una cuenta que ya no existe: las listas salen vacías y crear algo responde "Algo ha fallado en el servidor". Pulsa **Cerrar sesión** y crea la cuenta otra vez.

Si algo se queda raro después de borrar la base, abre la consola del navegador (F12) y ejecuta:

```javascript
localStorage.clear(); location.reload();
```

### Se puede abrir `/master/...` o `/player/...` sin haber entrado

Es normal: la página carga y pide iniciar sesión. Los datos los protege el servidor, que comprueba en cada petición quién eres y si la campaña es tuya.

---

## El servidor no arranca

### Falla `npm install` o `npm ci` en `backend/`

Hay un conflicto conocido entre versiones de NestJS. Usa:

```bash
npm ci --legacy-peer-deps
```

### `EADDRINUSE :::3001` (puerto en uso)

`npm run start:dev` ya cierra lo que hubiera en el 3001. Si sigue ocupado:

```powershell
# PowerShell
netstat -ano | findstr :3001
taskkill /F /PID <el número de la última columna>
```

```bash
# Linux o Mac
npx kill-port 3001
```

### El backend no arranca: `JwtStrategy requires a secret or key`

Falta `JWT_SECRET` en `backend/.env`. Copia `backend/.env.example` como `backend/.env`, pon un valor propio, largo y aleatorio, y reinicia el backend. Si registrarse o entrar falla con `secretOrPrivateKey must have a value`, la causa es la misma.

### Avisos al arrancar sobre `skills.json`, `classes.json`...

Hay un id mal escrito o un campo que falta en ese archivo. El aviso dice cuál. El formato está en `backend/content/README.md`.

---

## Base de datos

### `Can't reach database server`

PostgreSQL no está en marcha o `DATABASE_URL` (`backend/.env`) no es correcta.

### Falta una tabla o una columna (`does not exist in the current database`)

La base es de una versión anterior. Actualízala sin perder nada:

```bash
cd backend
npm run update-db
```

Antes guarda una copia en `backend/backups/`. Si dice que no encuentra `pg_dump`, indica su ruta en la variable `PG_DUMP` y repite:

```powershell
$env:PG_DUMP = "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe"
npm run update-db
```

### Errores `P3005` o `P3009` al migrar

El historial de migraciones está incompleto o a medias. `npm run update-db` también lo arregla.

**No uses `prisma migrate dev` ni `prisma migrate reset` en una base con partidas**: pueden borrarla entera.

### Prisma no reconoce un campo que sí está en `schema.prisma`

```bash
cd backend
npm run prisma:generate
```

Y reinicia el backend.

---

## La web no conecta con el servidor

1. Comprueba que el backend responde: <http://localhost:3001/api/health> debe decir `"status":"ok"`.
2. Borra `frontend/.env.local` si existe: suele tener una dirección antigua. Sin él, la web llama al puerto 3001 de la máquina desde la que se abre.
3. Si la web y el backend están en dominios distintos, añade el de la web a `FRONTEND_URL` en `backend/.env` y reinicia. Un error de CORS en la consola del navegador apunta a esto.

Para jugar desde fuera de tu red, ver `CONEXION_EXTERNA.md`.

---

## Durante la partida

### "Sin conexión con el servidor: no se ha enviado"

Lo que hiciste no llegó, y no se enviará solo al volver la conexión. Espera a que desaparezca el aviso y repítelo.

### El combate parece parado

Le toca a alguien que no está conectado. Al minuto pasa su turno solo, si hay otro jugador en pie y conectado; si entra y sale sin parar, el minuto es la suma de sus cortes. El máster puede pasarlo antes desde su panel.

### No me deja hacer algo en la tienda, repartir atributos o cambiar de equipo

- Comprar, vender, dar y fabricar solo se puede fuera de combate y con la partida en marcha
- Los atributos no se reparten durante un combate
- En combate, cambiar de equipo o usar un objeto es la acción secundaria de tu turno

### No puedo cambiar nada en la campaña

Está terminada: solo se consulta. El máster puede reabrirla. En pausa no se pueden empezar combates.

---

## La versión publicada en internet

- **Tarda en abrir la primera vez**: el servidor gratuito se duerme tras 15 minutos sin nadie y necesita hasta un minuto para despertar
- **No sale el último cambio**: mira en Render, en **Events**, si la publicación ha empezado, ha terminado o ha fallado. Si no ha empezado, pulsa **Manual Deploy** (ver `PUBLICAR.md`)

Más en `PUBLICAR.md`.

---

## Ver los errores

En tu PC, los del servidor y los de la web se guardan en `backend/logs/errors.log`:

```powershell
# PowerShell, desde backend/
Get-Content logs/errors.log -Tail 50
```

```bash
# Linux o Mac, desde backend/
tail -50 logs/errors.log
```

Después de revisarlos, `npm run clear-logs` lo vacía. En la versión publicada, mira la pestaña **Logs** de Render.

---

## Empezar de cero

**Borra los datos y no se puede deshacer.** Actúa sobre la base de `backend/.env`; compruébalo antes.

```bash
cd backend
npm run reset-game -- --confirm   # borra partidas y personajes, conserva las cuentas
npm run reset-db -- --confirm     # lo borra todo
```

Si solo enseña la advertencia, o para más detalles, ver `backend/scripts/README.md`.
