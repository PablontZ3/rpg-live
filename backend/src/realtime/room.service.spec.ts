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
