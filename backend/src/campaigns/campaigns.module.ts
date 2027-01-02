import { Module } from '@nestjs/common';
import { CampaignsService } from './campaigns.service';
import { CampaignsController } from './campaigns.controller';
import { EncountersService } from './encounters.service';
import { EncountersController } from './encounters.controller';
import { ChronicleController } from './chronicle.controller';
import { ChronicleService } from './chronicle.service';
import { PlacesController } from './places.controller';
import { PlacesService } from './places.service';
import { BranchesController } from './branches.controller';
import { BranchesService } from './branches.service';
import { PlaySessionsService } from './play-sessions.service';
import { PositionController } from './position.controller';
import { PositionService } from './position.service';
import { DefeatController } from './defeat.controller';
import { DefeatService } from './defeat.service';
import { NotesController } from './notes.controller';
import { NotesService } from './notes.service';
import { GroupNotesController } from './group-notes.controller';
import { MarksController } from './marks.controller';
import { MarksService } from './marks.service';
import { GroupNotesService } from './group-notes.service';
import { TimeService } from './time.service';
import { WorldModule } from '../world/world.module';
import { LobbyGateway } from './lobby.gateway';
import { AuthModule } from '../auth/auth.module';
import { ContentModule } from '../content/content.module';
import { CharactersModule } from '../characters/characters.module';
import { IsValidContentIdConstraint } from '../common/validators/is-valid-content-id.validator';

@Module({
  imports: [AuthModule, ContentModule, CharactersModule, WorldModule],
  providers: [CampaignsService, EncountersService, PlacesService, PositionService, ChronicleService, BranchesService, PlaySessionsService, TimeService, DefeatService, NotesService, GroupNotesService, MarksService, LobbyGateway, IsValidContentIdConstraint],
  controllers: [CampaignsController, EncountersController, PositionController, PlacesController, ChronicleController, BranchesController, DefeatController, NotesController, GroupNotesController, MarksController],
  exports: [CampaignsService, PlacesService],
})
export class CampaignsModule {}
