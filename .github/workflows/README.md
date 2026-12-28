# GitHub Actions Workflows

Este directorio contiene los workflows de CI/CD para el proyecto RPG Live.

## Workflows disponibles

### `ci.yml` - Integración Continua Principal
Ejecuta checks completos en backend y frontend en paralelo:
- **Backend**: TypeScript compilation + tests unitarios con cobertura
- **Frontend**: TypeScript compilation + build check
- **Trigger**: Push o PR a `main` o `develop`
- Render espera a que pase antes de publicar lo que llega a `main` (`render.yaml`)

### `backend-test.yml` - Tests de Backend
Ejecuta solo los checks del backend (útil para branches de desarrollo):
- TypeScript compilation check
- Tests unitarios con Jest
- Coverage report, con subida opcional a Codecov (si falla, no bloquea)
- **Trigger**: Push o PR a `main`/`develop` que modifique archivos en `backend/`

### `frontend-test.yml` - Tests de Frontend
Ejecuta solo los checks del frontend:
- TypeScript compilation check
- Build completo de Next.js
- **Trigger**: Push o PR a `main`/`develop` que modifique archivos en `frontend/`

### `backup-database.yml` - Copia diaria de la base
Guarda en Neon una copia de la base de la web, que se borra sola a los 7 días:
- Necesita el secreto `NEON_API_KEY`. Pasos en `PUBLICAR.md`
- **Trigger**: cada madrugada, o a mano desde **Actions**

## Estructura de jobs

Los jobs de comprobación siguen la misma estructura:
1. **Checkout** del código
2. **Setup Node.js 20** con cache de npm
3. **Install dependencies** (con `--legacy-peer-deps` en backend por Swagger)
4. **TypeScript check** con `tsc --noEmit`
5. **Tests/Build** según el componente

## Requisitos

- Node.js 20 (Render publica con la 22, ver `render.yaml`)
- npm (lock files presentes en ambos directorios)

## Configuración

Los workflows están configurados para:
- **Cache**: npm dependencies para acelerar builds
- **Matrix builds**: No usado actualmente (solo Node 20)
- **Fail-fast**: Backend y frontend se ejecutan independientemente
- **Coverage**: Backend genera reportes de cobertura

## Próximos pasos

Para mejorar la CI/CD en el futuro:
- [ ] Añadir tests de integración con base de datos de pruebas (PostgreSQL en Docker)
- [ ] Configurar Codecov para tracking de cobertura
- [ ] Añadir linting (ESLint) y formatting (Prettier) checks
- [ ] Notificaciones de Slack/Discord en fallos
