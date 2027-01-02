import { Body, Controller, Delete, Get, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { GroupNoteDto } from './dto/notes.dto';
import { GroupNotesService } from './group-notes.service';

@UseGuards(AuthGuard('jwt'))
@Controller('campaigns/:id/group-notes')
export class GroupNotesController {
  constructor(private readonly notes: GroupNotesService) {}

  @Get()
  list(@Req() req, @Param('id') id: string) {
    return this.notes.list(id, req.user.sub);
  }

  @Post()
  add(@Req() req, @Param('id') id: string, @Body() dto: GroupNoteDto) {
    return this.notes.add(id, req.user.sub, dto.text);
  }

  @Put(':noteId')
  edit(@Req() req, @Param('id') id: string, @Param('noteId') noteId: string, @Body() dto: GroupNoteDto) {
    return this.notes.edit(id, req.user.sub, noteId, dto.text);
  }

  @Delete(':noteId')
  remove(@Req() req, @Param('id') id: string, @Param('noteId') noteId: string) {
    return this.notes.remove(id, req.user.sub, noteId);
  }
}
