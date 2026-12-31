import { Body, Controller, Delete, Get, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DmGuard } from '../auth/dm.guard';
import { PlaceDto } from './dto/place.dto';
import { PlacesService } from './places.service';

/** Los lugares que ponen los másteres en el mapa del mundo */
@UseGuards(AuthGuard('jwt'))
@Controller('campaigns/:id/places')
export class PlacesController {
  constructor(private readonly places: PlacesService) {}

  @Get()
  list(@Req() req, @Param('id') id: string) {
    return this.places.list(id, req.user.sub);
  }

  @UseGuards(DmGuard)
  @Post()
  create(@Req() req, @Param('id') id: string, @Body() dto: PlaceDto) {
    return this.places.create(id, req.user.sub, dto);
  }

  @UseGuards(DmGuard)
  @Put(':placeId')
  update(@Req() req, @Param('id') id: string, @Param('placeId') placeId: string, @Body() dto: PlaceDto) {
    return this.places.update(id, req.user.sub, placeId, dto);
  }

  @UseGuards(DmGuard)
  @Delete(':placeId')
  remove(@Req() req, @Param('id') id: string, @Param('placeId') placeId: string) {
    return this.places.remove(id, req.user.sub, placeId);
  }
}
