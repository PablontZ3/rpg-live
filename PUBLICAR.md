# Publicar RPG Live gratis en internet

La web y el servidor van juntos en **[Render](https://render.com)** (`render.yaml`), en una sola
dirección `https://….onrender.com`. La base de datos va en **[Neon](https://neon.com)**. Tu PC no hace falta.

## Pasos

### 1. La base de datos (Neon)

1. Crea una cuenta en <https://neon.com> y un proyecto nuevo. Elige la región de **Frankfurt**, la misma que usa Render aquí.
2. Pulsa **Connect** y copia la dirección que empieza por `postgresql://`.

Esa dirección lleva dentro la contraseña: pégala solo en Render. No la mandes por chat ni la subas al repositorio.

### 2. La web y el servidor (Render)

1. Crea una cuenta en <https://render.com>, entrando con GitHub.
2. Abre <https://render.com/deploy?repo=https://github.com/PablontZ3/rpg-live>
3. En `DATABASE_URL` pega la dirección de Neon. El resto ya viene puesto.
4. Comprueba que el plan es **Free** y confirma. La primera publicación tarda unos minutos.

Las tablas se crean solas. Al terminar, Render enseña la dirección: compártela y todos entran por `/lobby`.

<details>
<summary>Si Render pide una tarjeta en el paso 2</summary>

El plan gratuito no la necesita, pero hay quien la ha visto pedir al publicar desde un `render.yaml`.
Crea entonces el servicio a mano, con **New → Web Service**, este repositorio, el plan **Free** y la región de Frankfurt:

- **Build Command** y **Start Command**: copia `buildCommand` (en una sola línea) y `startCommand` de `render.yaml`
- **Health Check Path**: `/api/health/live`
- **Environment**: las variables de `render.yaml`. En `JWT_SECRET`, una cadena larga y aleatoria (Render tiene un botón para generarla)

</details>

## Qué esperar del plan gratuito

- **Se duerme tras 15 minutos sin tráfico** y el primero que entra espera cerca de un minuto. Una ventana
  abierta y conectada cuenta como tráfico, así que una pausa no lo duerme; con todos los móviles bloqueados, sí puede.
- **Si se reinicia a mitad de un combate**, el combate sigue donde estaba cuando alguien vuelve a entrar.
- **La base no caduca**: 1 GB y 100 horas de cómputo al mes, que dan para unas 400 horas de servidor despierto.
  No dejes una ventana abierta día y noche: si se agotan, la base se para hasta el mes siguiente.
- **Cualquiera con la dirección puede registrarse.** Pon contraseña a la campaña si no quieres desconocidos.

Los límites cambian: [Render](https://render.com/docs/free), [Neon](https://neon.com/pricing).

## Actualizar

El servicio está configurado para publicar lo que llega a `main` cuando pasan las comprobaciones de GitHub.
Compruébalo en Render, en **Events**. Si no ha empezado, pulsa **Manual Deploy**. Render solo publica por su
cuenta si tiene conectada tu cuenta de GitHub: con el repositorio puesto como dirección pública hay que
lanzarlo siempre a mano ([documentación de Render](https://render.com/docs/deploys)).

Las migraciones se aplican antes de cambiar de versión. Publicar reinicia el servidor: mejor no hacerlo ni
fusionar nada en mitad de una partida.

Las partidas de tu PC y las de internet son distintas: cada una tiene su base de datos.

Los scripts de `backend/scripts/` actúan sobre la base de `backend/.env`. No pongas ahí la dirección de Neon:
`reset-db` borraría las partidas de internet.

## Si algo falla

- **La publicación se para en `deploy-db`**: `DATABASE_URL` falta o está mal copiada. Corrígela en **Environment** y vuelve a publicar.
- **Ver si el servidor responde**: abre `/api/health` en la dirección de la web. Si dice `"status":"ok"`, el servidor y la base funcionan.
- **Errores al jugar**: los graves están en la pestaña **Logs** de Render. `logs/errors.log` se borra en cada reinicio.
