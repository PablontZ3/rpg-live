/** Cómo pelea cada `behavior` de enemies.json, en cristiano. Réplica de backend/src/combat/enemy-ai.ts: si cambia uno, cambia el otro */
export const BEHAVIORS: Record<string, { name: string; how: string }> = {
  aggressive_weakest: { name: 'Agresivo', how: 'Va a por quien menos vida tiene.' },
  tank: { name: 'Tanque', how: 'Va a por quien tiene más cerca.' },
  coward: { name: 'Cobarde', how: 'Va a por quien menos vida tiene, y huye cuando está malherido.' },
  boss: { name: 'Jefe', how: 'Va a por quien más vida tiene.' },
  spellcaster: { name: 'Ataca de lejos', how: 'Se mantiene lejos y va a por quien menos vida tiene.' },
  support: { name: 'Cuida de los suyos', how: 'Cura y refuerza a los suyos desde atrás. Si nadie lo necesita, ataca.' },
  pack: { name: 'Caza en manada', how: 'Se echa sobre quien ya tiene encima a otro de los suyos.' },
  assassin: { name: 'Va a por el peor protegido', how: 'Busca a quien menos Armadura lleva.' },
  guardian: { name: 'Protege al más herido', how: 'Ataca a quien está más cerca de su compañero más malherido.' },
  berserker: { name: 'Furioso', how: 'Va a por quien tiene más cerca. Cuanto más herido está, más habilidades usa.' },
  erratic: { name: 'Imprevisible', how: 'Ataca a cualquiera, al azar.' },
};
