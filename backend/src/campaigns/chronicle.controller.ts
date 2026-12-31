import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DmGuard } from '../auth/dm.guard';
import { ChronicleService } from './chronicle.service';
import { RecordDeedDto } from './dto/deed.dto';

/** Lo que cada grupo cambia en el mundo, y las noticias de lo que hacen los demás */
@UseGuards(AuthGuard('jwt'))
@Controller('campaigns/:id')
export class ChronicleController {
  constructor(private readonly chronicle: ChronicleService) {}

  // El máster recibe además cómo está el mundo y las noticias sin contar
  @Get('chronicle')
  read(@Req() req, @Param('id') id: string) {
    return this.chronicle.read(id, req.user.sub);
  }

  @UseGuards(DmGuard)
  @Post('deeds')
  record(@Req() req, @Param('id') id: string, @Body() dto: RecordDeedDto) {
    return this.chronicle.record(id, req.user.sub, dto);
  }

  @UseGuards(DmGuard)
  @Delete('deeds/:deedId')
  withdraw(@Req() req, @Param('id') id: string, @Param('deedId') deedId: string) {
    return this.chronicle.withdraw(id, req.user.sub, deedId);
  }

  // En su historia no pasó: la campaña sigue en una rama sin eso
  @UseGuards(DmGuard)
  @Post('deeds/:deedId/deny')
  deny(@Req() req, @Param('id') id: string, @Param('deedId') deedId: string) {
    return this.chronicle.deny(id, req.user.sub, deedId);
  }

  // Contar a los jugadores lo que hizo otro grupo
  @UseGuards(DmGuard)
  @Post('deeds/:deedId/tell')
  tell(@Req() req, @Param('id') id: string, @Param('deedId') deedId: string) {
    return this.chronicle.tell(id, req.user.sub, deedId);
  }
}
