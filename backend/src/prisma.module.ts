import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/**
 * Un único cliente de base de datos para toda la aplicación. No declares
 * PrismaService en los `providers` de otro módulo: cada uno abriría sus propias
 * conexiones y cargaría otra copia del motor de Prisma en memoria.
 */
@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
