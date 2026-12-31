'use client';

import { LoadingText } from '@/components/shared/Working';
import { RulerLine } from '@/components/shared/RulerLine';
import { useChronicle } from '@/hooks/useChronicle';

interface ChronicleTabProps {
  campaignId: string;
  asks: string; // al cambiar hay algo nuevo que pedir
  token: string;
}

/** Lo que ha hecho el grupo y lo que ha oído de otros. De lo demás, el jugador no sabe nada */
export function ChronicleTab({ campaignId, asks, token }: ChronicleTabProps) {
  const { chronicle, error } = useChronicle(campaignId, token, asks);
  if (error) return <p role="alert" className="text-sm text-ember-400">{error}</p>;
  if (!chronicle) return <LoadingText text="Abriendo la crónica…" className="text-sm" />;
  const { own, told, ruler } = chronicle;
  return (
    <div className="space-y-4 pt-2">
      {ruler && <RulerLine ruler={ruler} />}
      {own.length > 0 && (
        <section>
          <h3 className="text-gold-500 mb-2">Vuestras hazañas</h3>
          <ul className="space-y-2">
            {own.map((deed) => (
              <li key={deed.id} className="border-l-2 border-gold-600 pl-3">
                <p className="text-parchment-100">{deed.text}</p>
                <p className="text-xs text-parchment-500">{[deed.date, deed.where, deed.heroes.join(', ')].filter(Boolean).join(' · ')}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {told.length > 0 && (
        <section>
          <h3 className="text-gold-500 mb-2">Lo que habéis oído</h3>
          <ul className="space-y-2">
            {told.map(({ id, text }) => <li key={id} className="border-l-2 border-stone-600 pl-3 text-parchment-300">{text}</li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
