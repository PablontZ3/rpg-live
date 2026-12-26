/** Estados alterados de un combatiente, con los turnos que les quedan */
export function StatusList({ statuses }: { statuses?: { id: string; name: string; remainingTurns: number }[] }) {
  if (!statuses?.length) return null;
  return (
    <span className="ml-2 text-xs text-arcane-400">
      {statuses.map((s) => (s.remainingTurns > 0 ? `${s.name} (${s.remainingTurns})` : s.name)).join(' · ')}
    </span>
  );
}
