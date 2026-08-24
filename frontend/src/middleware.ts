import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Middleware que protege todas las rutas excepto /lobby
 * Redirige al lobby si no hay sesión iniciada
 */
export function middleware(request: NextRequest) {
  const token = request.cookies.get('rpg_token')?.value;
  const { pathname } = request.nextUrl;

  // Rutas públicas que no requieren autenticación
  const publicPaths = ['/lobby', '/api'];

  // Si la ruta es pública o empieza con /api, permitir acceso
  if (publicPaths.some(path => pathname.startsWith(path))) {
    return NextResponse.next();
  }

  // Si no hay token, redirigir al lobby
  if (!token) {
    const url = request.nextUrl.clone();
    url.pathname = '/lobby';
    url.searchParams.set('redirect', pathname); // Guardar URL original para redirigir después del login
    return NextResponse.redirect(url);
  }

  // Si hay token, permitir acceso
  return NextResponse.next();
}

// Configurar qué rutas deben pasar por el middleware
export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files (images, etc)
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
