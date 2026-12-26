import { config } from 'dotenv';
import { join } from 'path';

// El cliente de Prisma solo lee backend/.env si el archivo ya existía al generarlo.
// Aquí se lee siempre; lo que ya esté definido en el entorno manda.
config({ path: join(__dirname, '..', '.env') });
