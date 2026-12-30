import { RoomService } from '../realtime/room.service';
import { ChatGateway } from './chat.gateway';

const MEMBERS = [
  { userId: 'bruna', scene: null },
  { userId: 'lino', scene: 'La cripta' },
];

/** Una sala con el máster y dos jugadores: apunta a quién le llega cada aviso */
function setup() {
  const seen: Record<string, boolean[]> = { master: [], bruna: [], lino: [] };
  const socket = (userId: string) => ({
    nsp: { name: '/chat' },
    connected: true,
    data: { user: { sub: userId }, requestedCode: 'SALA', campaignCode: 'SALA' } as any,
    rooms: new Set(userId === 'master' ? ['campaign:SALA', 'campaign:SALA:master'] : ['campaign:SALA']),
    emit: (_event: string, { writing }: { writing: boolean }) => seen[userId].push(writing),
  });
  const sockets = Object.keys(seen).map(socket);
  const nsp = { sockets: new Map(sockets.map((s, i) => [i, s])) };
  const findMany = jest.fn().mockResolvedValue(MEMBERS);
  const prisma = { campaignMember: { findMany } };
  const rooms = new RoomService(prisma as any);
  rooms.attach({ _nsps: new Map([['/chat', nsp]]), of: () => ({ to: () => ({ emit: (event: string, payload: any) => sockets.forEach((s) => s.emit(event, payload)) }) }) } as any);
  const gateway = new ChatGateway(prisma as any, rooms, {} as any, {} as any, {} as any);
  return { gateway, seen, findMany, master: sockets[0] as any, player: sockets[1] as any };
}

describe('El máster está escribiendo', () => {
  it('llega a todos y se quita al parar, una sola vez', async () => {
    const { gateway, seen, master } = setup();
    await gateway.masterTyping(master, { writing: true });
    await gateway.masterTyping(master, { writing: false });
    await gateway.masterTyping(master, { writing: false });
    expect(seen.bruna).toEqual([true, false]);
    expect(seen.lino).toEqual([true, false]);
  });

  it('se quita si el máster se desconecta', async () => {
    const { gateway, seen, master } = setup();
    await gateway.masterTyping(master, { writing: true });
    gateway.handleDisconnect(master);
    expect(seen.bruna).toEqual([true, false]);
  });

  it('un jugador no puede encenderlo', async () => {
    const { gateway, seen, player } = setup();
    expect(await gateway.masterTyping(player, { writing: true })).toEqual({ ok: false });
    expect(seen.lino).toEqual([]);
  });

  it('en privado o a una escena, solo lo ve quien va a leerlo; al cambiar, se le quita al anterior', async () => {
    const { gateway, seen, master } = setup();
    await gateway.masterTyping(master, { writing: true, recipientId: 'bruna' });
    expect(seen.lino).toEqual([]);
    await gateway.masterTyping(master, { writing: true, audience: 'apart' });
    expect(seen.bruna).toEqual([true, false]);
    expect(seen.lino).toEqual([true]);
  });

  it('parar mientras se mira quién hay en la escena no lo deja encendido', async () => {
    const { gateway, seen, master } = setup();
    const starting = gateway.masterTyping(master, { writing: true, audience: 'main' });
    await gateway.masterTyping(master, { writing: false });
    await starting;
    expect(seen.bruna).toEqual([]);
  });

  it('sin nadie en esa escena no se avisa a todos', async () => {
    const { gateway, seen, master, findMany } = setup();
    findMany.mockResolvedValue([MEMBERS[0]]);
    await gateway.masterTyping(master, { writing: true, audience: 'apart' });
    expect([...seen.bruna, ...seen.lino]).toEqual([]);
  });
});
