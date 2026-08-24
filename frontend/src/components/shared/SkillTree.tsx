'use client';

import { useState, useEffect } from 'react';
import { api } from '@/lib/api';

interface SkillTreeProps {
  characterId: string;
  token: string;
  onSkillChosen: () => void;
}

export function SkillTree({ characterId, token, onSkillChosen }: SkillTreeProps) {
  const [tree, setTree] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedSkill, setSelectedSkill] = useState<any>(null);

  useEffect(() => {
    loadTree();
  }, [characterId]);

  async function loadTree() {
    try {
      const data = await api.getSkillTree(characterId, token);
      setTree(data);
    } catch (err: any) {
      setError(err.message || 'Error al cargar árbol de habilidades');
    }
  }

  async function chooseSkill(tier: number, skillId: string) {
    setLoading(true);
    setError(null);
    try {
      await api.chooseSkill(characterId, { tier, skillId }, token);
      await loadTree();
      onSkillChosen();
      setSelectedSkill(null);
    } catch (err: any) {
      setError(err.message || 'Error al elegir habilidad');
    } finally {
      setLoading(false);
    }
  }

  if (!tree) return <div className="text-center text-parchment-500">Cargando árbol de habilidades...</div>;

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h3 className="text-lg text-gold-500 mb-1">Árbol de Habilidades</h3>
        <p className="text-xs text-parchment-500">Nivel actual: {tree.level}</p>
        <p className="text-xs text-parchment-700">
          Elige habilidades nuevas o mejora las existentes. Mejorar una habilidad la hace más poderosa.
        </p>
      </div>

      {error && (
        <p className="text-ember-400 text-sm bg-ember-600/10 border border-ember-600 rounded-sm px-3 py-2 text-center">
          {error}
        </p>
      )}

      <div className="space-y-4">
        {tree.tiers.map((tier: any) => (
          <div
            key={tier.tier}
            className={`panel p-4 ${tier.canChoose ? 'border-gold-600' : 'border-stone-700 opacity-50'}`}
          >
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-md text-gold-500 font-bold">Nivel {tier.tier}</h4>
              {!tier.canChoose && (
                <span className="text-xs text-parchment-700 px-2 py-1 bg-stone-800 rounded-sm">
                  🔒 Requiere nivel {tier.tier}
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {tier.options.map((skill: any) => {
                const isLearned = skill.currentRank > 0;
                const canChoose = tier.canChoose && !loading;

                return (
                  <button
                    key={skill.id}
                    onClick={() => canChoose && setSelectedSkill({ ...skill, tier: tier.tier })}
                    disabled={!canChoose}
                    className={`text-left p-3 rounded-sm border transition-all ${
                      isLearned
                        ? 'border-arcane-500 bg-arcane-900/20'
                        : canChoose
                        ? 'border-stone-600 hover:border-gold-500 cursor-pointer'
                        : 'border-stone-700 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex justify-between items-start mb-1">
                      <span className="text-sm font-bold text-parchment-100">
                        {skill.displayName}
                      </span>
                      {isLearned && (
                        <span className="text-xs px-1 py-0.5 bg-arcane-600 rounded-sm text-arcane-100 font-mono">
                          {skill.currentRank}
                        </span>
                      )}
                    </div>
                    {skill.description && (
                      <p className="text-xs text-parchment-600 line-clamp-2 mb-1">{skill.description}</p>
                    )}
                    {skill.cost !== undefined && (
                      <p className="text-xs text-gold-400 font-mono">Coste: {skill.cost || 'Gratis'}</p>
                    )}
                    {isLearned && (
                      <p className="text-xs text-arcane-400 mt-1">
                        ✓ Aprendida · Clic para mejorar
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Modal de confirmación */}
      {selectedSkill && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50" onClick={() => setSelectedSkill(null)}>
          <div className="panel w-full max-w-md p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start">
              <h3 className="text-xl text-gold-500 font-bold">{selectedSkill.displayName}</h3>
              <button onClick={() => setSelectedSkill(null)} className="text-parchment-500 hover:text-parchment-300 text-2xl leading-none">
                ×
              </button>
            </div>

            <p className="text-sm text-parchment-300">{selectedSkill.description}</p>

            {selectedSkill.cost !== undefined && (
              <div className="border-t border-stone-700 pt-3 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-parchment-500">Coste:</span>
                  <span className="text-gold-400 font-mono">{selectedSkill.cost || 'Gratis'}</span>
                </div>
                {selectedSkill.damageSource === 'weapon' && (
                  <div className="flex justify-between">
                    <span className="text-parchment-500">Tipo:</span>
                    <span className="text-gold-400 font-mono">Arma + {selectedSkill.bonusDamageDie || '0'}</span>
                  </div>
                )}
                {selectedSkill.damageSource === 'stat' && (
                  <div className="flex justify-between">
                    <span className="text-parchment-500">Tipo:</span>
                    <span className="text-gold-400 font-mono">Hechizo (1d{selectedSkill.damageDie || 6})</span>
                  </div>
                )}
              </div>
            )}

            {selectedSkill.currentRank > 0 && (
              <div className="bg-arcane-900/30 border border-arcane-600 rounded-sm p-3">
                <p className="text-xs text-arcane-300 mb-1">
                  <strong>Mejora de habilidad</strong>
                </p>
                <p className="text-xs text-parchment-400">
                  Esta habilidad ya está en rango <strong>{selectedSkill.currentRank}</strong>.
                  Al elegirla de nuevo, subirá a <strong>{selectedSkill.currentRank + 1}</strong> y será más poderosa.
                </p>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button onClick={() => setSelectedSkill(null)} className="btn-secondary flex-1">
                Cancelar
              </button>
              <button
                onClick={() => chooseSkill(selectedSkill.tier, selectedSkill.id)}
                disabled={loading}
                className="btn-primary flex-1 disabled:opacity-40"
              >
                {selectedSkill.currentRank > 0 ? `Mejorar a ${selectedSkill.currentRank + 1}` : 'Aprender'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
