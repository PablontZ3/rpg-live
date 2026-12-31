import { Controller, Get, UseGuards } from '@nestjs/common';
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
}
