# Scripts de mantenimiento

Se ejecutan desde `backend/`. Todos los de base de datos actúan sobre la de `DATABASE_URL` en `backend/.env`: **comprueba cuál es antes de borrar nada**, y no pongas ahí la de internet.

| Comando | Qué hace | ¿Borra datos? |
| --- | --- | --- |
| `npm run update-db` | Copia de seguridad y actualización de una base con partidas | No |
| `npm run deploy-db` | Aplica las migraciones al publicar en internet. Lo usa Render | No |
| `npm run check-users` | Lista los usuarios, con su rol y fecha de alta | No |
| `npm run clear-logs` | Vacía `logs/errors.log` y `backend.log` | Solo los logs |
| `npm run reset-game -- --confirm` | Borra personajes, campañas y combates, y **conserva las cuentas** | **Sí** |
| `npm run reset-db -- --confirm` | Lo borra **todo**, cuentas incluidas | **Sí** |
| `npm run prisma:seed` | Crea datos de ejemplo | No |
| `npm run balance` | Simula miles de combates para medir el equilibrio. No usa la base de datos | No |

## Actualizar una base con partidas: `update-db`

Guarda una copia en `backups/`, arregla el historial de migraciones si hace falta, aplica las pendientes y comprueba el resultado. Si la copia falla, no toca la base. Se puede repetir las veces que haga falta.

Usa el `pg_dump` de PostgreSQL. Si no lo encuentra, indica su ruta en la variable `PG_DUMP`.

Para restaurar una copia en una base vacía:

```bash
pg_restore --no-owner -d <base> <archivo>
```

## Borrar datos: `reset-game` y `reset-db`

No se puede deshacer. Haz antes una copia: `npm run update-db` guarda una en `backups/`.

Sin `--confirm` solo enseñan una advertencia. Los dos guiones sueltos de `-- --confirm` hacen falta: sin ellos, npm 12 da error. Si aun así solo sale la advertencia, ejecuta el script directamente:

```bash
npx ts-node scripts/reset-database-keep-users.ts --confirm   # reset-game
npx ts-node scripts/reset-database.ts --confirm              # reset-db
```

Después de `reset-db`, quien tuviera la sesión abierta tendrá que pulsar **Cerrar sesión** y crear su cuenta otra vez.

Si añades una tabla a `schema.prisma`, comprueba que estos dos scripts también la vacían: o se borra en cascada, o hay que añadirla en el orden correcto.

## Datos de ejemplo: `prisma:seed`

Crea la sala `DEMO-01`, un máster (`dm@example.com`) y un jugador (`player@example.com`), los dos con la contraseña `demo1234`. Como es pública, úsalo solo en una base de pruebas, nunca en la de internet. Cada vez que se ejecuta añade otros dos enemigos a la sala.

## Medir el equilibrio: `balance`

Juega en memoria los encuentros de `scripts/balance/encounters.json` con las reglas y el contenido reales, y enseña victorias, rondas, caídos y daño por clase y nivel.

```bash
npm run balance                 # 300 combates por encuentro, menos de un minuto
npm run balance -- 1000 5,10    # 1000 por encuentro, solo niveles 5 y 10
npm run balance -- 300 5 novatos   # con poco equipo y decisiones a medias
npm run balance -- 300 5 novatos mapas   # cada combate, en uno de los mapas hechos
npm run balance -- 300 5 novatos generados   # cada combate, en un mapa generado al azar
npm run balance -- 60 1,3,16 novatos aventuras   # los combates de las aventuras de esos niveles mínimos, cada uno en su mapa; con `llano` al final, sin él
npm run balance -- 300 5 novatos generados formacion   # con los de cuerpo a cuerpo delante y los demás detrás
```

Mide siempre con los dos tipos de jugador: sin `novatos` eligen casi siempre lo mejor y llevan equipo de su nivel, y una mesa real queda más cerca de `novatos`. En los dos casos empiezan descansados. Con 300 combates, una diferencia entre clases de menos de 5 puntos es ruido. Junta varios cambios antes de volver a medir.
