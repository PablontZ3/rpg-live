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
- **Sin actualizaciones futuras**: Nuevas features (movimiento manual, ataques de oportunidad, mejoras visuales) NO se añaden aquí
- **No sincronizado**: Puede que no refleje cambios de estado tan rápidamente como las otras interfaces
- **Recomendación**: Usa `/player/[code]` o `/master/[code]` con sus vistas de mapa integradas

## Migración recomendada

Si actualmente usas `/screen/[code]` en una TV o proyector:

1. **Para visualización pasiva**: Usa `/player/[code]` de cualquier personaje de la campaña en modo pantalla completa (F11)
   - Ventaja: Ves el mapa táctico completo
   - Ventaja: Actualizaciones en tiempo real
   
2. **Para el master**: Usa `/master/[code]` con un monitor/proyector secundario
   - Ventaja: Vista de mapa + controles en la misma pantalla
   - Ventaja: Sincronización instantánea

## Fecha de deprecation

**2026-08-24** — Tras implementación de sistema de combate táctico integrado

## Referencias a esta interfaz

Las referencias a `/screen/[code]` han sido eliminadas de:
- Header del panel de master
- Documentación principal (README.md, CLAUDE.md)
- Tutoriales y flujos de inicio

Si encuentras alguna referencia activa en el código o documentación, puede ser removida sin problema.
