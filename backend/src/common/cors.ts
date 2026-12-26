const LOCAL_FRONTEND = 'http://localhost:3000';

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/**
 * Decide si una web puede llamar a la API desde el navegador:
 *  - la que se sirve desde la misma máquina que el backend (mismo host, otro
 *    puerto): cubre localhost, la red local y la IP pública sin configurar nada;
 *  - las que se listen en FRONTEND_URL, separadas por comas ("*" = cualquiera).
 * Las peticiones sin Origin (curl, Postman) no son de un navegador y pasan.
 */
export function isAllowedOrigin(origin: string | undefined, requestHost: string | undefined, configured = ''): boolean {
  if (!origin || origin === LOCAL_FRONTEND) return true;

  const extra = configured.split(',').map((o) => o.trim().replace(/\/$/, ''));
  if (extra.includes('*') || extra.includes(origin)) return true;

  const originHost = hostnameOf(origin);
  return originHost !== null && originHost === hostnameOf(`http://${requestHost}`);
}
