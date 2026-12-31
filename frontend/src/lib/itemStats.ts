// Función helper para formatear las estadísticas de un item de forma consistente

export const STAT_LABELS: Record<string, string> = {
  str: 'FUE',
  dex: 'DES',
  con: 'CON',
  int: 'INT',
  wis: 'SAB',
  cha: 'CAR',
  spd: 'VEL',
};

export interface ItemStat {
  label: string;
  value: string;
  type: 'stat' | 'armor' | 'equipment' | 'damage' | 'effect';
}

function describeUsable(usable: any, statusTemplates: any[]): { label: string; value: string } | null {
  const status = statusTemplates.find((s) => s.id === usable.statusId);
  const range = usable.range ? ` a ${usable.range} casillas` : '';
  const orAlly = usable.target === 'ally' ? ' (a ti o a un compañero)' : '';
  switch (usable.effect) {
    case 'heal':
      return { label: 'Cura', value: `${usable.value} HP${orAlly}` };
    case 'restore_mana':
      return { label: 'Restaura', value: `${usable.value} de maná o del recurso de tu clase${orAlly}` };
    case 'cure_status':
      return { label: 'Quita', value: `${status?.name ?? 'un estado'}${orAlly}` };
    case 'apply_status': {
      const turns = usable.duration ?? status?.defaultDuration;
      const who = usable.target === 'enemies_in_range' ? ` a los enemigos${range}` : usable.target === 'enemy' ? ` a un enemigo${range}` : '';
      return { label: 'Efecto', value: `${status?.name ?? 'Estado temporal'}${who}${turns ? ` (${turns} ${turns === 1 ? 'turno' : 'turnos'})` : ''}` };
    }
    case 'revive':
      return { label: 'Reanima', value: `a un compañero con el ${usable.hpPercent}% de su vida` };
    case 'teleport':
      return { label: 'Efecto', value: 'te aleja de los enemigos' };
    case 'damage':
      return { label: 'Daño', value: `${usable.value}${range}${usable.targetCategories ? ` (solo ${usable.targetCategories.join(', ')})` : ''}` };
    default:
      return null;
  }
}

/**
 * Extrae todas las estadísticas de un item en un formato consistente.
 * Retorna un array de objetos con label/value para mostrar en UI.
 */
export function getItemStats(item: any, statusTemplates: any[] = []): ItemStat[] {
  const stats: ItemStat[] = [];

  // 1. StatModifiers (FUE, DES, CON, etc.)
  if (item.statModifiers) {
    Object.entries(item.statModifiers).forEach(([key, value]) => {
      const label = STAT_LABELS[key] || key.toUpperCase();
      const numValue = value as number;
      stats.push({
        label,
        value: numValue >= 0 ? `+${numValue}` : `${numValue}`,
        type: 'stat',
      });
    });
  }

  // 2. Daño de arma
  if (item.equipable?.weaponDamage) {
    stats.push({
      label: 'Daño',
      value: item.equipable.weaponDamage,
      type: 'damage',
    });
  }

  if (item.equipable?.range) stats.push({ label: 'Alcance', value: `${item.equipable.range} casillas`, type: 'damage' });
  for (const hit of item.equipable?.onWeaponHit ?? []) {
    const name = statusTemplates.find((s) => s.id === hit.statusId)?.name ?? 'un estado';
    stats.push({ label: 'Al golpear', value: `${name} (${hit.duration} ${hit.duration === 1 ? 'turno' : 'turnos'})`, type: 'effect' });
  }
  if (item.equipable?.lifeSteal) stats.push({ label: 'Robo de vida', value: `${Math.round(item.equipable.lifeSteal * 100)} %`, type: 'effect' });
  if (item.equipable?.regeneration) stats.push({ label: 'Regenera', value: `${item.equipable.regeneration} de vida por turno`, type: 'effect' });

  if (item.equipable?.heavy) stats.push({ label: 'Peso', value: 'pesado', type: 'effect' });

  // 3. Bonus de armadura (defensa física)
  if (item.equipable?.armorBonus) {
    stats.push({
      label: 'Armadura',
      value: `+${item.equipable.armorBonus}`,
      type: 'armor',
    });
  }

  // 4. Bonus de equipo (defensa mágica)
  if (item.equipable?.equipmentBonus) {
    stats.push({
      label: 'Def. Mágica',
      value: `+${item.equipable.equipmentBonus}`,
      type: 'equipment',
    });
  }

  // 5. Efectos de usables
  if (item.usable) {
    const effect = describeUsable(item.usable, statusTemplates);
    if (effect) stats.push({ ...effect, type: 'effect' });
  }

  return stats;
}

/**
 * Formatea las stats de un item en una sola línea compacta
 * Ejemplo: "FUE: +2, DES: +1" o "Armadura: +5, Def. Mágica: +3"
 */
export function formatItemStatsInline(item: any): string {
  const stats = getItemStats(item);
  if (stats.length === 0) return '';
  return stats.map(s => `${s.label}: ${s.value}`).join(', ');
}

/**
 * Formatea las stats de un item en líneas separadas para tooltips
 * Ejemplo: "FUE: +2\nDES: +1\nArmadura: +5"
 */
export function formatItemStatsMultiline(item: any, statusTemplates: any[] = []): string {
  const stats = getItemStats(item, statusTemplates);
  if (stats.length === 0) return '';
  return stats.map(s => `${s.label}: ${s.value}`).join('\n');
}
