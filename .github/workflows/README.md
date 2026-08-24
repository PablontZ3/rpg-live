# GitHub Actions Workflows

Este directorio contiene los workflows de CI/CD para el proyecto RPG Live.

## Workflows disponibles

### `ci.yml` - Integración Continua Principal
Ejecuta checks completos en backend y frontend en paralelo:
- **Backend**: TypeScript compilation + tests unitarios con cobertura
- **Frontend**: TypeScript compilation + build check
- **Trigger**: Push o PR a `main` o `develop`

### `backend-test.yml` - Tests de Backend
Ejecuta solo los checks del backend (útil para branches de desarrollo):
- TypeScript compilation check
- Tests unitarios con Jest
- Coverage report (opcional: subida a Codecov)
- **Trigger**: Push o PR a `main`/`develop` que modifique archivos en `backend/`

### `frontend-test.yml` - Tests de Frontend
Ejecuta solo los checks del frontend:
- TypeScript compilation check
- Build completo de Next.js
- **Trigger**: Push o PR a `main`/`develop` que modifique archivos en `frontend/`

## Estructura de jobs

Todos los workflows siguen la misma estructura:
1. **Checkout** del código
2. **Setup Node.js 20** con cache de npm
3. **Install dependencies** (con `--legacy-peer-deps` en backend por Swagger)
4. **TypeScript check** con `tsc --noEmit`
5. **Tests/Build** según el componente

## Requisitos

- Node.js 20
- npm (lock files presentes en ambos directorios)

## Configuración

Los workflows están configurados para:
- **Cache**: npm dependencies para acelerar builds
- **Matrix builds**: No usado actualmente (solo Node 20)
- **Fail-fast**: Backend y frontend se ejecutan independientemente
- **Coverage**: Backend genera reportes de cobertura (25 tests unitarios)

## Próximos pasos

Para mejorar la CI/CD en el futuro:
- [ ] Añadir tests de integración con base de datos de pruebas (PostgreSQL en Docker)
- [ ] Configurar Codecov para tracking de cobertura
- [ ] Añadir linting (ESLint) y formatting (Prettier) checks
- [ ] Añadir deployment automático a staging/production
- [ ] Notificaciones de Slack/Discord en fallos
