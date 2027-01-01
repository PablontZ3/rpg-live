import { ABSENT_AFTER_MS, RoomService } from './room.service';

describe('RoomService: ausentes tras reiniciar', () => {
  afterEach(() => jest.useRealTimers());

  it('una hora de salida en el futuro no lo mantiene presente más que el margen', async () => {
    jest.useFakeTimers();
    const leftAt = new Date(Date.now() + 60 * 60 * 1000);
    const prisma = { campaignMember: { findMany: jest.fn().mockResolvedValue([{ userId: 'ana', leftAt, campaign: { code: 'SALA' } }]) } };
    const rooms = new RoomService(prisma as any);
    await rooms.onModuleInit();
    rooms.attach({ _nsps: new Map() } as any);

    expect(rooms.isPresent('SALA', 'ana')).toBe(true);
    jest.advanceTimersByTime(ABSENT_AFTER_MS + 1);
    expect(rooms.isPresent('SALA', 'ana')).toBe(false);
  });
});

describe('RoomService: cortes seguidos', () => {
  const SECOND = ABSENT_AFTER_MS / 60;
  let rooms: RoomService;
  const wait = (seconds: number) => jest.advanceTimersByTime(seconds * SECOND);
  const cut = (away: number, back: number) => {
    rooms.markLeft('SALA', 'ana');
    wait(away);
    rooms.markReturned('SALA', 'ana');
    wait(back);
  };

  beforeEach(() => {
    jest.useFakeTimers();
    rooms = new RoomService({ campaignMember: { updateMany: jest.fn().mockResolvedValue({}) } } as any);
    rooms.attach({ _nsps: new Map() } as any);
  });
  afterEach(() => jest.useRealTimers());

  it('se suman, y al pasar del margen ya no se le espera, pero sigue contando como presente', () => {
    cut(50, 5);
    rooms.markLeft('SALA', 'ana');
    wait(9);
    expect(rooms.keepsTurn('SALA', 'ana')).toBe(true);
    wait(2);
    expect(rooms.keepsTurn('SALA', 'ana')).toBe(false);
    expect(rooms.isPresent('SALA', 'ana')).toBe(true);
  });

  it('abrir otra pestaña o recargar varias veces no gasta el margen', () => {
    for (let i = 0; i < 5; i++) cut(2, 5);
    rooms.markReturned('SALA', 'ana');
    rooms.markLeft('SALA', 'ana');
    wait(40);
    expect(rooms.keepsTurn('SALA', 'ana')).toBe(true);
  });

  it('se olvidan tras un rato conectado', () => {
    cut(50, 61);
    rooms.markLeft('SALA', 'ana');
    wait(55);
    expect(rooms.keepsTurn('SALA', 'ana')).toBe(true);
  });

  it('quien ya lo ha gastado vuelve con el margen entero', () => {
    cut(50, 5);
    cut(20, 5);
    rooms.markLeft('SALA', 'ana');
    wait(55);
    expect(rooms.keepsTurn('SALA', 'ana')).toBe(true);
  });
});
