import { Prisma } from '@prisma/client';
import { IsInt, IsString, MaxLength, validateSync } from 'class-validator';
import { badInputMessage, validationMessages } from './bad-input';

class Sample {
  @IsString() @MaxLength(5) text: any;
  @IsInt({ message: 'Pon un número.' }) amount: any;
}
const messagesOf = (values: Partial<Sample>) => validationMessages(validateSync(Object.assign(new Sample(), values)));

describe('validationMessages', () => {
  it('deja solo los avisos en español', () => {
    expect(messagesOf({ text: 3, amount: 'x' })).toEqual(['El texto es demasiado largo: como mucho, 5 caracteres.', 'Pon un número.']);
    expect(messagesOf({ text: 'demasiado', amount: 1 })).toEqual(['El texto es demasiado largo: como mucho, 5 caracteres.']);
  });

  it('dice algo aunque ninguna regla tenga aviso propio', () => {
    expect(validationMessages([{ property: 'text', constraints: { isString: 'text must be a string' } }])).toEqual(['Hay un dato que no vale. Revisa lo que has escrito.']);
  });
});

describe('badInputMessage', () => {
  it('distingue un dato imposible de un fallo del servidor', () => {
    const unknown = (message: string) => new Prisma.PrismaClientUnknownRequestError(message, { clientVersion: '5' });
    expect(badInputMessage(unknown('invalid byte sequence for encoding "UTF8": 0x00'))).toBeTruthy();
    expect(badInputMessage(new Prisma.PrismaClientValidationError('Argument is missing', { clientVersion: '5' }))).toBeTruthy();
    expect(badInputMessage(new Prisma.PrismaClientKnownRequestError('No CombatParticipant found', { code: 'P2025', clientVersion: '5' }))).toContain('ya no está');
    expect(badInputMessage(unknown('server closed the connection'))).toBeNull();
    expect(badInputMessage(new Error('out of range'))).toBeNull();
  });
});
