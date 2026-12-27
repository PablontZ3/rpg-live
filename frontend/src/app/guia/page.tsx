'use client';

import Link from 'next/link';
import { Logo } from '@/components/shared/Logo';
import { useEffect, useState } from 'react';
import { GuideBook } from '@/components/help/GuideBook';

/** La guía en su propia dirección, sin iniciar sesión, para pasársela a otra persona. `/guia#combate` abre ese capítulo */
export default function GuidePage() {
  const [chapter, setChapter] = useState<string>();
  useEffect(() => {
    const read = () => setChapter(window.location.hash.slice(1) || undefined);
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  return (
    <main className="min-h-screen p-4 max-w-5xl mx-auto">
      <header className="panel p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Logo />
          <h1 className="text-2xl text-gold-500">Guía de RPG Live</h1>
        </div>
        <Link href="/lobby" className="btn-secondary text-sm">Ir al lobby</Link>
      </header>
      <GuideBook initialChapter={chapter} onChapterChange={(id) => { window.location.hash = id; }} className="panel p-4 sm:p-6" />
    </main>
  );
}
