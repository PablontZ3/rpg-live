import { Module } from '@nestjs/common';
import { CampaignsService } from './campaigns.service';
import { CampaignsController } from './campaigns.controller';
import { LobbyGateway } from './lobby.gateway';
import { PrismaService } from '../prisma.service';
import { AuthModule } from '../auth/auth.module';
import { ContentModule } from '../content/content.module';

@Module({
  imports: [AuthModule, ContentModule],
  providers: [CampaignsService, LobbyGateway, PrismaService],
  controllers: [CampaignsController],
  exports: [CampaignsService],
})
export class CampaignsModule {}
