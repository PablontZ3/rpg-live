import { Body, Controller, Get, Param, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { SaveNotesDto } from './dto/notes.dto';
import { NotesService } from './notes.service';

@UseGuards(AuthGuard('jwt'))
@Controller('campaigns/:id/notes')
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Get()
  read(@Req() req, @Param('id') id: string) {
    return this.notes.read(id, req.user.sub);
  }

  @Put()
  save(@Req() req, @Param('id') id: string, @Body() dto: SaveNotesDto) {
    return this.notes.save(id, req.user.sub, dto.text, dto.before);
  }
}
