'use client';

import { useEffect, useState } from 'react';

/** La imagen que el máster pone a su campaña. Si no hay, o el enlace no carga, no ocupa sitio. */
export function CampaignImage({ url, className = '' }: { url?: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  if (!url || failed || !/^https?:\/\//i.test(url)) return null;
  // Es un enlace externo cualquiera: next/image exigiría configurar cada dominio
  return <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={`object-cover rounded-sm ${className}`} />;
}
