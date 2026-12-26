import { BadRequestException, ForbiddenException } from '@nestjs/common';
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
  const service = new CampaignsService(prisma as any, {} as any, {} as any, { emit: jest.fn() } as any, access as any, { admitUser: jest.fn() } as any);
  return { service, prisma };
}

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
