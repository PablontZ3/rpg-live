/** Colores de los equipos de un combate entre jugadores; con más equipos que colores, se repiten */
const TEAM_STYLES = [
  { cell: 'border-arcane-500 bg-arcane-900/20', text: 'text-arcane-400' },
  { cell: 'border-ember-500 bg-ember-900/20', text: 'text-ember-400' },
  { cell: 'border-gold-600 bg-stone-800', text: 'text-gold-500' },
  { cell: 'border-parchment-500 bg-stone-800', text: 'text-parchment-300' },
];

export const teamStyle = (team: number) => TEAM_STYLES[(team - 1) % TEAM_STYLES.length];
