// Dónde está el backend. Sin configurar nada, se usa la misma máquina que sirve
// la web: quien abre http://localhost:3000 habla con localhost:3001, y quien
// entra desde fuera por la IP pública habla con esa misma IP. Las variables solo
// hacen falta si el backend está en otro dominio o puerto (ver .env.local.example).
//
// Publicada en internet (render.yaml), el propio backend sirve la web y todo va
// por la misma dirección: eso es NEXT_PUBLIC_SAME_ORIGIN.
const SAME_HOST =
  typeof window === 'undefined'
    ? 'http://localhost:3001'
    : process.env.NEXT_PUBLIC_SAME_ORIGIN === 'true'
      ? window.location.origin
      : `${window.location.protocol}//${window.location.hostname}:3001`;

export const API_URL = process.env.NEXT_PUBLIC_API_URL || `${SAME_HOST}/api`;
export const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || SAME_HOST;
