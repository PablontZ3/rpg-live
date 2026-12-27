/**
 * Ajusta la dirección de una base de datos en la nube como Neon:
 *  - quita el `-pooler` del host: su agrupador no admite las migraciones de
 *    Prisma, y con un solo servidor no hace falta;
 *  - da 15 segundos para conectar, porque una base gratuita se duerme y tarda en
 *    despertar (Prisma espera 5 si no se dice nada).
 * Cualquier otra dirección conserva su host.
 */
export function databaseUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return raw; // que sea Prisma quien explique qué tiene de malo
  }
  if (url.hostname.endsWith('.neon.tech')) url.hostname = url.hostname.replace('-pooler.', '.');
  if (!url.searchParams.has('connect_timeout')) url.searchParams.set('connect_timeout', '15');
  return url.toString();
}
