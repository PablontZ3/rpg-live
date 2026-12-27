interface ActionSlot {
  key: string;
  label: string;
  used: boolean;
  icon: string;
}

interface ActionTrackerProps {
  usedMainAction: boolean;
  usedSecondaryAction: boolean;
  movementLeft: number;
  /** Acciones extra futuras (pasivas, objetos, efectos) — vacío hoy, listo para ampliarse */
  extraActions?: ActionSlot[];
}

/**
 * ActionTracker
 * ---------------------------------------------------------------------------
 * Indicador visual de qué le queda por hacer a un personaje en su turno.
 * Deliberadamente basado en una lista de "slots" en vez de dos booleanos
 * sueltos, para que añadir una acción extra (una pasiva que da una acción
 * bonus, una poción que otorga una acción rápida, etc.) sea solo añadir un
 * elemento a `extraActions` — no rediseñar el componente.
 */
export function ActionTracker({ usedMainAction, usedSecondaryAction, movementLeft, extraActions = [] }: ActionTrackerProps) {
  const slots: ActionSlot[] = [
    { key: 'main', label: 'Acción principal', used: usedMainAction, icon: '⚔' },
    { key: 'secondary', label: 'Acción secundaria', used: usedSecondaryAction, icon: '🎒' },
    ...extraActions,
  ];

  return (
    <div data-tour="action-tracker" className="flex items-center gap-4 font-mono text-xs">
      <div className="flex gap-2">
        {slots.map((slot) => (
          <div key={slot.key} className="flex flex-col items-center gap-1" title={slot.label}>
            <span
              className={`w-7 h-7 rounded-sm border flex items-center justify-center text-sm ${
                slot.used ? 'border-stone-700 text-parchment-700 bg-stone-800' : 'border-gold-500 text-gold-500 bg-gold-500/10'
              }`}
            >
              {slot.icon}
            </span>
            <span className={slot.used ? 'text-parchment-700' : 'text-parchment-500'}>{slot.used ? 'usada' : 'libre'}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-col items-center gap-1" title="Movimiento restante">
        <span className={`px-2 h-7 rounded-sm border flex items-center justify-center ${movementLeft > 0 ? 'border-arcane-500 text-arcane-400 bg-arcane-500/10' : 'border-stone-700 text-parchment-700 bg-stone-800'}`}>
          {movementLeft} 👣
        </span>
        <span className="text-parchment-500">movimiento</span>
      </div>
    </div>
  );
}
