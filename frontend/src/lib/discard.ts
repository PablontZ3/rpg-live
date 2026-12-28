/** Antes de cerrar una ventana con algo a medias: `true` si se puede cerrar */
export const canDiscard = (isDirty: boolean) => !isDirty || confirm('¿Cerrar sin terminar? Se pierde lo que has puesto aquí.');
