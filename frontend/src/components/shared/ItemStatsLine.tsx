import { getItemStats } from '@/lib/itemStats';

/** Lo que hace un objeto, en una línea: "Daño: 1d8+FUE · DES: +1" */
export function ItemStatsLine({ def, statusTemplates }: { def: any; statusTemplates: any[] }) {
  const stats = def ? getItemStats(def, statusTemplates) : [];
  if (stats.length === 0) return null;
  return <p className="text-xs text-arcane-400 font-mono">{stats.map((s) => `${s.label}: ${s.value}`).join(' · ')}</p>;
}
