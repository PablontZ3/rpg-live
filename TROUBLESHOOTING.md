# 🔧 Solución de Problemas Comunes

Guía rápida para resolver problemas frecuentes en RPG Live.

---

## 🔐 Problemas de Sesión

### ❌ "Estoy en el lobby sin haber iniciado sesión"

**Causa:** Tu navegador tiene guardado un token antiguo en localStorage después de limpiar la base de datos.

**Solución rápida:**

1. Abre la consola del navegador (F12)
2. Ve a la pestaña "Console"
3. Ejecuta:
   ```javascript
   localStorage.clear(); location.reload();
   ```

**Solución automática:**

Ahora el sistema detecta automáticamente tokens inválidos y los limpia. Solo recarga la página (F5).

---

### ❌ "Puedo acceder a URLs sin login"

**Verificar middleware:**

1. Asegúrate de que existe `frontend/src/middleware.ts`
2. Reinicia el servidor de Next.js:
   ```bash
   cd frontend
   npm run dev
   ```

---

## 🗄️ Problemas de Base de Datos

### ❌ "Error: Foreign key constraint"

**Causa:** Intentas borrar registros que tienen dependencias.

**Solución:** Usa el script de reset que limpia en el orden correcto:

```bash
cd backend
npm run reset-db --confirm        # Limpia todo
# O
npm run reset-game --confirm      # Mantiene usuarios
```

---

### ❌ "No puedo crear personajes / campañas"

**Verificar base de datos:**

```bash
cd backend
npm run check-users  # Ver usuarios existentes
```

**Si la BD está limpia pero aún hay problemas:**

1. Regenerar Prisma client:
   ```bash
   npm run prisma:generate
   ```

2. Reiniciar el servidor:
   ```bash
   npm run start:dev
   ```

---

## 🚫 Puerto 3001 en Uso

### ❌ "Error: EADDRINUSE :::3001"

**Solución automática:** El script ya mata el proceso automáticamente.

**Si persiste:**

```bash
# Encontrar proceso
netstat -ano | findstr :3001

# Matar proceso (reemplaza PID con el número que aparece)
taskkill //F //PID <PID>
```

---

## 📝 Revisión de Errores

### Ver errores actuales:

```bash
cd backend
cat logs/errors.log | tail -50
```

### Limpiar logs después de revisar:

```bash
npm run clear-logs
```

**💡 Tip:** Limpia los logs después de revisar errores para no volver a leer los mismos.

---

## 🔄 Flujo de Reset Completo

Cuando hayas hecho cambios importantes y quieras empezar de cero:

```bash
# 1. Limpiar base de datos
cd backend
npm run reset-db --confirm

# 2. Limpiar logs
npm run clear-logs

# 3. Limpiar localStorage del navegador
# En la consola del navegador (F12):
localStorage.clear(); location.reload();

# 4. Regenerar Prisma (si hubo cambios en schema.prisma)
npm run prisma:generate

# 5. Arrancar servidor
npm run start:dev

# 6. Arrancar frontend (otra terminal)
cd ../frontend
npm run dev
```

---

## 🧹 Comandos de Mantenimiento

```bash
# Backend
cd backend
npm run check-users          # Ver usuarios en BD
npm run reset-db --confirm   # Resetear BD completa
npm run reset-game --confirm # Mantener usuarios, borrar datos
npm run clear-logs           # Limpiar archivos de log
npm run start:dev            # Arrancar servidor

# Frontend
cd frontend
npm run dev                  # Arrancar Next.js
```

---

## 🆘 Problemas No Listados

Si encuentras un problema no listado aquí:

1. **Revisa logs:**
   ```bash
   cd backend
   cat logs/errors.log | tail -100
   ```

2. **Verifica estado:**
   ```bash
   npm run check-users      # Ver usuarios
   npx tsc --noEmit        # Verificar TypeScript
   ```

3. **Reset completo:**
   Sigue el "Flujo de Reset Completo" arriba.

---

## ✅ Checklist de Estado Saludable

El sistema está funcionando correctamente cuando:

- [ ] Backend arranca sin errores en puerto 3001
- [ ] Frontend arranca sin errores en puerto 3000
- [ ] Puedes registrar una cuenta nueva en `/lobby`
- [ ] No puedes acceder a `/master/` o `/player/` sin login
- [ ] Después del login, te redirige correctamente
- [ ] Logs están limpios (0 errores recientes)

---

## 📚 Documentación Adicional

- **Scripts de BD:** `backend/scripts/README.md`
- **Guía del Proyecto:** `CLAUDE.md`
- **Conexión Externa:** `CONEXION_EXTERNA.md`
