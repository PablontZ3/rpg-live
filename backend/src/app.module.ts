import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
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

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    EventEmitterModule.forRoot(), // Event emitter para desacoplar servicios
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
})
export class AppModule {}
