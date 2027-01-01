'use client';

/**
 * Grid de combate compartido para visualizar posiciones de participantes
 */
import { mapNames, participantEntity, participantName, sameSide } from '@/lib/combat';
import { ParticipantIcon } from './ParticipantIcon';
import { useHealthText } from '@/hooks/useHealthText';
import { teamStyle } from '@/lib/teams';
import { cellKey } from '@/lib/grid';
import { Ground, describeTerrain } from '@/lib/terrain';
import { CellBackground, TerrainLegend } from './TerrainTile';
import { paintWith } from '@/lib/paint';
import { CombatObjective } from '@/lib/types';

interface CombatGridProps {
  participants: any[];
  currentTurnParticipantId?: string;
  ownParticipantId?: string;
  /** Hasta dónde se llega: solo esas casillas se iluminan y se pueden tocar */
  reachable?: { has: (cell: string) => boolean };
  /** Muros, agua, lava... (`useGround`) */
  ground?: Ground;
  onCellClick?: (x: number, y: number) => void;
  /** A quién se apunta, y tocar a otro que esté en pie para apuntarle a él */
  target?: string;
  onPick?: (participantId: string) => void;
  /** El máster está pintando el terreno: se puede tocar cualquier casilla o arrastrar por ellas */
  onPaint?: (x: number, y: number) => void;
  objectives?: CombatObjective[] | null;
  /** Lo que acaba de cambiar la vida de cada uno: sale un momento sobre su casilla */
  changes?: { beat: number; hp: Record<string, number> };
  /** Casillas que alcanza un área y quién recibe el golpe dentro de ella */
  area?: { cells: Set<string>; struck: Set<string> };
  /** Casillas que hay que mirar: las que acaban de cambiar */
  marked?: Set<string>;
}

export function CombatGrid({ participants, currentTurnParticipantId, ownParticipantId, reachable, onCellClick, target, onPick, onPaint, objectives, changes, area, marked, ground }: CombatGridProps) {
  const { width, height } = ground ?? { width: 10, height: 10 };
  const healthOf = useHealthText();
  const isWide = width > 10; // en el móvil, las casillas quedan pequeñas para el nombre: se deja solo el dibujo
  const own = participants.find((p) => p.id === ownParticipantId);
  const shortNames = mapNames(participants.map(participantName));
  const cells = Array.from({ length: width * height });

  function getParticipantAt(x: number, y: number) {
    const here = participants.filter((p) => p.posX === x && p.posY === y);
    return here.find((p) => (participantEntity(p)?.currentHp ?? 0) > 0) ?? here[0]; // quien está en pie tapa al caído
  }

  return (
    <div>
      <div
        data-tour="combat-grid"
        className="grid gap-0.5 sm:gap-1 bg-stone-950 p-1 sm:p-2 rounded-sm border border-stone-700 mx-auto"
        style={{
          gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))`,
          // En el ordenador, que quepa entero a lo alto junto a los botones
          maxWidth: `min(${Math.max(500, width * 42)}px, max(300px, (100vh - 350px) * ${width / height}))`,
          aspectRatio: `${width} / ${height}`
        }}
      >
        {cells.map((_, idx) => {
          const x = idx % width;
          const y = Math.floor(idx / width);
          const participant = getParticipantAt(x, y);
          const isCurrentTurn = !!participant && participant.id === currentTurnParticipantId;
          const isCharacter = !!participant?.character;
          // Entre jugadores, el color dice quién va contigo; a quien solo mira, de qué equipo es cada uno
          const isRival = !!participant?.team && !!own && !sameSide(own, participant);
          const team = participant?.team && !own ? teamStyle(participant.team) : null;
          const isFriendly = !isRival && (isCharacter || !!participant?.isAlly);
          const isNpc = !!participant?.npc;
          const entity = participantEntity(participant);
          const name = participantName(participant);
          const number = name?.match(/ (\d+)$/)?.[1]; // en el móvil el nombre no cabe: el número distingue a "Goblin 2"
          const isDead = entity && (entity.currentHp ?? 0) <= 0;
          const change = participant && changes?.hp[participant.id];
          const objective = objectives?.find((o) => o.posX === x && o.posY === y && o.done < o.needed);
          const isClickable = !!onCellClick && !!reachable?.has(cellKey(x, y));

          const isPickable = !!onPick && !!participant && !isDead && participant.id !== ownParticipantId;

          const inArea = !!area?.cells.has(cellKey(x, y));
          const terrain = ground?.at({ x, y });
          const isStruck = !!participant && !!area?.struck.has(participant.id);

          return (
            <div
              key={idx}
              onClick={isClickable ? () => onCellClick(x, y) : isPickable ? () => onPick(participant.id) : undefined}
              {...(onPaint && paintWith(() => onPaint(x, y)))}
              className={`relative isolate aspect-square min-w-0 overflow-hidden rounded-sm flex flex-col items-center justify-center text-xs font-mono border ${
                isCurrentTurn
                  ? 'border-gold-500 bg-gold-900/30'
                  : isDead
                  ? isClickable ? 'border-arcane-600 bg-arcane-600/20 hover:bg-arcane-600/40 cursor-pointer hover:border-arcane-400' : 'border-stone-700 bg-stone-950'
                  : team
                  ? team.cell
                  : participant
                  ? isFriendly
                    ? 'border-arcane-500 bg-arcane-900/20'
                    : isNpc
                    ? 'border-parchment-500 bg-stone-800'
                    : 'border-ember-500 bg-ember-900/20'
                  : isClickable
                  ? 'border-arcane-600 bg-arcane-600/20 hover:bg-arcane-600/40 cursor-pointer hover:border-arcane-400'
                  : inArea
                  ? 'border-ember-600 bg-ember-600/30'
                  : 'border-stone-800 bg-stone-900'
              } ${isPickable ? 'cursor-pointer' : ''} ${participant && participant.id === target ? 'ring-2 ring-parchment-300' : ''} ${onPaint ? 'cursor-crosshair select-none hover:border-gold-500' : ''} ${marked?.has(cellKey(x, y)) ? 'ring-2 ring-gold-500' : ''} ${isWide && participant && participant.id === ownParticipantId ? 'max-sm:ring-1 max-sm:ring-parchment-100' : ''} ${isStruck ? 'ring-2 ring-gold-500 !bg-ember-600/50' : ''}`}
              title={
                participant
                  ? `${name} (${healthOf(participant)}) en (${x}, ${y})`
                  : `${objective ? `${objective.name} · ` : ''}${terrain ? `${terrain.name}: ${describeTerrain(terrain).join('; ')} · ` : ''}(${x}, ${y})`
              }
            >
              {/* Detrás de lo demás, y encima el color que tendría la casilla: que se vea quién hay y adónde se llega */}
              {ground && <CellBackground ground={ground} x={x} y={y} />}
              {(terrain || ground?.floor) && <span aria-hidden className={`absolute inset-0 -z-10 ${participant && !(isDead && isClickable) ? 'bg-stone-950/60' : inArea ? 'bg-ember-600/40' : isClickable ? 'bg-arcane-400/40 hover:bg-arcane-400/60' : ''}`} />}
              {!!change && <span key={changes!.beat} aria-hidden className={`absolute inset-0 z-20 flex items-center justify-center font-bold text-sm sm:text-lg text-parchment-100 pointer-events-none opacity-0 animate-hit ${change < 0 ? 'bg-ember-500/80' : 'bg-arcane-500/80'}`}>{change < 0 ? `−${-change}` : `+${change}`}</span>}
              {objective && <span aria-label={`Objetivo: ${objective.name}`} className={`text-gold-500 leading-none ${participant ? 'absolute top-0 left-0 z-10 p-px text-[10px] bg-stone-950/80' : 'text-lg sm:text-2xl'}`}>⚑</span>}
              {participant && (
                <div
                  className={`w-full text-center leading-tight font-bold ${
                    isDead ? 'text-parchment-700' : team ? team.text : isFriendly ? 'text-arcane-400' : isNpc ? 'text-parchment-300' : 'text-ember-400'
                  }`}
                >
                  <ParticipantIcon participant={participant} className={`block mx-auto ${isWide ? 'w-[85%] sm:w-[62%]' : 'w-[62%]'} aspect-square ${isDead ? 'grayscale opacity-30' : ''}`} />
                  {isDead && <span className="absolute inset-0 flex items-center justify-center pb-2 text-lg sm:text-2xl text-parchment-500">✕</span>}
                  {/* El símbolo del bando, para no depender solo del color */}
                  {!isCharacter && !isDead && <span className="absolute top-0 right-0 text-[8px] sm:text-[10px] leading-none p-px bg-stone-950/80 rounded-bl-sm">{participant.isAlly || isNpc ? '◆' : '▲'}{number}</span>}
                  <span className={`${isWide ? 'hidden sm:block' : 'block'} truncate text-[9px] ${participant.id === ownParticipantId ? 'underline' : ''}`}>
                    {shortNames[participants.indexOf(participant)]}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {ground && <div className="mt-2"><TerrainLegend ground={ground} /></div>}
      <p className="text-xs text-parchment-500 text-center mt-2">Las casillas se cuentan en horizontal y vertical: en diagonal son 2, tanto para moverse como para atacar y para las áreas.</p>
    </div>
  );
}
