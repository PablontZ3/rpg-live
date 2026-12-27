import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CookieOptions, Request, Response } from 'express';
import { CreateOauthAccountDto, StartOauthDto } from './dto/oauth.dto';
import { LoginDto } from './dto/login.dto';
import { enabledProviders, publicUrl, webUrl } from './oauth.providers';
import { OauthService } from './oauth.service';
import { OptionalJwtGuard } from './optional-jwt.guard';

const COOKIE = 'rpg_oauth';

/** `lax`: tiene que llegar al volver de la otra plataforma, pero no en peticiones de otras webs */
const cookieOptions = (): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: publicUrl().startsWith('https:'),
  path: '/api/auth/oauth',
});

function readCookie(req: Request): string | undefined {
  const found = (req.headers.cookie ?? '').split('; ').find((part) => part.startsWith(`${COOKIE}=`));
  return found?.slice(COOKIE.length + 1);
}

const saveCookie = (res: Response, value: string) => res.cookie(COOKIE, value, { ...cookieOptions(), maxAge: 10 * 60_000 });
const clearCookie = (res: Response) => res.clearCookie(COOKIE, cookieOptions());

@ApiTags('auth')
@Controller('auth/oauth')
export class OauthController {
  constructor(private readonly oauth: OauthService) {}

  @Get()
  @ApiOperation({ summary: 'Plataformas con las que se puede entrar: las que tienen sus claves puestas' })
  providers() {
    return enabledProviders();
  }

  @UseGuards(OptionalJwtGuard)
  @Post(':provider/start')
  @HttpCode(200)
  @ApiOperation({ summary: 'Empieza la entrada: devuelve la dirección de la plataforma a la que ir' })
  start(@Param('provider') provider: string, @Body() dto: StartOauthDto, @Req() req, @Res({ passthrough: true }) res: Response) {
    if (dto.link && !req.user) throw new UnauthorizedException();
    const { url, cookie } = this.oauth.start(provider, dto.returnTo, dto.link ? req.user.sub : undefined);
    saveCookie(res, cookie);
    return { url };
  }

  @Get(':provider/callback')
  @ApiOperation({ summary: 'Vuelta de la plataforma. Sigue en la pantalla /entrar de la web' })
  async callback(@Param('provider') provider: string, @Query() query, @Req() req: Request, @Res() res: Response) {
    saveCookie(res, await this.oauth.comeBack(provider, query, readCookie(req)));
    res.redirect(`${webUrl()}/entrar`);
  }

  @Post('finish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cómo ha ido la entrada: sesión abierta, cuenta por crear, plataforma añadida o error' })
  async finish(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.oauth.finish(readCookie(req));
    if (result.step !== 'new') clearCookie(res); // si no, volver a abrir la página entraría otra vez
    return result;
  }

  @Post('create')
  async create(@Body() dto: CreateOauthAccountDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const session = await this.oauth.create(readCookie(req), dto.displayName);
    clearCookie(res);
    return session;
  }

  @Post('connect')
  @HttpCode(200)
  async connect(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const session = await this.oauth.connect(readCookie(req), dto);
    clearCookie(res);
    return session;
  }

  @UseGuards(AuthGuard('jwt'))
  @Delete(':provider')
  unlink(@Req() req, @Param('provider') provider: string) {
    return this.oauth.unlink(req.user.sub, provider);
  }
}
