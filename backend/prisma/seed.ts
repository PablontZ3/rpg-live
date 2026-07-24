import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { readFileSync } from 'fs';
import { join } from 'path';

const prisma = new PrismaClient();

function maxHp(con: number) { return 100 + con * 10; }
function maxMana(intStat: number) { return 50 + intStat * 10; }

async function main() {
  const passwordHash = await bcrypt.hash('demo1234', 10);

  const master = await prisma.user.upsert({
    where: { email: 'dm@example.com' },
    update: {},
    create: { email: 'dm@example.com', passwordHash, displayName: 'Máster Demo', role: 'MASTER' },
  });

  const player = await prisma.user.upsert({
    where: { email: 'player@example.com' },
    update: {},
    create: { email: 'player@example.com', passwordHash, displayName: 'Jugador Demo', role: 'PLAYER' },
  });

  const campaign = await prisma.campaign.upsert({
    where: { code: 'DEMO-01' },
    update: {},
    create: {
      code: 'DEMO-01',
      name: 'La Cripta Olvidada',
      description: 'Una campaña de ejemplo para probar el flujo completo sin usar la UI de creación.',
      maxPlayers: 6,
      visibility: 'PUBLIC',
      masterId: master.id,
    },
  });

  await prisma.enemyInstance.createMany({
    data: [
      { enemyId: 'goblin', displayName: 'Goblin #1', currentHp: 80, campaignId: campaign.id, posX: 5, posY: 2 },
      { enemyId: 'wild_wolf', displayName: 'Lobo #1', currentHp: 90, campaignId: campaign.id, posX: 6, posY: 3 },
    ],
    skipDuplicates: true,
  });

  // Personaje de ejemplo para el jugador demo, con los modificadores de
  // "Guerrero Humano" aplicados a mano (misma lógica que CharactersService.create).
  const races = JSON.parse(readFileSync(join(__dirname, '..', 'content', 'races.json'), 'utf-8'));
  const classes = JSON.parse(readFileSync(join(__dirname, '..', 'content', 'classes.json'), 'utf-8'));
  const human = races.find((r: any) => r.id === 'human');
  const warrior = classes.find((c: any) => c.id === 'warrior');
  const stats = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, spd: 10 };
  for (const [k, v] of Object.entries({ ...human.statModifiers, ...warrior.statModifiers })) {
    (stats as any)[k] += v as number;
  }

  let character = await prisma.character.findFirst({ where: { ownerId: player.id, name: 'Thalor' } });
  if (!character) {
    character = await prisma.character.create({
      data: { name: 'Thalor', raceId: 'human', classId: 'warrior', ownerId: player.id, ...stats, currentHp: maxHp(stats.con), currentMp: maxMana(stats.int) },
    });
  }

  await prisma.campaignMember.upsert({
    where: { campaignId_userId: { campaignId: campaign.id, userId: player.id } },
    update: {},
    create: { campaignId: campaign.id, userId: player.id, characterId: character.id },
  });

  console.log('Seed completado.');
  console.log('  Sala de prueba: DEMO-01');
  console.log('  Máster: dm@example.com / demo1234');
  console.log('  Jugador: player@example.com / demo1234 (ya unido, personaje "Thalor" sin marcar como preparado)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
