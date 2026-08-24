import { Module } from '@nestjs/common';
import { CharactersService } from './characters.service';
import { CharactersController } from './characters.controller';
import { PrismaService } from '../prisma.service';
import { ContentModule } from '../content/content.module';
import { IsValidContentIdConstraint } from '../common/validators/is-valid-content-id.validator';

@Module({
  imports: [ContentModule],
  providers: [CharactersService, PrismaService, IsValidContentIdConstraint],
  controllers: [CharactersController],
  exports: [CharactersService],
})
export class CharactersModule {}
