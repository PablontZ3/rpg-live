'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Alias de compatibilidad: las campañas se gestionan en /lobby, pestaña "Mis Campañas". */
export default function MasterDashboard() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/lobby?tab=mis-campañas');
  }, [router]);
  return null;
}
