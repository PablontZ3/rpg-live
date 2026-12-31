import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { useContainer } from 'class-validator';
import { Request } from 'express';
import { AppModule } from './app.module';
import { isAllowedOrigin } from './common/cors';
import { serveWeb } from './common/serve-web';
import { CompressedIoAdapter } from './realtime/compressed-io.adapter';
import { validationException } from './common/bad-input';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

// El de .env.example: con él, cualquiera podría fabricarse una sesión
const EXAMPLE_JWT_SECRET = 'cambia-esto-por-un-secreto-largo-y-aleatorio';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Configurar class-validator para usar el contenedor de inyección de NestJS
  // Esto permite que los validadores custom puedan inyectar servicios
  useContainer(app.select(AppModule), { fallbackOnErrors: true });

  app.useWebSocketAdapter(new CompressedIoAdapter(app));

  // Filtro global de excepciones que registra todos los errores en logs/errors.log
  app.useGlobalFilters(new AllExceptionsFilter());

  // CORS: ver common/cors.ts. Los orígenes extra van en FRONTEND_URL (backend/.env)
  app.enableCors((req: Request, callback: (error: Error | null, options: { origin: boolean; credentials: boolean; exposedHeaders: string[] }) => void) =>
    callback(null, {
      origin: isAllowedOrigin(req.headers.origin, req.headers.host, process.env.FRONTEND_URL),
      credentials: true, // la cookie de auth/oauth.controller.ts
      exposedHeaders: ['Idempotent-Replay'],
    }),
  );
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, exceptionFactory: validationException }));
  app.setGlobalPrefix('api');

  // Configuración de Swagger/OpenAPI
  const config = new DocumentBuilder()
    .setTitle('RPG Live API')
    .setDescription('API REST para sistema de rol multijugador en tiempo real')
    .setVersion('1.0')
    .addTag('auth', 'Autenticación y registro')
    .addTag('characters', 'Gestión de personajes')
    .addTag('campaigns', 'Gestión de campañas')
    .addTag('combat', 'Sistema de combate')
    .addTag('content', 'Contenido del juego (razas, clases, items, skills)')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  if (process.env.SERVE_WEB === 'true') await serveWeb(app);

  const port = process.env.PORT ?? 3001;
  await app.listen(port);
  console.log(`RPG Live backend escuchando en http://localhost:${port}/api`);
  console.log(`Documentación API disponible en http://localhost:${port}/api/docs`);
  if (process.env.JWT_SECRET === EXAMPLE_JWT_SECRET) {
    console.warn('AVISO: JWT_SECRET es el valor de ejemplo, que es público. Cámbialo en backend/.env por uno propio.');
  }
  console.log(`Logs de errores en: backend/logs/errors.log`);
}
bootstrap();
