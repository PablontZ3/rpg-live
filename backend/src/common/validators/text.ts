import { BadRequestException, applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

/** Topes de lo que se escribe a mano, para que quepa en pantalla */
export const MAX_NAME = 60;
export const MAX_TEXT = 2000;

/** Un nombre: sin espacios sobrantes, así que uno hecho solo de espacios no vale */
export function IsName(min: number, what = 'El nombre') {
  return applyDecorators(
    Transform(({ value }) => (typeof value === 'string' ? value.trim() : value)),
    IsString(),
    MinLength(min, { message: min === 1 ? `${what} no puede ir en blanco.` : `${what} debe tener al menos ${min} letras.` }),
    MaxLength(MAX_NAME, { message: `${what} no puede pasar de ${MAX_NAME} letras.` }),
  );
}

/** Lo que llega por socket no pasa por los DTO: aquí se comprueba igual */
export function requireText(value: unknown, what: string, max = MAX_TEXT): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new BadRequestException(`${what} no puede ir en blanco.`);
  if (text.length > max) throw new BadRequestException(`${what} no puede pasar de ${max} letras.`);
  return text;
}
