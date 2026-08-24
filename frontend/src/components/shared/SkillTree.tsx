'use client';

import { useState, useEffect, useCallback } from 'react';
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

  const loadTree = useCallback(async () => {
    try {
      const data = await api.getSkillTree(characterId, token);
      setTree(data);
    } catch (err: any) {
      setError(err.message || 'Error al cargar árbol de habilidades');
    }
  }, [characterId, token]);

  useEffect(() => {
    loadTree();
  }, [loadTree]);

  const chooseSkill = useCallback(async (tier: number, skillId: string) => {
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
  }, [characterId, token, loadTree, onSkillChosen]);

  if (!tree) return <div className="text-center text-parchment-500">Cargando árbol de habilidades...</div>;

  const hasSkillPoints = tree.skillPoints > 0;

  return (
    <div className="space-y-6">
      {/* Header con puntos disponibles */}
      <div className="panel p-4 border-gold-600">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-lg text-gold-500 font-bold">Árbol de Habilidades</h3>
          <div className="text-right">
            <p className="text-xs text-parchment-600">Nivel {tree.level}</p>
            <p className="text-sm font-mono">
              <span className={`font-bold ${hasSkillPoints ? 'text-gold-500' : 'text-parchment-500'}`}>
                {tree.skillPoints}
              </span>
              <span className="text-parchment-700"> / {tree.maxSkillPoints} puntos</span>
            </p>
          </div>
        </div>

        <div className="space-y-1 text-xs text-parchment-600">
          <p>💡 Ganas 1 punto de habilidad cada 2 niveles</p>
          <p>📈 Las habilidades pueden mejorarse hasta Rango X</p>
          <p>🔒 Algunas habilidades únicas no se pueden mejorar</p>
        </div>

        {!hasSkillPoints && (
          <p className="text-xs text-ember-400 bg-ember-600/10 border border-ember-600 rounded-sm px-3 py-2 mt-3">
            No tienes puntos disponibles. Sube de nivel para conseguir más.
          </p>
        )}
      </div>

      {error && (
        <p className="text-ember-400 text-sm bg-ember-600/10 border border-ember-600 rounded-sm px-3 py-2 text-center">
          {error}
        </p>
      )}

      {/* Tiers de habilidades */}
      <div className="space-y-4">
        {tree.tiers.map((tier: any) => (
          <div
            key={tier.tier}
            className={`panel p-4 ${tier.unlocked ? 'border-gold-600' : 'border-stone-700 opacity-50'}`}
          >
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-md text-gold-500 font-bold">Nivel {tier.tier}</h4>
              {!tier.unlocked && (
                <span className="text-xs text-parchment-700 px-2 py-1 bg-stone-800 rounded-sm">
                  🔒 Requiere nivel {tier.tier}
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {tier.options.map((skill: any) => {
                const isLearned = skill.currentRank > 0;
                const canChoose = tier.unlocked && hasSkillPoints && !loading;
                const canUpgrade = skill.canUpgrade && !skill.isMaxed;
                const isBlocked = isLearned && !canUpgrade;

                return (
                  <button
                    key={skill.id}
                    onClick={() => canChoose && canUpgrade && setSelectedSkill({ ...skill, tier: tier.tier })}
                    disabled={!canChoose || isBlocked}
                    className={`text-left p-3 rounded-sm border transition-all ${
                      isLearned && isBlocked
                        ? 'border-stone-600 bg-stone-800/50 cursor-not-allowed'
                        : isLearned
                        ? 'border-arcane-500 bg-arcane-900/20 cursor-pointer hover:border-arcane-400'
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
                        <span className={`text-xs px-1 py-0.5 rounded-sm font-mono ${
                          isBlocked
                            ? 'bg-stone-600 text-stone-300'
                            : 'bg-arcane-600 text-arcane-100'
                        }`}>
                          {skill.currentRank}/{skill.maxRank || '∞'}
                        </span>
                      )}
                    </div>

                    {skill.description && (
                      <p className="text-xs text-parchment-600 line-clamp-2 mb-1">
                        {skill.description.split('.')[0]}.
                      </p>
                    )}

                    {skill.cost !== undefined && (
                      <p className="text-xs text-gold-400 font-mono">
                        Coste: {skill.cost || 'Gratis'}
                      </p>
                    )}

                    {isLearned && (
                      <p className={`text-xs mt-1 ${isBlocked ? 'text-stone-500' : 'text-arcane-400'}`}>
                        {isBlocked ? '✓ Máximo alcanzado' : '↑ Clic para mejorar'}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Modal de confirmación detallado */}
      {selectedSkill && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50" onClick={() => setSelectedSkill(null)}>
          <div className="panel w-full max-w-md p-6 space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start">
              <h3 className="text-xl text-gold-500 font-bold">
                {selectedSkill.currentRank > 0 ? selectedSkill.nextRankName : selectedSkill.name}
              </h3>
              <button onClick={() => setSelectedSkill(null)} className="text-parchment-500 hover:text-parchment-300 text-2xl leading-none">
                ×
              </button>
            </div>

            <p className="text-sm text-parchment-300">{selectedSkill.description}</p>

            {/* Stats actuales */}
            {selectedSkill.currentRank > 0 && (
              <div className="bg-stone-800 border border-stone-700 rounded-sm p-3">
                <p className="text-xs text-parchment-500 mb-2">
                  <strong>Rango actual: {selectedSkill.currentRank}</strong>
                </p>
                <div className="space-y-1 text-xs">
                  {selectedSkill.bonusDamageDie && (
                    <div className="flex justify-between">
                      <span className="text-parchment-600">Daño extra:</span>
                      <span className="text-gold-400 font-mono">{selectedSkill.bonusDamageDie}</span>
                    </div>
                  )}
                  {selectedSkill.damageDie && (
                    <div className="flex justify-between">
                      <span className="text-parchment-600">Dado de daño:</span>
                      <span className="text-gold-400 font-mono">1d{selectedSkill.damageDie}</span>
                    </div>
                  )}
                  {selectedSkill.accuracyBonus && (
                    <div className="flex justify-between">
                      <span className="text-parchment-600">Precisión:</span>
                      <span className="text-gold-400 font-mono">{selectedSkill.accuracyBonus > 0 ? '+' : ''}{selectedSkill.accuracyBonus}</span>
                    </div>
                  )}
                  {selectedSkill.cost !== undefined && (
                    <div className="flex justify-between">
                      <span className="text-parchment-600">Coste:</span>
                      <span className="text-gold-400 font-mono">{selectedSkill.cost || 'Gratis'}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Stats del siguiente rango */}
            {selectedSkill.nextRankBonuses && (
              <div className="bg-arcane-900/30 border border-arcane-600 rounded-sm p-3">
                <p className="text-xs text-arcane-300 mb-2">
                  <strong>
                    {selectedSkill.currentRank > 0
                      ? `→ Al mejorar a Rango ${selectedSkill.nextRank}:`
                      : 'Al aprender esta habilidad:'}
                  </strong>
                </p>
                <div className="space-y-1 text-xs">
                  {selectedSkill.nextRankBonuses.bonusDamageDie && (
                    <div className="flex justify-between">
                      <span className="text-parchment-400">Daño extra:</span>
                      <span className="text-arcane-300 font-mono">{selectedSkill.nextRankBonuses.bonusDamageDie}</span>
                    </div>
                  )}
                  {selectedSkill.nextRankBonuses.damageDie && (
                    <div className="flex justify-between">
                      <span className="text-parchment-400">Dado de daño:</span>
                      <span className="text-arcane-300 font-mono">1d{selectedSkill.nextRankBonuses.damageDie}</span>
                    </div>
                  )}
                  {selectedSkill.nextRankBonuses.accuracyBonus !== undefined && (
                    <div className="flex justify-between">
                      <span className="text-parchment-400">Precisión:</span>
                      <span className="text-arcane-300 font-mono">{selectedSkill.nextRankBonuses.accuracyBonus > 0 ? '+' : ''}{selectedSkill.nextRankBonuses.accuracyBonus}</span>
                    </div>
                  )}
                  {selectedSkill.nextRankBonuses.cost !== undefined && (
                    <div className="flex justify-between">
                      <span className="text-parchment-400">Coste:</span>
                      <span className="text-arcane-300 font-mono">{selectedSkill.nextRankBonuses.cost || 'Gratis'}</span>
                    </div>
                  )}
                  {selectedSkill.nextRankBonuses.critBonus && (
                    <div className="flex justify-between">
                      <span className="text-parchment-400">Prob. crítico:</span>
                      <span className="text-arcane-300 font-mono">+{Math.round(selectedSkill.nextRankBonuses.critBonus * 100)}%</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Info de progresión */}
            {selectedSkill.currentRank > 0 && (
              <div className="flex items-center gap-2 text-xs text-parchment-600">
                <div className="flex-1 bg-stone-800 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-arcane-500 h-full transition-all"
                    style={{ width: `${(selectedSkill.currentRank / (selectedSkill.maxRank || 10)) * 100}%` }}
                  />
                </div>
                <span className="font-mono">{selectedSkill.currentRank}/{selectedSkill.maxRank || 10}</span>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button onClick={() => setSelectedSkill(null)} className="btn-secondary flex-1">
                Cancelar
              </button>
              <button
                onClick={() => chooseSkill(selectedSkill.tier, selectedSkill.id)}
                disabled={loading || !hasSkillPoints}
                className="btn-primary flex-1 disabled:opacity-40"
              >
                {selectedSkill.currentRank > 0
                  ? `Mejorar (1 punto)`
                  : 'Aprender (1 punto)'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
