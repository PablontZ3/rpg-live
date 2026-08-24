import { Module } from '@nestjs/common';
import { CampaignsService } from './campaigns.service';
import { CampaignsController } from './campaigns.controller';
import { LobbyGateway } from './lobby.gateway';
import { PrismaService } from '../prisma.service';
import { AuthModule } from '../auth/auth.module';
import { ContentModule } from '../content/content.module';
import { CharactersModule } from '../characters/characters.module';
import { IsValidContentIdConstraint } from '../common/validators/is-valid-content-id.validator';

@Module({
  imports: [AuthModule, ContentModule, CharactersModule],
  providers: [CampaignsService, LobbyGateway, PrismaService, IsValidContentIdConstraint],
  controllers: [CampaignsController],
  exports: [CampaignsService],
})
export class CampaignsModule {}
