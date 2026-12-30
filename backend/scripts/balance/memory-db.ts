/**
 * Un Prisma en memoria, con lo justo que usan el combate y los personajes. Deja
 * ejecutar los servicios reales miles de veces sin base de datos.
 */
type Row = Record<string, any>;
type Relation = { model: string; key: string; many: boolean };

const many = (model: string, key: string): Relation => ({ model, key, many: true });
const one = (model: string, key: string): Relation => ({ model, key, many: false });

const RELATIONS: Record<string, Record<string, Relation>> = {
  character: {
    inventory: many('inventoryItem', 'characterId'),
    learnedSkills: many('characterSkill', 'characterId'),
    statusEffects: many('statusEffectInstance', 'characterId'),
  },
  characterSkill: { character: one('character', 'characterId') },
  enemyInstance: { statusEffects: many('statusEffectInstance', 'enemyInstanceId'), campaign: one('campaign', 'campaignId') },
  npcInstance: { statusEffects: many('statusEffectInstance', 'npcInstanceId') },
  combat: { participants: many('combatParticipant', 'combatId'), campaign: one('campaign', 'campaignId') },
  combatParticipant: {
    combat: one('combat', 'combatId'),
    character: one('character', 'characterId'),
    enemy: one('enemyInstance', 'enemyId'),
    npc: one('npcInstance', 'npcId'),
  },
};

const DEFAULTS: Record<string, Row> = {
  character: { level: 1, experience: 0, unspentStatPoints: 0, skillPoints: 0, gold: 0, armor: 0, equipment: 0, isAlive: true },
  characterSkill: { rank: 1 },
  inventoryItem: { quantity: 1, equippedSlot: null, definition: null },
  enemyInstance: { isAlive: true },
  statusEffectInstance: { magnitude: 0 },
  combat: { round: 1, turnIndex: 0, turnStarted: false, pvp: null, terrain: null, floor: null, outcome: null, summary: null },
  combatParticipant: {
    characterId: null, enemyId: null, npcId: null, movementLeft: 0, usedMainAction: false, usedSecondaryAction: false,
    team: null, isAlly: false, isSummon: false, summonTurnsLeft: null, posX: null, posY: null, maxHp: null, leftAs: null, damageSinceTurn: 0,
  },
};

const MODELS = ['campaign', 'campaignMember', 'character', 'characterSkill', 'inventoryItem', 'pointSpend', 'enemyInstance', 'npcInstance', 'statusEffectInstance', 'combat', 'combatParticipant'];

export class MemoryDb {
  [model: string]: any;
  private readonly tables: Record<string, Row[]> = {};
  private nextId = 1;

  constructor() {
    for (const model of MODELS) {
      this.tables[model] = [];
      this[model] = this.delegate(model);
    }
  }

  async $transaction(work: any) {
    return typeof work === 'function' ? work(this) : Promise.all(work);
  }

  async $queryRaw() {
    return [];
  }

  /** Mete una fila tal cual, para copiar personajes ya creados */
  insert(model: string, row: Row) {
    this.tables[model].push({ ...row });
  }

  rows(model: string): Row[] {
    return this.tables[model];
  }

  private matches(model: string, row: Row, where: Row = {}): boolean {
    return Object.entries(where).every(([key, cond]) => {
      if (cond === undefined) return true;
      if (key === 'OR') return cond.some((w: Row) => this.matches(model, row, w));
      if (key === 'AND') return cond.every((w: Row) => this.matches(model, row, w));
      const relation = RELATIONS[model]?.[key];
      if (relation?.many) return this.related(relation, row).some((r) => this.matches(relation.model, r, cond.some));
      if (relation) return this.related(relation, row).some((r) => this.matches(relation.model, r, cond));
      if (cond === null || typeof cond !== 'object') return (row[key] ?? null) === cond;
      if (key.includes('_')) return this.matches(model, row, cond); // clave compuesta: characterId_skillId
      const value = row[key];
      if ('in' in cond && !cond.in.includes(value)) return false;
      if ('not' in cond && (value ?? null) === cond.not) return false;
      if ('gt' in cond && !(value > cond.gt)) return false;
      if ('gte' in cond && !(value >= cond.gte)) return false;
      if ('lt' in cond && !(value < cond.lt)) return false;
      if ('lte' in cond && !(value <= cond.lte)) return false;
      return true;
    });
  }

  private related({ model, key, many: isMany }: Relation, row: Row): Row[] {
    if (isMany) return this.tables[model].filter((r) => r[key] === row.id);
    return row[key] ? this.tables[model].filter((r) => r.id === row[key]) : [];
  }

  private view(model: string, row: Row, args: Row = {}): Row {
    const result = { ...row };
    for (const [name, relation] of Object.entries(RELATIONS[model] ?? {})) {
      const wanted = args.include?.[name] ?? args.select?.[name];
      if (!wanted) continue;
      const rows = this.related(relation, row).map((r) => this.view(relation.model, r, wanted === true ? {} : wanted));
      result[name] = relation.many ? rows : (rows[0] ?? null);
    }
    return result;
  }

  private create(model: string, data: Row): Row {
    const row: Row = { ...DEFAULTS[model], id: String(this.nextId++).padStart(9, '0') };
    this.tables[model].push(row);
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue;
      const relation = RELATIONS[model]?.[key];
      if (!relation) row[key] = value;
      else if (relation.many) {
        const children = value.createMany?.data ?? value.create ?? [];
        for (const child of Array.isArray(children) ? children : [children]) this.create(relation.model, { ...child, [relation.key]: row.id });
      } else row[relation.key] = value.connect?.id ?? this.create(relation.model, value.create).id;
    }
    return row;
  }

  private apply(row: Row, data: Row) {
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue;
      if (value && typeof value === 'object' && 'increment' in value) row[key] += value.increment;
      else if (value && typeof value === 'object' && 'decrement' in value) row[key] -= value.decrement;
      else row[key] = value;
    }
  }

  private delegate(model: string) {
    const find = (where?: Row) => this.tables[model].filter((r) => this.matches(model, r, where));
    const orThrow = (row: any) => {
      if (!row) throw new Error(`No hay ningún ${model} así`);
      return row;
    };
    const first = async (args: Row = {}) => {
      const row = this.tables[model].find((r) => this.matches(model, r, args.where));
      return row ? this.view(model, row, args) : null;
    };
    return {
      findMany: async (args: Row = {}) => find(args.where).map((r) => this.view(model, r, args)),
      findFirst: first,
      findUnique: first,
      findUniqueOrThrow: async (args: Row) => orThrow(await first(args)),
      count: async (args: Row = {}) => find(args.where).length,
      create: async (args: Row) => this.view(model, this.create(model, args.data), args),
      createMany: async ({ data }: Row) => ({ count: data.map((d: Row) => this.create(model, d)).length }),
      update: async (args: Row) => {
        const row = orThrow(this.tables[model].find((r) => this.matches(model, r, args.where)));
        this.apply(row, args.data);
        return this.view(model, row, args);
      },
      updateMany: async ({ where, data }: Row) => {
        const rows = find(where);
        for (const row of rows) this.apply(row, data);
        return { count: rows.length };
      },
      upsert: async ({ where, create, update }: Row) => {
        const row = this.tables[model].find((r) => this.matches(model, r, where));
        if (!row) return { ...this.create(model, create) };
        this.apply(row, update);
        return { ...row };
      },
      deleteMany: async ({ where }: Row) => {
        const before = this.tables[model].length;
        this.tables[model] = this.tables[model].filter((r) => !this.matches(model, r, where));
        return { count: before - this.tables[model].length };
      },
    };
  }
}
