import './load-env';
import { spawnSync } from 'child_process';
import { databaseUrl } from '../src/common/database-url';

// Aplica las migraciones al publicar en internet (ver PUBLICAR.md)
const url = databaseUrl(process.env.DATABASE_URL);
if (!url) {
  console.error('Falta DATABASE_URL: la dirección de la base de datos (ver PUBLICAR.md).');
  process.exit(1);
}
const result = spawnSync('npx prisma migrate deploy', {
  shell: true,
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: url },
});
process.exit(result.status ?? 1);
