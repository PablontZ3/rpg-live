import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable, shareReplay, tap } from 'rxjs';

const REMEMBER_MS = 10 * 60 * 1000;

/**
 * Si la red se corta justo al recibir la respuesta, el cliente no sabe si su
 * compra se hizo y la repite. Cada petición que cambia algo lleva una clave
 * (`Idempotency-Key`, ver frontend/src/lib/api.ts): si vuelve a llegar la misma,
 * se contesta lo de la primera vez sin repetir la acción. Lo que falló no se
 * recuerda, para que se pueda intentar de nuevo.
 *
 * Vive en memoria, como las colas de GameLockService: vale con un solo proceso.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly answers = new Map<string, { result: Observable<unknown>; expiresAt: number }>();

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const request = context.switchToHttp().getRequest<Request & { user?: { sub?: string } }>();
    const key = request.headers['idempotency-key'];
    const userId = request.user?.sub;
    if (request.method === 'GET' || !userId || typeof key !== 'string' || !key || key.length > 100) return next.handle();

    this.forgetOld();
    const id = [userId, request.method, request.originalUrl, key].join(' ');
    const known = this.answers.get(id);
    if (known) {
      context.switchToHttp().getResponse<Response>().setHeader('Idempotent-Replay', 'true');
      return known.result;
    }

    const result = next.handle().pipe(tap({ error: () => this.answers.delete(id) }), shareReplay(1));
    this.answers.set(id, { result, expiresAt: Date.now() + REMEMBER_MS });
    return result;
  }

  /** El Map conserva el orden de llegada: los primeros son los más viejos */
  private forgetOld() {
    for (const [id, { expiresAt }] of this.answers) {
      if (expiresAt > Date.now()) return;
      this.answers.delete(id);
    }
  }
}
