/** dice.rules.ts — reglas puras de las tiradas a mano: "/d20", "/3d8+2" */
export const SUPPORTED_DICE = [2, 3, 4, 6, 8, 10, 12, 20, 100] as const;
export const MAX_DICE = 20;

const DICE_PATTERN = /^\/?(\d{0,3})d(\d{1,4})([+-]\d{1,3})?$/i;

export interface DiceCommand {
  count: number;
  sides: number;
  modifier: number;
}

/** Lo que pide el comando, o por qué no vale */
export function parseDice(command: string): DiceCommand | { error: string } {
  const match = DICE_PATTERN.exec(command.replace(/\s+/g, '').replace('−', '-'));
  if (!match) return { error: `No entiendo la tirada "${command.slice(0, 30)}". Ejemplos: /d20, /3d8 o /2d6+3.` };
  const [count, sides, modifier] = [match[1] === '' ? 1 : Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
  if (!SUPPORTED_DICE.includes(sides as (typeof SUPPORTED_DICE)[number])) {
    return { error: `No hay dados de ${sides} caras. Puedes usar: ${SUPPORTED_DICE.map((s) => 'd' + s).join(', ')}.` };
  }
  if (count < 1 || count > MAX_DICE) return { error: `Se tiran de 1 a ${MAX_DICE} dados a la vez.` };
  return { count, sides, modifier };
}

/** "3d8+2 (4 + 7 + 1)": con varios dados, lo que ha salido en cada uno; con uno y suma, también */
export function describeDice({ count, sides, modifier }: DiceCommand, rolls: number[]): string {
  const name = `${count > 1 ? count : ''}d${sides}${modifier > 0 ? `+${modifier}` : modifier < 0 ? `−${-modifier}` : ''}`;
  return count > 1 || modifier !== 0 ? `${name} (${rolls.join(' + ')})` : name;
}
