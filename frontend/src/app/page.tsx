'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function HomePage() {
  const router = useRouter();
  useEffect(() => {
    const role = typeof window !== 'undefined' ? localStorage.getItem('rpg_role') : null;
    router.replace(role === 'MASTER' ? '/master' : '/lobby');
  }, [router]);
  return null;
}
