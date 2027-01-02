import { BadRequestException, Injectable } from '@nestjs/common';
import { GameEvent, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { ContentService } from '../content/content.service';
import { PrismaService } from '../prisma.service';
import { MAIN_BRANCH, afterlives, branchName, clashesBetween, decisionsOf, lostThrones, nextMerge, rulerOf } from '../world/branches.rules';
import { Figure, Outcome } from '../world/chronicle.rules';
import { WorldService } from '../world/world.service';

type Tx = Prisma.TransactionClient;

const STORY = 100; // hazañas que se cuentan de una rama, las últimas
const MERGES = 5;
const newestFirst = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];
const deedFields = { id: true, subjectId: true, subjectName: true, outcomeId: true, rulesId: true, ruledId: true, text: true, worldX: true, worldY: true, branches: true, createdAt: true };

/** `notices`: lo que sale en la narración de cada máster cuya rama se ha unido, solo para él */
export interface Merge { from: string; into: string; codes: string[]; notices: { code: string; event: GameEvent }[] }

/**
 * BranchesService
 * ---------------------------------------------------------------------------
 * Separa y une las ramas del mundo público. Las reglas de cuándo están en
 * world/branches.rules.ts. Todo cambio va dentro de `GameLockService.chronicle`.
 */
@Injectable()
export class BranchesService {
  constructor(private readonly prisma: PrismaService, private readonly content: ContentService, private readonly worlds: WorldService) {}

  /** Las ramas abiertas, qué separa a cada una de aquella de la que salió, y las últimas que se han unido */
  async tree() {
    const [open, merged, deeds, playing] = await Promise.all([
      this.open(this.prisma),
      this.prisma.branch.findMany({ where: { mergedIntoId: { not: null } }, orderBy: { mergedAt: 'desc' }, take: MERGES }),
      this.deeds(this.prisma),
      this.prisma.campaign.groupBy({ by: ['branchId'], where: { sharedWorld: true, status: { not: 'FINISHED' } }, _count: true }),
    ]);
    const outcomes = this.outcomes();
    const outcome = (id: string) => outcomes.find((o) => o.id === id);
    const verb = (id: string) => outcome(id)?.name.toLowerCase() ?? 'otra cosa';
    const campaignsIn = (id: string) => playing.find((p) => p.branchId === id)?._count ?? 0;

    return {
      branches: [
        { id: MAIN_BRANCH, parentId: null, name: 'Mundo original', splits: [], campaigns: campaignsIn(MAIN_BRANCH) },
        ...open.map(({ id, parentId, subjectId, subjectName }) => {
          const clashes = clashesBetween(deeds, id, parentId, outcomes);
          const main = clashes.find((c) => c.here.subjectId === subjectId) ?? clashes[0];
          return {
            id, parentId,
            name: main ? branchName(outcome(main.here.outcomeId), main.subjectName) : branchName(undefined, subjectName),
            splits: clashes.map((c) => (c.territoryId
              ? { subjectName: this.throneOf(c.territoryId), here: c.here.subjectName, there: c.there.subjectName }
              : { subjectName: c.subjectName, here: verb(c.here.outcomeId), there: verb(c.there.outcomeId) })),
            campaigns: campaignsIn(id),
          };
        }),
      ],
      merged: merged.map(({ id, subjectName, mergedIntoId, mergedAt }) => ({ id, subjectName, intoId: mergedIntoId, mergedAt })),
    };
  }

  /**
   * Por dónde va una rama: qué se decidió en ella y no en las otras, qué ha pasado (de lo más viejo a lo más
   * nuevo) y quién gobierna. Como en el árbol, no dice de qué partida viene cada cosa.
   */
  async story(id: string) {
    await this.assertOpen(id);
    const [open, deeds] = await Promise.all([this.open(this.prisma), this.deeds(this.prisma)]);
    const [ids, outcomes, { world }] = [[MAIN_BRANCH, ...open.map((b) => b.id)], this.outcomes(), this.worlds];
    const figures: Figure[] = this.content.findAll('figures');
    const line = deeds.filter((d) => d.branches.includes(id));
    // «Aquí no pasó» no es algo que contar: ya sale en lo que se decidió
    const repeated = afterlives(line, outcomes);
    const happened = line.filter((d) => repeated.get(d.id) !== 'contradiction' && !outcomes.some((o) => o.id === d.outcomeId && o.denies));
    return {
      decisions: decisionsOf(deeds, id, ids, outcomes).map(({ subjectName, territoryId, here, others }) => ({
        about: territoryId ? this.throneOf(territoryId) : subjectName,
        here: here.text,
        others: others.map(({ deed, branches }) => ({ text: deed.text, branches })),
      })),
      story: happened.slice(0, STORY).reverse().map((d) => ({
        id: d.id,
        text: d.text,
        where: d.worldX === null || d.worldY === null ? null : world.territoryAt({ x: d.worldX, y: d.worldY })?.name ?? null,
        isOnlyHere: ids.length > 1 && !ids.some((other) => other !== id && d.branches.includes(other)),
      })),
      older: Math.max(0, happened.length - STORY),
      rulers: world.data.territories.map((t) => {
        const name = rulerOf(line, t.id, figures, outcomes);
        const usual = figures.find((f) => f.rules && f.territory === t.id)?.name ?? null;
        return { territory: t.name, name, before: name === usual ? null : usual, isNew: name !== usual };
      }),
    };
  }

  async assertOpen(id: string): Promise<string> {
    if (id !== MAIN_BRANCH && (await this.prisma.branch.count({ where: { id, mergedIntoId: null } })) === 0) {
      throw new BadRequestException('Esa rama ya se ha unido a otra. Elige de nuevo.');
    }
    return id;
  }

  /** Una rama nueva con todo lo que ha pasado en `parentId` menos `without`, y la campaña se va a ella */
  async split(tx: Tx, campaignId: string, parentId: string, subject: { id: string; name: string }, without: string[]): Promise<string> {
    const id = randomUUID();
    await tx.branch.create({ data: { id, parentId, subjectId: subject.id, subjectName: subject.name } });
    await tx.deed.updateMany({ where: { shared: true, branches: { has: parentId }, id: { notIn: without } }, data: { branches: { push: id } } });
    await tx.campaignPlace.updateMany({ where: { shared: true, branches: { has: parentId } }, data: { branches: { push: id } } });
    await tx.campaign.update({ where: { id: campaignId }, data: { branchId: id } });
    return id;
  }

  /**
   * Une las ramas que ya no chocan. Hay que llamarlo tras cada cambio en la crónica del mundo público.
   * `fresh` es la que se acaba de separar: si encaja con otra que ya había, no deja rastro. A `actorId`, la campaña
   * que ha hecho el cambio, no se le avisa: se lo dice la respuesta.
   */
  async settle(tx: Tx, actorId: string, fresh?: string): Promise<Merge[]> {
    const merges: Merge[] = [];
    let open = await this.open(tx);
    if (open.length === 0) return merges;
    const deeds = await this.deeds(tx);
    for (;;) {
      const merge = nextMerge(deeds, [MAIN_BRANCH, ...open.map((b) => b.id)], this.outcomes());
      if (!merge) return merges;
      const { from, into } = merge;
      const lost = lostThrones(deeds, from, into, this.outcomes());
      for (const deed of deeds.filter((d) => lost.includes(d.id))) {
        await tx.deed.update({ where: { id: deed.id }, data: { rulesId: null, ruledId: deed.rulesId } });
        Object.assign(deed, { rulesId: null, ruledId: deed.rulesId });
      }
      // «Aquí no pasó» no se lleva al mundo original: allí o ha pasado o no lo ha hecho nadie
      const isMoot = (outcomeId: string) => into === MAIN_BRANCH && this.outcomes().some((o) => o.id === outcomeId && o.denies);
      const moved = deeds.filter((d) => d.branches.includes(from) && !d.branches.includes(into) && !isMoot(d.outcomeId));
      moved.forEach((d) => d.branches.push(into));
      await tx.deed.updateMany({ where: { id: { in: moved.map((d) => d.id) } }, data: { branches: { push: into } } });
      await tx.campaignPlace.updateMany({ where: { shared: true, branches: { has: from }, NOT: { branches: { has: into } } }, data: { branches: { push: into } } });
      const campaigns = await tx.campaign.findMany({ where: { branchId: { in: [from, into] } }, select: { id: true, code: true, masterId: true, status: true, branchId: true } });
      await tx.campaign.updateMany({ where: { branchId: from }, data: { branchId: into } });
      await tx.branch.updateMany({ where: { parentId: from }, data: { parentId: into } });
      await tx.branch.updateMany({ where: { mergedIntoId: from }, data: { mergedIntoId: into } });
      const subject = open.find((b) => b.id === from)!.subjectName;
      const notices: Merge['notices'] = [];
      // En el mundo original no se avisa: les llega como noticia, y pueden ser muchas partidas
      for (const c of campaigns.filter((c) => c.branchId !== MAIN_BRANCH && c.id !== actorId && c.status !== 'FINISHED')) {
        const text = `Vuestra rama del mundo se ha unido a otra: ya no chocan por ${subject}. Lo que pasó en la otra también ha pasado en la vuestra. Míralo en «Mundo» antes de seguir.`;
        notices.push({ code: c.code, event: await tx.gameEvent.create({ data: { campaignId: c.id, type: 'SYSTEM', text, automatic: true, recipientIds: [c.masterId] } }) });
      }
      if (from === fresh) await tx.branch.delete({ where: { id: from } });
      else await tx.branch.update({ where: { id: from }, data: { mergedIntoId: into, mergedAt: new Date() } });
      open = open.filter((b) => b.id !== from);
      merges.push({ from, into, codes: campaigns.map((c) => c.code), notices });
    }
  }

  private throneOf(territoryId: string) {
    return `Quién gobierna ${this.worlds.world.data.territories.find((t) => t.id === territoryId)?.name ?? ''}`;
  }

  private open(db: Tx) {
    return db.branch.findMany({ where: { mergedIntoId: null }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  }

  private deeds(db: Tx) {
    return db.deed.findMany({ where: { shared: true }, orderBy: newestFirst, select: deedFields });
  }

  private outcomes(): Outcome[] {
    return this.content.findAll('outcomes');
  }
}
