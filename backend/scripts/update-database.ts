/**
 * Pone al día una base de datos que ya tiene partidas, sin borrar nada:
 *   1. copia de seguridad en backend/backups/ (si falla, no sigue)
 *   2. arregla el historial de migraciones si quedó a medias o nunca existió
 *   3. aplica las migraciones pendientes
 *   4. comprueba que la base coincide con schema.prisma
 * Se puede ejecutar las veces que haga falta. Uso: npm run update-db
 */
import './load-env';
import { execFileSync, execSync } from 'child_process';
import { existsSync, mkdirSync, readdirSync } from 'fs';
import { join } from 'path';
import { PrismaClient } from '@prisma/client';

const BACKEND = join(__dirname, '..');
const MIGRATIONS = join(BACKEND, 'prisma', 'migrations');
/** Copia de `equipment_slots` que estuvo un tiempo en el repositorio: siempre fallaba y dejaba bloqueado el historial */
const DUPLICATED = '20260823161156_equipment_slots';
/** Lo que ya contiene una base creada con `prisma db push`; las posteriores no fallan si algo ya existe */
const LAST_BEFORE_SYNC = '20260823160900_equipment_slots';

const prisma = new PrismaClient();

function prismaCli(args: string) {
  execSync(`npx prisma ${args}`, { cwd: BACKEND, stdio: 'inherit' });
}

/** `pg_dump` viene con PostgreSQL, pero en Windows no suele estar en el PATH */
function findPgDump(): string {
  if (process.env.PG_DUMP) return process.env.PG_DUMP;
  const root = join(process.env.ProgramFiles ?? 'C:\\Program Files', 'PostgreSQL');
  if (process.platform === 'win32' && existsSync(root)) {
    const newestFirst = readdirSync(root).sort((a, b) => parseInt(b, 10) - parseInt(a, 10));
    const found = newestFirst.map((v) => join(root, v, 'bin', 'pg_dump.exe')).find(existsSync);
    if (found) return found;
  }
  return 'pg_dump';
}

function backUp(): string {
  const url = new URL(process.env.DATABASE_URL!);
  url.search = ''; // `?schema=public` es de Prisma; pg_dump no lo entiende
  const folder = join(BACKEND, 'backups');
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `rpg-live-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.dump`);
  execFileSync(findPgDump(), ['--format=custom', `--file=${file}`, url.toString()], { stdio: 'inherit' });
  return file;
}

async function tableExists(name: string): Promise<boolean> {
  const [row] = await prisma.$queryRaw<{ found: boolean }[]>`SELECT to_regclass(${name}) IS NOT NULL AS found`;
  return row.found;
}

async function repairHistory() {
  if (!(await tableExists('users'))) return; // base nueva: las migraciones la crean entera

  if (!(await tableExists('_prisma_migrations'))) {
    console.log('\nLa base se creó sin historial de migraciones: se registran las que ya contiene.');
    const contained = readdirSync(MIGRATIONS).filter((m) => /^\d+_/.test(m) && m <= LAST_BEFORE_SYNC).sort();
    for (const migration of contained) prismaCli(`migrate resolve --applied ${migration}`);
    return;
  }

  const failed = await prisma.$queryRaw<{ migration_name: string }[]>`
    SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL`;
  if (failed.some((m) => m.migration_name === DUPLICATED)) {
    console.log('\nSe descarta una migración repetida que había quedado a medias.');
    prismaCli(`migrate resolve --rolled-back ${DUPLICATED}`);
  }
}

async function main() {
  await prisma.$connect(); // avisa pronto si la base no responde

  let backup: string;
  try {
    backup = backUp();
  } catch (error: any) {
    console.error(`\nNo se ha podido hacer la copia de seguridad: ${error.message}`);
    console.error('No se ha cambiado nada. Si pg_dump está en otra carpeta, indícala en la variable PG_DUMP.');
    process.exitCode = 1;
    return;
  }
  console.log(`Copia de seguridad: ${backup}`);

  try {
    await repairHistory();
    prismaCli('migrate deploy');
    prismaCli('migrate diff --exit-code --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma');
  } catch {
    console.error(`\nLa actualización no ha terminado bien. Tus datos de antes están en ${backup}`);
    process.exitCode = 1;
    return;
  }
  console.log('\nBase de datos al día. No se ha borrado nada.');
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
