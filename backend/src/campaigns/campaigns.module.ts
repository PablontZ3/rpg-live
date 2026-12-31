import { Module } from '@nestjs/common';
import { CampaignsService } from './campaigns.service';
import { CampaignsController } from './campaigns.controller';
import { EncountersService } from './encounters.service';
import { EncountersController } from './encounters.controller';
import { ChronicleController } from './chronicle.controller';
import { ChronicleService } from './chronicle.service';
import { BranchesController } from './branches.controller';
import { BranchesService } from './branches.service';
import { PlaySessionsService } from './play-sessions.service';
import { PositionController } from './position.controller';
import { PositionService } from './position.service';
import { WorldModule } from '../world/world.module';
import { LobbyGateway } from './lobby.gateway';
import { AuthModule } from '../auth/auth.module';
import { ContentModule } from '../content/content.module';
import { CharactersModule } from '../characters/characters.module';
import { IsValidContentIdConstraint } from '../common/validators/is-valid-content-id.validator';

@Module({
  imports: [AuthModule, ContentModule, CharactersModule, WorldModule],
  providers: [CampaignsService, EncountersService, PositionService, ChronicleService, BranchesService, PlaySessionsService, LobbyGateway, IsValidContentIdConstraint],
  controllers: [CampaignsController, EncountersController, PositionController, ChronicleController, BranchesController],
  exports: [CampaignsService],
})
export class CampaignsModule {}
