import { Module } from '@nestjs/common';
import { NarrativeService } from './narrative.service';
import { NarrativeGateway } from './narrative.gateway';

@Module({
  providers: [NarrativeService, NarrativeGateway],
  exports: [NarrativeService],
})
export class NarrativeModule {}
