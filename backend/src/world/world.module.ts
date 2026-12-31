import { Module } from '@nestjs/common';
import { ContentModule } from '../content/content.module';
import { WorldService } from './world.service';

@Module({
  imports: [ContentModule],
  providers: [WorldService],
  exports: [WorldService],
})
export class WorldModule {}
