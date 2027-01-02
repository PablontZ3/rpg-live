import { BadRequestException, ValidationError } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Dos cambios a la vez: el primero lo ha quitado y el segundo ya no lo encuentra (P2025) */
const GONE = 'Eso ya no está: lo acaban de quitar o de cambiar.';

const BAD_INPUT = 'Hay un dato que no vale. Revisa lo que has escrito.';

/** Lo que PostgreSQL o Prisma no admiten y ninguna regla del juego mira: el carácter nulo, medio emoji o un número enorme */
const REFUSED = /invalid byte sequence|surrogate|unexpected end of hex|unable to fit|out of range|22P05|22021|22003/i;
const REFUSED_CODES = ['P2006', 'P2007', 'P2020', 'P2023', 'P2033'];

/**
 * El motivo si la base de datos ha rechazado un dato de la petición, o null si
 * es un fallo de verdad. Sin esto, un dato imposible parece una avería.
 */
export function badInputMessage(error: unknown): string | null {
  // `URIError`: la comprobación de los correos, con medio emoji
  if (error instanceof Prisma.PrismaClientValidationError || error instanceof URIError) return BAD_INPUT;
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return GONE;
  if (error instanceof Prisma.PrismaClientKnownRequestError && REFUSED_CODES.includes(error.code)) return BAD_INPUT;
  return error instanceof Error && error.name.startsWith('Prisma') && REFUSED.test(error.message) ? BAD_INPUT : null;
}

function reasonsOf(error: ValidationError): string[] {
  const own = Object.entries(error.constraints ?? {}).map(([rule, text]) => {
    // Los avisos escritos a mano ya están en español; los de la librería empiezan por el nombre del campo
    if (!text.startsWith(`${error.property} `) && !text.startsWith('each value in ') && !text.startsWith('nested property ')) return text;
    const limit = rule === 'maxLength' && text.match(/\d+/)?.[0];
    return limit ? `El texto es demasiado largo: como mucho, ${limit} caracteres.` : null;
  });
  return [...own.filter((text): text is string => !!text), ...(error.children ?? []).flatMap(reasonsOf)];
}

/** Los avisos de una petición mal rellena, solo en español y sin repetir */
export function validationMessages(errors: ValidationError[]): string[] {
  const reasons = [...new Set(errors.flatMap(reasonsOf))];
  return reasons.length > 0 ? reasons : [BAD_INPUT];
}

export const validationException = (errors: ValidationError[]) => new BadRequestException(validationMessages(errors));
