import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { BranchesService } from './branches.service';

@UseGuards(AuthGuard('jwt'))
@Controller('chronicle')
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  // El árbol del mundo público, para elegir rama al crear una campaña
  @Get('branches')
  tree() {
    return this.branches.tree();
  }

  @Get('branches/:id')
  story(@Param('id') id: string) {
    return this.branches.story(id);
  }
}
