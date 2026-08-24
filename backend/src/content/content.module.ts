import { Module } from '@nestjs/common';
import { ContentService } from './content.service';
import { ContentController } from './content.controller';
import { IsValidContentIdConstraint } from '../common/validators/is-valid-content-id.validator';

@Module({
  providers: [ContentService, IsValidContentIdConstraint],
  controllers: [ContentController],
  exports: [ContentService, IsValidContentIdConstraint],
})
export class ContentModule {}
