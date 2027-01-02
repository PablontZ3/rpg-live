import { Body, Controller, Delete, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AddMarkDto } from './dto/mark.dto';
import { MarksService } from './marks.service';

@UseGuards(AuthGuard('jwt'))
@Controller('campaigns/:id/marks')
export class MarksController {
  constructor(private readonly marks: MarksService) {}

  @Post()
  add(@Req() req, @Param('id') id: string, @Body() dto: AddMarkDto) {
    return this.marks.add(id, req.user.sub, dto.characterId, dto.text);
  }

  @Delete(':markId')
  remove(@Req() req, @Param('id') id: string, @Param('markId') markId: string) {
    return this.marks.remove(id, req.user.sub, markId);
  }
}
