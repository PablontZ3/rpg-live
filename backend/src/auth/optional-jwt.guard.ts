import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** Rutas que admiten visitas anónimas pero necesitan saber quién es si trae token: deja `req.user` a null en vez de responder 401 */
@Injectable()
export class OptionalJwtGuard extends AuthGuard('jwt') {
  handleRequest(_error: unknown, user: any) {
    return user || null;
  }
}
