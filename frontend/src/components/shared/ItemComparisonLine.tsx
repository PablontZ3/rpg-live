import { ItemComparison } from '@/lib/itemComparison';

const format = (delta: number) => `${delta > 0 ? '+' : '−'}${Math.abs(delta).toLocaleString('es')}`;

/** Qué se gana y qué se pierde al cambiar lo puesto por otro objeto: "En vez de Cuero: Armadura +2 · DES −1" */
export function ItemComparisonLine({ comparison: { replaces, changes } }: { comparison: ItemComparison }) {
  return (
    <p className="text-xs font-mono text-parchment-500">
      {replaces.length > 0 ? `En vez de ${replaces.join(' y ')}: ` : 'No llevas nada ahí: '}
      {changes.length === 0 && 'mismas cifras'}
      {changes.map(({ label, delta }, i) => (
        <span key={label}>
          {i > 0 && ' · '}
          <span className={delta > 0 ? 'text-arcane-400' : 'text-ember-400'}>{label} {format(delta)}</span>
        </span>
      ))}
    </p>
  );
}
