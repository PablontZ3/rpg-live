import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { useContainer } from 'class-validator';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Configurar class-validator para usar el contenedor de inyección de NestJS
  // Esto permite que los validadores custom puedan inyectar servicios
  useContainer(app.select(AppModule), { fallbackOnErrors: true });

  // Filtro global de excepciones que registra todos los errores en logs/errors.log
  app.useGlobalFilters(new AllExceptionsFilter());

  // CORS: permitir múltiples orígenes (localhost + IP pública + IP local)
  const allowedOrigins = [
    'http://localhost:3000',
    'http://89.130.195.161:3000',
    'http://192.168.1.22:3000',
  ];

  app.enableCors({
    origin: (origin, callback) => {
      // Permitir requests sin origin (ej: Postman, curl)
      if (!origin) return callback(null, true);

      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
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

  const port = process.env.PORT ?? 3001;
  await app.listen(port);
  console.log(`RPG Live backend escuchando en http://localhost:${port}/api`);
  console.log(`Documentación API disponible en http://localhost:${port}/api/docs`);
  console.log(`Logs de errores en: backend/logs/errors.log`);
}
bootstrap();
