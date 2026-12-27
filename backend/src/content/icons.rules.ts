/** Reglas puras de los dibujos de content/icons.json y de los retratos de customization.json */

/** Un dibujo es el atributo `d` de un SVG de 512×512 de un solo trazado */
export const SVG_PATH = /^[Mm][\d\s,.\-+a-zA-Z]+$/;
export const DEFAULT_ICON = 'default';

/** Errores típicos al editar icons.json o el campo `icon` de enemies.json a mano */
export function iconProblems(icons: { id: string; path?: string }[], enemies: { id: string; icon?: string }[]): string[] {
  const ids = new Set(icons.map((i) => i.id));
  return [
    ...icons.filter((i) => !SVG_PATH.test(i.path ?? '')).map((i) => `icons.json, "${i.id}": \`path\` debe ser el atributo \`d\` de un SVG`),
    ...(ids.has(DEFAULT_ICON) ? [] : [`icons.json: falta el dibujo "${DEFAULT_ICON}", el de quien no tiene otro`]),
    ...enemies.filter((e) => e.icon && !ids.has(e.icon)).map((e) => `enemies.json, "${e.id}": no existe el icono "${e.icon}"`),
  ];
}
