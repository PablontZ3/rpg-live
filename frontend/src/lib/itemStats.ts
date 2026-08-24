// Función helper para formatear las estadísticas de un item de forma consistente

const STAT_LABELS: Record<string, string> = {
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

/**
 * Extrae todas las estadísticas de un item en un formato consistente.
 * Retorna un array de objetos con label/value para mostrar en UI.
 */
export function getItemStats(item: any): ItemStat[] {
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
    if (item.usable.effect === 'heal') {
      stats.push({
        label: 'Cura',
        value: `${item.usable.value} HP`,
        type: 'effect',
      });
    } else if (item.usable.effect === 'restore_mana') {
      stats.push({
        label: 'Restaura',
        value: `${item.usable.value} MP`,
        type: 'effect',
      });
    } else if (item.usable.effect === 'cure_status') {
      stats.push({
        label: 'Cura',
        value: item.usable.statusId,
        type: 'effect',
      });
    } else if (item.usable.effect === 'buff') {
      stats.push({
        label: 'Efecto',
        value: 'Buff temporal',
        type: 'effect',
      });
    }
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
export function formatItemStatsMultiline(item: any): string {
  const stats = getItemStats(item);
  if (stats.length === 0) return '';
  return stats.map(s => `${s.label}: ${s.value}`).join('\n');
}
