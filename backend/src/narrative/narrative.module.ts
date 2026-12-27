import { Module } from '@nestjs/common';
import { NarrativeService } from './narrative.service';
import { NarrativeGateway } from './narrative.gateway';
import { NarrativeController } from './narrative.controller';

@Module({
  controllers: [NarrativeController],
  providers: [NarrativeService, NarrativeGateway],
  exports: [NarrativeService],
})
export class NarrativeModule {}
