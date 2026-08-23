import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Filtro global de excepciones que registra todos los errores en logs/errors.log
  app.useGlobalFilters(new AllExceptionsFilter());

  app.enableCors({ origin: process.env.FRONTEND_URL ?? '*', credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.setGlobalPrefix('api');

  const port = process.env.PORT ?? 3001;
  await app.listen(port);
  console.log(`RPG Live backend escuchando en http://localhost:${port}/api`);
  console.log(`Logs de errores en: backend/logs/errors.log`);
}
bootstrap();
