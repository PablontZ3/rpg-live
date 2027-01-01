import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { KeyLock } from '../realtime/key-lock';
import { CampaignsService } from './campaigns.service';

function build(campaign: any, { fighting = 0, statusChanged = 1 } = {}) {
  const prisma = {
    campaign: {
      findUnique: jest.fn().mockResolvedValue({ id: 'c', code: 'X-1', masterId: 'master', isOpen: true, maxPlayers: 1, status: 'LOBBY', passwordHash: null, members: [], ...campaign }),
      updateMany: jest.fn().mockResolvedValue({ count: statusChanged }),
    },
    character: { findUnique: jest.fn().mockResolvedValue({ id: 'pj', ownerId: 'ana' }) },
    campaignMember: {
      findUnique: jest.fn().mockResolvedValue({ characterId: 'pj' }),
      upsert: jest.fn().mockResolvedValue({ id: 'm' }),
      update: jest.fn().mockResolvedValue({ campaign: { code: 'X-1' } }),
    },
  };
  const access = {
    assertMaster: jest.fn().mockResolvedValue({ code: 'X-1' }),
    assertNotInCombat: jest.fn(async (_id: string, message: string) => {
      if (fighting) throw new BadRequestException(message);
    }),
  };
  const service = new CampaignsService(prisma as any, {} as any, {} as any, { emit: jest.fn() } as any, access as any, { admitUser: jest.fn() } as any, { campaign: (_id: string, action: () => unknown) => action() } as any, {} as any, {} as any, {} as any);
  return { service, prisma };
}

describe('acciones repetidas o a la vez', () => {
  it('dos jugadores a por la última plaza: solo entra uno', async () => {
    const members: any[] = [];
    const lock = new KeyLock();
    const prisma = {
      campaign: { findUnique: jest.fn(async () => ({ id: 'c', code: 'X-1', masterId: 'master', isOpen: true, maxPlayers: 1, status: 'LOBBY', passwordHash: null, members: [...members] })) },
      character: { findUnique: jest.fn(async ({ where }: any) => ({ id: where.id, ownerId: where.id })) },
      campaignMember: { upsert: jest.fn(async ({ create }: any) => { members.push(create); return create; }) },
    };
    const service = new CampaignsService(
      prisma as any, {} as any, {} as any, { emit: jest.fn() } as any, {} as any, { admitUser: jest.fn() } as any,
      { campaign: (id: string, action: () => Promise<unknown>) => lock.run([id], action) } as any,
      {} as any, {} as any, {} as any,
    );
    const results = await Promise.allSettled(['ana', 'beto', 'cloe'].map((id) => service.join('X-1', id, { characterId: id })));
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'rejected']);
    expect(members).toHaveLength(1);
  });

  it('repetir "iniciar partida" solo cambia una campaña en sala de espera', async () => {
    const { service, prisma } = build({});
    (prisma.campaign as any).findUniqueOrThrow = jest.fn().mockResolvedValue({ id: 'c', status: 'COMBAT', passwordHash: null });
    await expect(service.startGame('c', 'master')).resolves.toMatchObject({ status: 'COMBAT' });
    expect(prisma.campaign.updateMany).toHaveBeenCalledWith({ where: { id: 'c', status: 'LOBBY' }, data: { status: 'EXPLORATION', playingSince: expect.any(Date) } });
  });
});

describe('unirse a una campaña', () => {
  const join = (service: CampaignsService) => service.join('X-1', 'ana', { characterId: 'pj' });

  it('un expulsado no puede volver a entrar', async () => {
    const { service, prisma } = build({ members: [{ userId: 'ana', characterId: 'pj', kicked: true }] });
    await expect(join(service)).rejects.toThrow(ForbiddenException);
    expect(prisma.campaignMember.upsert).not.toHaveBeenCalled();
  });

  it('los expulsados no ocupan plaza', async () => {
    const { service } = build({ members: [{ userId: 'luis', characterId: 'otro', kicked: true }] });
    await expect(join(service)).resolves.toEqual({ id: 'm' });
  });

  it('nadie nuevo entra en una campaña terminada', async () => {
    await expect(join(build({ status: 'FINISHED' }).service)).rejects.toThrow('ya ha terminado');
  });
});

describe('gestión del máster', () => {
  it('no expulsa a quien está en combate', async () => {
    const { service, prisma } = build({}, { fighting: 1 });
    await expect(service.kick('c', 'master', 'ana')).rejects.toThrow('Está en combate');
    expect(prisma.campaignMember.update).not.toHaveBeenCalled();
  });

  it('no pausa una partida en la sala de espera o en combate', async () => {
    await expect(build({}, { statusChanged: 0 }).service.setStatus('c', 'master', { status: 'PAUSED' })).rejects.toThrow(BadRequestException);
    await expect(build({}).service.setStatus('c', 'master', { status: 'PAUSED' })).resolves.toEqual({ status: 'PAUSED' });
  });
});

describe('campaña terminada', () => {
  function finished() {
    const { service, prisma } = build({ status: 'FINISHED' });
    const access = (service as any).access;
    access.assertNotFinished = jest.fn().mockRejectedValue(new BadRequestException('La campaña ha terminado'));
    Object.assign(prisma, { quest: { create: jest.fn() }, npcInstance: { create: jest.fn() } });
    return { service, prisma: prisma as any };
  }

  it('no admite misiones, NPC ni cambios de personaje', async () => {
    const { service, prisma } = finished();
    (service as any).access.assertCharacterOwner = jest.fn();
    await expect(service.createQuest('c', 'master', { title: 'x', description: '' })).rejects.toThrow('ha terminado');
    await expect(service.createNpc('c', 'master', { name: 'x' } as any)).rejects.toThrow('ha terminado');
    await expect(service.masterReassignCharacter('c', 'master', 'ana', 'pj')).rejects.toThrow('ha terminado');
    expect(prisma.quest.create).not.toHaveBeenCalled();
    expect(prisma.npcInstance.create).not.toHaveBeenCalled();
    expect(prisma.campaignMember.update).not.toHaveBeenCalled();
  });
});

describe('máximo de jugadores', () => {
  it('no puede quedar por debajo de los que ya hay', async () => {
    const { service, prisma } = build({});
    Object.assign(prisma.campaignMember, { count: jest.fn().mockResolvedValue(5) });
    Object.assign(prisma.campaign, { update: jest.fn().mockResolvedValue({ id: 'c', passwordHash: null }) });
    await expect(service.update('c', 'master', { maxPlayers: 3 })).rejects.toThrow('Ya hay 5 jugadores');
    await expect(service.update('c', 'master', { maxPlayers: 5 })).resolves.toMatchObject({ id: 'c' });
  });
});

describe('cambiar el personaje de un jugador', () => {
  function reassign(before: string | null) {
    const { service, prisma } = build({});
    const access = (service as any).access;
    access.assertNotFinished = jest.fn();
    access.assertCharacterOwner = jest.fn();
    const db = prisma as any;
    db.campaignMember.findUnique.mockResolvedValue({ characterId: before });
    db.quest = { findMany: jest.fn().mockResolvedValue([{ id: 'q', selectedPlayers: ['viejo', 'otro'] }]), update: jest.fn() };
    db.abilityCheck = { findMany: jest.fn().mockResolvedValue([{ id: 't', characterIds: ['otro', 'viejo'], edges: { viejo: 'advantage' } }]), update: jest.fn(async ({ data }: any) => ({ id: 't', ...data })) };
    db.$transaction = jest.fn((action: any) => action(db));
    const emit = (service as any).eventEmitter.emit as jest.Mock;
    return { db, emit, run: () => service.masterReassignCharacter('c', 'master', 'ana', 'nuevo') };
  }

  it('el nuevo hereda las misiones sin pagar y las tiradas pendientes del anterior', async () => {
    const { db, emit, run } = reassign('viejo');
    await run();
    expect(db.quest.update).toHaveBeenCalledWith({ where: { id: 'q' }, data: { selectedPlayers: ['nuevo', 'otro'] } });
    expect(db.quest.findMany.mock.calls[0][0].where).toMatchObject({ rewardGranted: false });
    expect(emit).toHaveBeenCalledWith('checks.changed', { campaignCode: 'X-1', masterId: 'master', checks: [{ id: 't', characterIds: ['otro', 'nuevo'], edges: { nuevo: 'advantage' } }] });
  });

  it('elegir el mismo o no tener ninguno antes no toca nada', async () => {
    for (const before of ['nuevo', null]) {
      const { db, emit, run } = reassign(before);
      await run();
      expect(db.quest.update).not.toHaveBeenCalled();
      expect(emit).not.toHaveBeenCalledWith('checks.changed', expect.anything());
    }
  });
});
