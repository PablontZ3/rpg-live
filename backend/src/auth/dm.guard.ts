import { CanActivate, ExecutionContext, Injectable, ForbiddenException } from '@nestjs/common';

/**
 * DmGuard
 * ---------------------------------------------------------------------------
 * Protege cualquier ruta o evento de socket que solo el Máster puede
 * ejecutar: crear encuentros, modificar vida de cualquier personaje, añadir
 * o eliminar enemigos, forzar decisiones narrativas, dar recompensas, editar
 * estadísticas, mover jugadores dentro/fuera de un combate, gestionar NPCs.
 * Se combina con AuthGuard('jwt') / WsJwtGuard, que ya deja `request.user`
 * (o `client.data.user` en WS) poblado con el payload del token.
 */
@Injectable()
export class DmGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const user = req.user;
    if (!user || user.role !== 'MASTER') {
      throw new ForbiddenException('Esta acción requiere permisos de Máster.');
    }
    return true;
  }
}
