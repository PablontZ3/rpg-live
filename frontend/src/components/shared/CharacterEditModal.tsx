'use client';

import { useState } from 'react';
import { LookFields, PersonalityFields } from './StyleFields';
import { OriginFields } from './OriginFields';
import { useOnce } from '@/hooks/useOnce';
import { useUnsavedWarning } from '@/hooks/useUnsavedWarning';
import { api } from '@/lib/api';
import { EdgeList, EdgeSummary } from './Proficiencies';
import { useCatalog } from '@/hooks/useCatalog';
import { styleChanges, styleOf } from '@/lib/customization';
import { Character } from '@/lib/types';

interface CharacterEditModalProps {
  character: Character;
  token: string;
  onClose: () => void;
  onSaved: () => void;
}

/** Nombre, aspecto, origen, fe y personalidad. Cerrar guarda; "Cancelar" y Escape descartan */
export function CharacterEditModal({ character, token, onClose, onSaved }: CharacterEditModalProps) {
  // Lo que había al abrir: si el personaje se recarga mientras tanto, no se pisa lo que se está editando
  const [initial] = useState(() => styleOf(character));
  const [name, setName] = useState(character.name);
  const [style, setStyle] = useState(initial);
  const [backgroundId, setBackgroundId] = useState(character.backgroundId);
  const backgrounds = useCatalog('backgrounds');
  const background = backgrounds.find((b) => b.id === backgroundId);
  const [error, setError] = useState<string | null>(null);

  const changes = { ...styleChanges(initial, style), ...(name.trim() !== character.name && { name: name.trim() }), ...(backgroundId !== character.backgroundId && { backgroundId }) };
  const changed = Object.keys(changes).length > 0;
  useUnsavedWarning(changed);

  const once = useOnce();
  const save = () => once(async () => {
    try {
      if (changed) {
        await api.updateCharacter(character.id, changes, token);
        onSaved();
      }
      onClose();
    } catch (err: any) {
      setError(err.message);
    }
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-character"
      className="fixed inset-0 !mt-0 bg-black/70 flex items-start justify-center p-4 z-50 overflow-y-auto"
      onMouseDown={(e) => e.target === e.currentTarget && save()}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="panel w-full max-w-2xl p-4 sm:p-6 my-auto space-y-4">
        <div className="flex justify-between items-center">
          <h2 id="edit-character" className="text-2xl text-gold-500">Personalizar</h2>
          <button onClick={save} aria-label="Guardar y cerrar" className="text-parchment-500 hover:text-parchment-300 text-3xl leading-none">×</button>
        </div>
        <label className="block">
          <span className="block text-sm text-parchment-300 mb-2">Nombre</span>
          <input
            autoFocus
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
            className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2"
          />
        </label>
        <LookFields character={{ ...character, name }} style={style} onChange={setStyle} />
        <OriginFields raceId={character.raceId} style={style} onChange={setStyle} />
        {!character.backgroundId && (
          <label className="block">
            <span className="block text-sm text-parchment-300 mb-1">Trasfondo</span>
            <span className="block text-xs text-parchment-700 mb-2">Se creó antes de que hubiera trasfondos. Puedes elegir uno, y ya no se cambia: le da sus ventajas y su desventaja, pero no sus atributos, objetos ni oro.</span>
            <select value={backgroundId ?? ''} onChange={(e) => setBackgroundId(e.target.value || null)} className="w-full bg-stone-800 border border-stone-600 rounded-sm px-3 py-2 text-sm">
              <option value="">Sin trasfondo</option>
              {backgrounds.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            {background && <EdgeList source={background} />}
          </label>
        )}
        <PersonalityFields style={style} onChange={setStyle} />
        <EdgeSummary character={{ backgroundId, traitIds: style.traitIds }} />
        {error && <p role="alert" className="text-ember-400 text-sm">{error}</p>}
        <div className="flex gap-2">
          <button onClick={onClose} className="btn-secondary flex-1">Cancelar</button>
          <button onClick={save} className="btn-primary flex-1">Guardar</button>
        </div>
      </div>
    </div>
  );
}
