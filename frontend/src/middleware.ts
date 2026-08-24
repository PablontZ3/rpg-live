import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Middleware deshabilitado
 *
 * La autenticación se maneja directamente en cada página:
 * - /lobby: Muestra login si no hay token en localStorage
 * - /master/[code]: Muestra MasterLogin si no hay token
 * - /player/[code]: Muestra AuthGate si no hay token
 *
 * Todas las páginas tienen auto-validación que limpia tokens inválidos automáticamente.
 * No necesitamos middleware porque no podemos acceder a localStorage desde el servidor.
 */
export function middleware(request: NextRequest) {
  // Permitir acceso a todas las rutas
  // La autenticación se maneja en el cliente
  return NextResponse.next();
}

// Configurar qué rutas deben pasar por el middleware (ninguna en este caso)
export const config = {
  matcher: [],
};
