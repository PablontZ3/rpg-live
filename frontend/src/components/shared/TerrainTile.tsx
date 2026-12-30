import { Floor, Ground, Terrain, describeTerrain } from '@/lib/terrain';

/** Los dibujos de cada terreno. Uno nuevo de terrain.json sin dibujo sale con un color y su inicial */
const DRAWINGS: Record<string, JSX.Element> = {
  wall: (
    <>
      <rect width="20" height="20" fill="#2a2620" />
      <g fill="#6b6152">
        <rect x="0" y="0.5" width="9" height="5.6" /><rect x="10" y="0.5" width="10" height="5.6" />
        <rect x="0" y="7.1" width="4" height="5.6" /><rect x="5" y="7.1" width="10" height="5.6" /><rect x="16" y="7.1" width="4" height="5.6" />
        <rect x="0" y="13.7" width="9" height="5.8" /><rect x="10" y="13.7" width="10" height="5.8" />
      </g>
      <g fill="#837765"><rect x="0" y="0.5" width="9" height="1" /><rect x="10" y="0.5" width="10" height="1" /><rect x="5" y="7.1" width="10" height="1" /><rect x="0" y="13.7" width="9" height="1" /><rect x="10" y="13.7" width="10" height="1" /></g>
    </>
  ),
  rock: (
    <>
      <path d="M2 16 L4 8 L9 3 L15 5 L18 11 L17 17 Z" fill="#6f6a62" />
      <path d="M9 3 L15 5 L12 10 L6 9 Z" fill="#8f897e" />
      <path d="M12 10 L18 11 L17 17 L11 17 Z" fill="#514c45" />
    </>
  ),
  tree: (
    <>
      <rect x="8.6" y="12" width="2.8" height="7" fill="#5b3f26" />
      <path d="M10 1 L16 9 H13 L17.5 15 H2.5 L7 9 H4 Z" fill="#2f6b3a" />
      <path d="M10 1 L16 9 H13 L17.5 15 H10 Z" fill="#245230" />
    </>
  ),
  furniture: (
    <>
      <rect x="2" y="5" width="16" height="8" rx="1" fill="#8a5a2f" />
      <path d="M2.5 7.7 H17.5 M2.5 10.3 H17.5" stroke="#6b4322" strokeWidth="0.7" />
      <rect x="3.2" y="13" width="2" height="4" fill="#5b3a1d" /><rect x="14.8" y="13" width="2" height="4" fill="#5b3a1d" />
    </>
  ),
  water: (
    <>
      <rect width="20" height="20" fill="#174a70" />
      <g fill="none" stroke="#5b9ac4" strokeWidth="1" strokeLinecap="round">
        <path d="M1 5 q2.5 -2 5 0 t5 0" /><path d="M9 11 q2.5 -2 5 0 t5 0" /><path d="M2 16.5 q2.5 -2 5 0 t5 0" />
      </g>
    </>
  ),
  lava: (
    <>
      <rect width="20" height="20" fill="#c4480f" />
      <path d="M0 6 L6 8 L9 3 L14 7 L20 5 M6 8 L7 14 L2 20 M14 7 L13 13 L7 14 M13 13 L20 16" fill="none" stroke="#ffc54a" strokeWidth="1.4" />
      <circle cx="16.5" cy="11" r="1.3" fill="#ffe08a" /><circle cx="3.5" cy="12" r="1" fill="#ffe08a" />
    </>
  ),
};

/** El fondo de una casilla: llena el hueco donde se ponga */
export function TerrainTile({ terrain, className = 'absolute inset-0 w-full h-full' }: { terrain: Terrain; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" preserveAspectRatio="none" aria-hidden className={className}>
      {DRAWINGS[terrain.id] ?? <><rect width="20" height="20" fill="#4a4337" /><text x="10" y="14" textAnchor="middle" fontSize="11" fill="#d8c9a3">{terrain.name[0]}</text></>}
    </svg>
  );
}

/** Los dibujos del suelo, con dos colores que pone floors.json. Flojos, para que se lea lo que va encima */
const PATTERNS: Record<string, JSX.Element> = {
  tufts: <path d="M3 7 l1 -3 l1 3 M4 7 v-2 M13 15 l1 -3 l1 3 M14 15 v-2 M14 5 l.8 -2 l.8 2 M5 17 l.8 -2 l.8 2" />,
  dots: <path d="M4 4 h.1 M11 6.5 h.1 M16 3 h.1 M7 12 h.1 M15 13 h.1 M3 17 h.1 M11 17.5 h.1" strokeWidth="1.5" />,
  cracks: <path d="M0 6 L5 8 L8 5 M13 0 L12 5 L16 8 M4 20 L6 15 L11 14 M15 18 L20 15" />,
  bricks: <path d="M0 0.5 H20 M0 7 H20 M0 13.5 H20 M6 0.5 V7 M14 0.5 V7 M2 7 V13.5 M10 7 V13.5 M18 7 V13.5 M6 13.5 V20 M14 13.5 V20" />,
  slabs: <path d="M0.5 0.5 H19.5 V19.5 H0.5 Z M10 0.5 V19.5 M0.5 10 H10" />,
  planks: <path d="M0 0.5 H20 M0 5.5 H20 M0 10.5 H20 M0 15.5 H20 M7 0.5 V5.5 M15 5.5 V10.5 M4 10.5 V15.5 M12 15.5 V20" />,
};

/** El suelo de una casilla. `turned` le da la vuelta, para que no se note tanto la repetición */
export function FloorTile({ floor, turned = false, className = 'absolute inset-0 w-full h-full' }: { floor: Floor; turned?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" preserveAspectRatio="none" aria-hidden className={className}>
      <rect width="20" height="20" fill={floor.color} />
      <g fill="none" stroke={floor.accent} strokeWidth="0.9" strokeLinecap="round" transform={turned ? 'matrix(-1 0 0 1 20 0)' : undefined}>{PATTERNS[floor.pattern]}</g>
    </svg>
  );
}

/** Lo que hay detrás de quien esté en la casilla: el suelo y, encima, el terreno */
export function CellBackground({ ground, x, y }: { ground: Ground; x: number; y: number }) {
  const terrain = ground.at({ x, y });
  const layer = 'absolute inset-0 -z-20 w-full h-full';
  return (
    <>
      {ground.floor && <FloorTile floor={ground.floor} turned={(x * 7 + y * 3) % 5 < 2} className={layer} />}
      {terrain && <TerrainTile terrain={terrain} className={layer} />}
    </>
  );
}

/** Qué hace cada terreno que hay en el mapa */
export function TerrainLegend({ ground }: { ground: Ground }) {
  if (ground.present.length === 0) return null;
  return (
    <ul aria-label="Terreno" className="text-xs text-parchment-500 space-y-1 max-w-[500px] mx-auto">
      {ground.present.map((terrain) => (
        <li key={terrain.id} className="flex items-start gap-2">
          <TerrainTile terrain={terrain} className="w-4 h-4 shrink-0 mt-0.5 rounded-sm" />
          <span><strong className="text-parchment-300">{terrain.name}:</strong> {describeTerrain(terrain).join('; ')}.</span>
        </li>
      ))}
    </ul>
  );
}
