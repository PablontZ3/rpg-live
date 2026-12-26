import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ChatService } from './chat.service';

// Complementa al gateway: al entrar o recargar, el cliente pide por HTTP lo que se dijo antes.
@UseGuards(AuthGuard('jwt'))
@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get(':campaignId/messages')
  history(@Req() req, @Param('campaignId') campaignId: string) {
    return this.chat.history(campaignId, req.user.sub);
  }
}
