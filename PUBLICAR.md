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

## Entrar con Google, Discord o Twitch (opcional)

Las tres son gratis. Cada botón aparece solo cuando sus dos claves están en Render; sin ellas se entra con el correo, como siempre.

En cada plataforma creas una aplicación, registras la **dirección de retorno** y te da un identificador y un
secreto. Cambia `rpg-live.onrender.com` por tu dirección si es otra; tiene que ser idéntica, sin barra al final.

| Plataforma | Dónde | Dirección de retorno |
| --- | --- | --- |
| Google | <https://console.cloud.google.com/auth/clients> | `https://rpg-live.onrender.com/api/auth/oauth/google/callback` |
| Discord | <https://discord.com/developers/applications> | `https://rpg-live.onrender.com/api/auth/oauth/discord/callback` |
| Twitch | <https://dev.twitch.tv/console/apps> | `https://rpg-live.onrender.com/api/auth/oauth/twitch/callback` |

- **Google**: crea un proyecto y rellena el nombre de la aplicación y tu correo, con público **Externo**. Luego crea un
  cliente de tipo **Aplicación web** y pega la dirección en **URI de redireccionamiento autorizados** (no en
  «Orígenes de JavaScript»). En **Público**, pulsa **Publicar aplicación**. No subas un logo: eso pide una verificación.
- **Discord**: **New Application**, y en **OAuth2** añade la dirección en **Redirects** y guarda. Ahí mismo están
  **Client ID** y **Client Secret** (**Reset Secret** para verlo).
- **Twitch**: necesita la verificación en dos pasos activada en tu cuenta. **Register Your Application**, con la
  dirección en **OAuth Redirect URLs**. El secreto sale en **Manage → New Secret**.

Después, en Render, abre el servicio → **Environment**, añade las que tengas y guarda:

```
GOOGLE_CLIENT_ID      GOOGLE_CLIENT_SECRET
DISCORD_CLIENT_ID     DISCORD_CLIENT_SECRET
TWITCH_CLIENT_ID      TWITCH_CLIENT_SECRET
```

Los secretos van solo en Render: ni en el chat ni en el repositorio, que es público. Al guardar se reinicia el
servidor, así que mejor fuera de una partida.

## Qué esperar del plan gratuito

- **Se duerme tras 15 minutos sin tráfico** y el primero que entra espera cerca de un minuto. Una ventana
  abierta y conectada cuenta como tráfico, así que una pausa no lo duerme; con todos los móviles bloqueados, sí puede.
- **Si se reinicia a mitad de un combate**, el combate sigue donde estaba cuando alguien vuelve a entrar.
- **La base no caduca**: 1 GB y 100 horas de cómputo al mes, que dan para unas 400 horas de servidor despierto.
  No dejes una ventana abierta día y noche: si se agotan, la base se para hasta el mes siguiente.
- **Render deja mandar 5 GB al mes** y, sin tarjeta puesta, para la web hasta el mes siguiente si se pasan. Un combate de
  cinco rondas con seis pantallas abiertas gasta alrededor de 1 MB. Se mira en Render, en **Billing**.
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

## Copias de seguridad

- **Lo de las últimas 6 horas** se puede recuperar siempre: Neon guarda ese historial en su plan gratuito.
- **Lo anterior**, con la copia diaria: `.github/workflows/backup-database.yml` guarda cada madrugada una copia dentro
  de Neon, llamada `copia-<fecha>`, que se borra sola a los 7 días. Los datos no salen de Neon.

### Activar la copia diaria

1. En Neon, abre la organización → **Settings** → **API keys** → **Create new** → **Project-scoped**, y elige el
   proyecto de la web. Copia la clave: solo se enseña una vez.
2. En GitHub, abre el repositorio → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
   Nombre: `NEON_API_KEY`. Valor: la clave.
3. Para probarla, **Actions** → **Copia diaria de la base** → **Run workflow**. La copia sale en Neon, en **Branches**.

La clave permite cambiar y borrar la base de la web: no la pongas en ningún otro sitio. Si se usa otro proyecto de
Neon, cambia su identificador en `BRANCHES_URL`.

GitHub avisa por correo si una copia falla, y desactiva las tareas diarias de un repositorio público tras
[60 días sin cambios](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule):
se vuelven a activar en **Actions**.

### Recuperar

Restaurar devuelve **toda** la base a ese momento: lo que haya jugado cualquiera después se pierde. Para un solo
personaje es mejor mirarlo en la copia y devolverlo a mano.

1. Que no haya nadie jugando.
2. En Neon, **Backup & Restore**: para las últimas 6 horas, elige la hora en **From history**. Para una copia diaria,
   quítale antes la fecha de borrado en **Branches** y elígela en **From another branch**.
3. Neon guarda aparte lo que había, en una rama `production_old_…`, y la web sigue con la misma dirección.

## Si algo falla

- **La publicación se para en `deploy-db`**: `DATABASE_URL` falta o está mal copiada. Corrígela en **Environment** y vuelve a publicar.
- **Google, Discord o Twitch dicen que la dirección de retorno no es válida** (`redirect_uri_mismatch`, `Invalid OAuth2 redirect_uri`): no está registrada tal cual sale en la tabla de arriba.
- **Vuelve de la plataforma y dice que no se ha podido entrar**: casi siempre, el secreto está mal copiado. El motivo sale en **Logs**, en «Entrar con…».
- **Ver si el servidor responde**: abre `/api/health` en la dirección de la web. Si dice `"status":"ok"`, el servidor y la base funcionan.
- **Errores al jugar**: los graves están en la pestaña **Logs** de Render. `logs/errors.log` se borra en cada reinicio.
