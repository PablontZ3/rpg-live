'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Alias de compatibilidad: la pantalla de stand-by real ahora vive en /lobby. */
export default function JoinPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/lobby');
  }, [router]);
  return null;
}
