import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../prisma.service';

/** Un corte más corto que esto no cuenta como haberse ido: ni pierde el turno ni la experiencia */
export const ABSENT_AFTER_MS = Number(process.env.ABSENT_AFTER_SECONDS ?? 60) * 1000;

/** Nombres de room consistentes para toda la app: una fuente de verdad. */
@Injectable()
export class RoomService implements OnModuleInit {
  private readonly logger = new Logger(RoomService.name);
  private server?: Server;
  /**
   * Cuándo se cerró la última pantalla de cada persona en cada campaña. La de
   * los jugadores se guarda además en `CampaignMember.leftAt`: al reiniciar el
   * servidor, quien ya faltaba sigue faltando.
   */
  private readonly leftAt = new Map<string, number>();
  /**
   * Cuánto suman los cortes seguidos de cada uno y cuándo volvió del último:
   * entrando y saliendo sin parar no se retiene el turno. Se olvidan al aguantar
   * conectado `ABSENT_AFTER_MS`, o al gastarlo: entonces ya ha perdido el turno.
   */
  private readonly cuts = new Map<string, { away: number; backAt: number }>();
  /** Tras arrancar el servidor, quien estaba conectado tarda un poco en volver: no cuenta aún como ausente */
  private attachedAt = 0;
  /** Lo que queda por guardar, en orden: irse y volver muy seguido no debe acabar como ausente */
  private saving: Promise<unknown> = Promise.resolve();

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    const away = await this.prisma.campaignMember.findMany({
      where: { leftAt: { not: null } },
      select: { userId: true, leftAt: true, campaign: { select: { code: true } } },
    });
    // La migración que creó la columna la rellenó con la hora local de la base de datos, que aquí se lee
    // como UTC: en España, una hora en el futuro. Nadie se ha ido después de ahora
    const now = Date.now();
    for (const { userId, leftAt, campaign } of away) this.leftAt.set(`${campaign.code}:${userId}`, Math.min(leftAt!.getTime(), now));
  }

  /** El gateway raíz entrega aquí el servidor, para poder alcanzar todos los namespaces */
  attach(server: Server) {
    this.server = server;
    this.attachedAt = Date.now();
  }

  campaignRoom(code: string) {
    return `campaign:${code}`;
  }
  combatRoom(combatId: string) {
    return `combat:${combatId}`;
  }
  masterPrivateRoom(code: string) {
    return `campaign:${code}:master`;
  }

  /**
   * Un jugador abre los sockets ANTES de unirse (la página ya muestra el
   * formulario). Al unirse de verdad, sus sockets entran en la sala sin que
   * tenga que recargar.
   */
  admitUser(code: string, userId: string) {
    for (const socket of this.socketsOf(code, userId)) {
      if (socket.data.campaignCode === code) continue;
      socket.join(this.campaignRoom(code));
      socket.data.campaignCode = code;
    }
    if (this.isConnected(code, userId)) this.markReturned(code, userId);
    this.announcePresence(code);
  }

  /** Expulsado o se ha ido: deja de recibir lo que pasa en la partida */
  evictUser(code: string, userId: string) {
    for (const socket of this.socketsOf(code, userId)) {
      socket.leave(this.campaignRoom(code));
      socket.leave(this.masterPrivateRoom(code));
      socket.data.campaignCode = undefined;
    }
    this.announcePresence(code);
  }

  /** Envía a la sala quién está conectado ahora: cada persona una sola vez, aunque recargue o abra varias pestañas */
  announcePresence(code: string) {
    if (!this.server) return;
    const root = this.server.of('/');
    const room = this.campaignRoom(code);
    const connected = new Map<string, { id: string; displayName: string }>();
    for (const socketId of root.adapter.rooms.get(room) ?? []) {
      const data = root.sockets.get(socketId)?.data;
      if (!data) continue;
      const person = data.isSpectator ? { id: 'screen', displayName: 'Pantalla General' } : { id: data.user.sub, displayName: data.user.displayName };
      connected.set(person.id, person);
    }
    root.to(room).emit('presence_update', { connected: [...connected.values()] });
  }

  /** ¿Tiene abierta la partida ahora mismo, en alguna pestaña? */
  isConnected(code: string, userId: string): boolean {
    return this.socketsOf(code, userId).some((s) => s.nsp.name === '/' && s.connected && s.data.campaignCode === code);
  }

  /** ¿Hay alguien mirando esta partida? */
  isAnyoneConnected(code: string): boolean {
    return (this.server?.of('/').adapter.rooms.get(this.campaignRoom(code))?.size ?? 0) > 0;
  }

  markLeft(code: string, userId: string) {
    const now = new Date();
    const key = `${code}:${userId}`;
    if (now.getTime() - (this.cuts.get(key)?.backAt ?? 0) >= ABSENT_AFTER_MS) this.cuts.delete(key);
    this.leftAt.set(key, now.getTime());
    this.saveLeftAt(code, userId, now);
  }

  markReturned(code: string, userId: string) {
    const key = `${code}:${userId}`;
    const left = this.leftAt.get(key);
    if (left !== undefined) {
      const away = (this.cuts.get(key)?.away ?? 0) + Date.now() - left;
      this.cuts.set(key, { away: away < ABSENT_AFTER_MS ? away : 0, backAt: Date.now() });
    }
    this.leftAt.delete(key);
    this.saveLeftAt(code, userId, null);
  }

  private saveLeftAt(code: string, userId: string, leftAt: Date | null) {
    this.saving = this.saving
      .then(() => this.prisma.campaignMember.updateMany({ where: { userId, campaign: { code } }, data: { leftAt } }))
      .catch((error) => this.logger.error(`No se pudo guardar la presencia en ${code}: ${error.message}`));
  }

  /** Conectado, o con un corte tan reciente que aún puede estar volviendo */
  isPresent(code: string, userId: string): boolean {
    if (!this.server) return true; // sin sockets (scripts y pruebas) no se puede saber
    return this.isConnected(code, userId) || Date.now() - (this.leftAt.get(`${code}:${userId}`) ?? this.attachedAt) < ABSENT_AFTER_MS;
  }

  /** Cuánto se le guarda aún el turno a quien se ha ido, contando también sus cortes anteriores */
  turnGrace(code: string, userId: string): number {
    const key = `${code}:${userId}`;
    return ABSENT_AFTER_MS - (this.cuts.get(key)?.away ?? 0) - (Date.now() - (this.leftAt.get(key) ?? this.attachedAt));
  }

  /** Como `isPresent`, pero los cortes seguidos se suman: solo para decidir si se le espera en su turno */
  keepsTurn(code: string, userId: string): boolean {
    return !this.server || this.isConnected(code, userId) || this.turnGrace(code, userId) > 0;
  }

  /** A una sola persona, en todas las pestañas que tenga abiertas en esa partida */
  emitToUser(code: string, userId: string, namespace: string, event: string, payload: unknown) {
    for (const socket of this.socketsOf(code, userId)) {
      if (socket.nsp.name === namespace && socket.data.campaignCode === code) socket.emit(event, payload);
    }
  }

  /** A toda la sala o, si `userIds` no está vacío, solo a esos jugadores y al máster (grupo separado) */
  emitToAudience({ code, masterId }: { code: string; masterId: string }, userIds: string[], namespace: string, event: string, payload: unknown) {
    if (userIds.length === 0) {
      this.server?.of(namespace).to(this.campaignRoom(code)).emit(event, payload);
      return;
    }
    for (const userId of new Set([masterId, ...userIds])) this.emitToUser(code, userId, namespace, event, payload);
  }

  private socketsOf(code: string, userId: string): Socket[] {
    if (!this.server) return [];
    return [...this.server._nsps.values()]
      .flatMap((nsp) => [...nsp.sockets.values()])
      .filter((s) => s.data.requestedCode === code && s.data.user?.sub === userId);
  }
}
