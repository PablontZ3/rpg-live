import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { PrismaModule } from './prisma.module';
import { AuthModule } from './auth/auth.module';
import { CampaignsModule } from './campaigns/campaigns.module';
import { CharactersModule } from './characters/characters.module';
import { CombatModule } from './combat/combat.module';
import { EconomyModule } from './economy/economy.module';
import { ContentModule } from './content/content.module';
import { DiceModule } from './dice/dice.module';
import { ChatModule } from './chat/chat.module';
import { NarrativeModule } from './narrative/narrative.module';
import { RealtimeModule } from './realtime/realtime.module';
import { HealthModule } from './health/health.module';
import { LoggingController } from './logging/logging.controller';
import { IdempotencyInterceptor } from './common/idempotency.interceptor';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    EventEmitterModule.forRoot(), // Event emitter para desacoplar servicios
    PrismaModule, // global: el único cliente de base de datos
    RealtimeModule, // global: expone WsJwtGuard/RoomService/PresenceGateway a todos los demás módulos
    AuthModule,
    ContentModule,
    CampaignsModule,
    CharactersModule,
    CombatModule,
    EconomyModule,
    DiceModule,
    ChatModule,
    NarrativeModule,
    HealthModule,
  ],
  controllers: [LoggingController],
  providers: [{ provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor }],
})
export class AppModule {}
