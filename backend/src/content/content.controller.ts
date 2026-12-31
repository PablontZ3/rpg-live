import { Controller, Get, Param } from '@nestjs/common';
import { ContentService, ContentType } from './content.service';

@Controller('content')
export class ContentController {
  constructor(private readonly content: ContentService) {}

  // GET /content/races | classes | backgrounds | enemies | items | skills | status_effects | shops | recipes | loot | customization | icons | adventures | companions | voices | terrain | maps | zones | places | floors | world | origins | faiths | figures | outcomes | calendar | travel_events | sites | markets | defeats
  @Get(':type')
  findAll(@Param('type') type: ContentType) {
    return this.content.findAll(type);
  }

  @Get(':type/:id')
  findOne(@Param('type') type: ContentType, @Param('id') id: string) {
    return this.content.findById(type, id);
  }
}
