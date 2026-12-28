# DEPRECATED

Esta interfaz de pantalla grande `/screen/[code]` está **deprecated** y ya no recibe actualizaciones.

## Motivo

La funcionalidad del mapa táctico y visualización de combate ahora está integrada directamente en las interfaces principales:

- **Pantalla de jugador** (`/player/[code]`): 
  - Pestaña "Mapa" con grid interactivo 10×10
  - Movimiento manual por clic durante tu turno
  - Indicadores de ataques de oportunidad
  - Toda la información de combate visible

- **Pantalla de master** (`/master/[code]`):
  - Botón "Ver Mapa" en el panel de combate
  - Vista expandida del grid táctico
  - Visualización de todas las posiciones en tiempo real
  - Controles de ajuste de HP y fin de turno

## Estado

- **Mantenido por compatibilidad**: El código sigue funcionando y no se eliminará
- **Quién puede abrirla**: cualquiera con el código de sala, salvo en campañas con contraseña, que exigen la sesión de un participante
- **Sin actualizaciones futuras**: Nuevas features (movimiento manual, ataques de oportunidad, mejoras visuales) NO se añaden aquí
- **Recomendación**: Usa `/player/[code]` o `/master/[code]` con sus vistas de mapa integradas

## Migración recomendada

Si actualmente usas `/screen/[code]` en una TV o proyector:

1. **Para visualización pasiva**: Abre `/player/[code]` con la cuenta de un jugador de la campaña, en pantalla completa (F11). La pestaña "Mapa" sale al empezar un combate

2. **Para el master**: Usa `/master/[code]` con un monitor/proyector secundario
   - Ventaja: Vista de mapa + controles en la misma pantalla
   - Ventaja: Sincronización instantánea

## Fecha de deprecation

**2026-08-24** — Tras implementación de sistema de combate táctico integrado
