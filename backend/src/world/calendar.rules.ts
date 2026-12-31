/**
 * calendar.rules.ts — qué día es en una partida (sin NestJS ni Prisma). Cada
 * campaña lleva su cuenta de días desde que empezó; el calendario está en
 * content/calendar.json.
 */
export interface Calendar {
  id: string;
  /** En qué año empiezan las campañas, el primer día de la primera estación */
  year: number;
  seasons: { name: string; days: number }[];
}

/** «día 12 de primavera de 1150». `days` son los que han pasado desde el principio, con decimales */
export function dateText(days: number, { year, seasons }: Calendar): string {
  const yearLength = seasons.reduce((sum, s) => sum + s.days, 0);
  const whole = Math.floor(days + 1e-6);
  let left = whole % yearLength;
  for (const { name, days: length } of seasons) {
    if (left < length) return `día ${left + 1} de ${name} de ${year + Math.floor(whole / yearLength)}`;
    left -= length;
  }
  return '';
}

/** Cuántos días han pasado en la partida desde ese momento de verdad */
export const daysSince = (log: { days: number; createdAt: Date }[], when: Date) => log.reduce((sum, l) => (l.createdAt > when ? sum + l.days : sum), 0);

/** Errores típicos al editar calendar.json a mano */
export function calendarProblems(calendars: Calendar[]): string[] {
  return calendars.length === 0 ? ['calendar.json: hace falta un calendario']
    : calendars.filter(({ year, seasons }) => !Number.isInteger(year) || !seasons?.length || seasons.some((s) => !s.name || !(Number.isInteger(s.days) && s.days > 0)))
      .map(({ id }) => `calendar.json, "${id}": necesita \`year\` y \`seasons\`, cada una con \`name\` y \`days\``);
}
