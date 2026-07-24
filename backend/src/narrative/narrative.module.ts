import { Module } from '@nestjs/common';
import { NarrativeService } from './narrative.service';
import { NarrativeGateway } from './narrative.gateway';
import { PrismaService } from '../prisma.service';

@Module({
  providers: [NarrativeService, NarrativeGateway, PrismaService],
  exports: [NarrativeService],
})
export class NarrativeModule {}
