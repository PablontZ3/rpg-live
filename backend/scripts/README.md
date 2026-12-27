# Scripts de Mantenimiento

Este directorio contiene scripts de mantenimiento para base de datos y logs del proyecto RPG Live.

## Scripts Disponibles

---

### ⬆️ `update-database.ts` - Actualizar una Base con Partidas

Pone al día la base de datos **sin perder nada**: guarda una copia en `backups/`, arregla el historial de migraciones si hace falta, aplica las pendientes y comprueba el resultado. Si la copia falla, no toca la base.

```bash
npm run update-db
```

Usa el `pg_dump` de PostgreSQL. Si no lo encuentra, indica su ruta en la variable `PG_DUMP`. Para restaurar una copia en una base vacía: `pg_restore --no-owner -d <base> <archivo>`.

---

### 🌍 `deploy-database.ts` - Migraciones al Publicar en Internet

Lo ejecuta Render en cada publicación (`npm run deploy-db`). En tu PC usa `update-db`, que además hace copia de seguridad.

---

### 🧹 `clear-logs.ts` - Limpiar Archivos de Log

**Vacía los archivos de logs** para empezar con un log limpio después de revisar errores.

Limpia:
- ✅ `logs/errors.log` (errores de backend y frontend)
- ✅ `backend.log` (logs generales)

**Uso:**
```bash
# Desde backend/
npm run clear-logs

# O directamente con ts-node
npx ts-node scripts/clear-logs.ts
```

**✅ Ideal cuando:**
- Ya revisaste los errores del log
- Quieres empezar con un log limpio para debugging
- El archivo de logs está muy grande

**💡 Tip:** Ejecuta esto después de revisar errores para no volver a leer los mismos errores antiguos.

---

### 🗑️ `reset-database.ts` - Limpieza Completa

**Elimina TODOS los datos de la base de datos**, incluyendo:
- ✅ Todos los usuarios
- ✅ Todos los personajes
- ✅ Todas las campañas
- ✅ Todos los combates
- ✅ Todos los inventarios
- ✅ Todos los mensajes de chat
- ✅ Todos los eventos del juego

**Uso:**
```bash
# Desde backend/
npm run reset-db --confirm

# O directamente con ts-node
npx ts-node scripts/reset-database.ts --confirm
```

**⚠️ ADVERTENCIA:** Esta acción es IRREVERSIBLE. Usa este script cuando:
- Acabas de hacer cambios importantes al schema de Prisma
- Quieres empezar completamente de cero
- Tienes datos corruptos o inconsistentes

---

### 👥 `reset-database-keep-users.ts` - Limpieza de Datos de Juego

**Elimina datos de juego PERO MANTIENE las cuentas de usuario**, eliminando:
- ✅ Todos los personajes
- ✅ Todas las campañas
- ✅ Todos los combates
- ✅ Todos los inventarios
- ✅ Todos los mensajes de chat
- ✅ Todos los eventos del juego
- ❌ **NO elimina usuarios** (se mantienen intactos)

**Uso:**
```bash
# Desde backend/
npm run reset-game --confirm

# O directamente con ts-node
npx ts-node scripts/reset-database-keep-users.ts --confirm
```

**✅ Ideal cuando:**
- Quieres mantener las cuentas de usuario existentes
- Solo necesitas limpiar partidas/personajes viejos
- Los usuarios pueden seguir usando sus credenciales

---

## Seguridad

Ambos scripts requieren la flag `--confirm` para ejecutarse. Sin ella, solo muestran un mensaje de advertencia.

**Ejemplos sin confirmación (solo muestra advertencia):**
```bash
npm run reset-db        # Muestra advertencia, NO ejecuta
npm run reset-game      # Muestra advertencia, NO ejecuta
```

**Ejemplos con confirmación (EJECUTA la limpieza):**
```bash
npm run reset-db --confirm      # ⚠️ ELIMINA TODO
npm run reset-game --confirm    # ⚠️ ELIMINA DATOS DE JUEGO
```

---

## Cuándo Usar Cada Uno

### Usa `reset-db` (limpieza completa) cuando:
- ✅ Acabas de implementar correcciones importantes
- ✅ Cambiaste el schema de Prisma significativamente
- ✅ Quieres empezar completamente de cero
- ✅ Estás en desarrollo y no importa perder las cuentas

### Usa `reset-game` (mantener usuarios) cuando:
- ✅ Ya tienes usuarios registrados que quieres conservar
- ✅ Solo quieres limpiar partidas/personajes
- ✅ Estás en producción o testing con usuarios reales
- ✅ Los usuarios deben poder re-usar sus credenciales

---

## Orden de Ejecución Recomendado

Después de limpiar la base de datos, típicamente querrás:

```bash
# 1. Limpiar base de datos
npm run reset-db --confirm

# 2. Regenerar el cliente de Prisma (si hubo cambios en el schema)
npm run prisma:generate

# 3. (Opcional) Ejecutar seed si tienes datos iniciales
npm run prisma:seed

# 4. Arrancar el servidor
npm run start:dev
```

---

## Respaldo de Seguridad

Antes de ejecutar cualquier script de limpieza en producción, considera hacer un respaldo:

```bash
# PostgreSQL backup
pg_dump -U postgres rpg_live > backup_$(date +%Y%m%d_%H%M%S).sql

# Restaurar desde backup
psql -U postgres rpg_live < backup_20260824_123456.sql
```

---

## Verificación Post-Limpieza

Después de ejecutar cualquier script, verifica que la base de datos está limpia:

```bash
# Entrar a Prisma Studio
npx prisma studio

# O conectar con psql
psql -U postgres rpg_live
```

Comprueba que:
- Las tablas existen pero están vacías (o con usuarios si usaste `reset-game`)
- No hay errores de foreign keys
- Puedes crear nuevos registros sin problemas

---

## Troubleshooting

### Error: "Cannot delete... foreign key constraint"
Si ves este error, significa que el orden de eliminación no es correcto. Los scripts ya están ordenados correctamente, pero si modificas el schema, asegúrate de actualizar el orden.

### Error: "Cannot find module 'ts-node'"
Instala las dependencias de desarrollo:
```bash
npm install --save-dev ts-node @types/node
```

### El script no hace nada
Asegúrate de incluir la flag `--confirm`:
```bash
npm run reset-db --confirm
```
