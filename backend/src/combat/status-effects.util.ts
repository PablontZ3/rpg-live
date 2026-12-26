import { PrismaService } from '../prisma.service';
export async function applyStatusEffect(prisma: PrismaService, b: { characterId?: string; enemyInstanceId?: string }, s: { statusId: string; duration: number }) {
  await prisma.statusEffectInstance.create({ data: { ...b, statusId: s.statusId, remainingTurns: s.duration } });
}
