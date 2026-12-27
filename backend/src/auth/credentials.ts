import { randomInt } from 'crypto';

/** Sin letras ni números que se confundan al copiarlos a mano (I, L, O, 0, 1) */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 16;
const GROUP = 4;

/** El correo no distingue mayúsculas: "Ana@x.com" y "ana@x.com" son la misma cuenta */
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Código de recuperación, ej. "K7QD-M2XR-9HTB-W4NE" */
export function newRecoveryCode(): string {
  const letters = Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return letters.match(new RegExp(`.{${GROUP}}`, 'g'))!.join('-');
}

/** Tal como se guarda: da igual si se escribe con guiones, espacios o minúsculas */
export const plainRecoveryCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
