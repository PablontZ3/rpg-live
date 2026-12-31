import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Shop, Whereabouts } from '@/lib/types';

/** La tienda que el máster tiene abierta, con lo que vende donde está el grupo. Al cambiar de tienda se ve la anterior hasta que llega la nueva */
export function useOpenShop(campaign: { id: string; openShopId: string | null; position?: Whereabouts | null } | null, token: string): Shop | undefined {
  const [shop, setShop] = useState<Shop | null>(null);
  const [id, openShopId, at] = [campaign?.id, campaign?.openShopId, campaign?.position && `${campaign.position.x},${campaign.position.y}`];
  useEffect(() => {
    if (!id || !openShopId) return setShop(null);
    let current = true;
    api.getOpenShop(id, token).then(({ shop: found }) => current && setShop(found)).catch((error) => console.error('No se pudo cargar la tienda:', error));
    return () => { current = false; };
  }, [id, openShopId, at, token]);
  return (openShopId && shop) || undefined;
}
