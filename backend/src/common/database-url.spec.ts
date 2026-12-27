import { databaseUrl } from './database-url';

describe('databaseUrl', () => {
  it('usa la conexión directa de Neon y espera a que despierte', () => {
    const url = databaseUrl(' postgresql://ana:s%40l@ep-luna-123-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require ');
    expect(url).toBe('postgresql://ana:s%40l@ep-luna-123.eu-central-1.aws.neon.tech/neondb?sslmode=require&connect_timeout=15');
  });

  it('respeta el host y la espera de otras bases', () => {
    const url = 'postgresql://postgres:postgres@mi-pooler.local:5432/rpg_live?schema=public&connect_timeout=3';
    expect(databaseUrl(url)).toBe(url);
  });

  it('deja que Prisma avise si falta o está mal escrita', () => {
    expect(databaseUrl(undefined)).toBeUndefined();
    expect(databaseUrl('no es una url')).toBe('no es una url');
  });
});
