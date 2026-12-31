import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { Request, Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { badInputMessage } from '../bad-input';

/** Las contraseñas que se escriben mal también son contraseñas: no van al log */
function withoutSecrets(body: unknown) {
  if (!body || typeof body !== 'object') return body;
  return Object.fromEntries(Object.entries(body).map(([key, value]) => [key, /password|token|recovery/i.test(key) ? '[oculto]' : value]));
}

/**
 * Filtro global de excepciones que captura TODOS los errores del backend
 * y los escribe en un archivo de log sin sobrescribir.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logPath = path.join(process.cwd(), 'logs', 'errors.log');

  constructor() {
    // Crear directorio de logs si no existe
    const logDir = path.dirname(this.logPath);
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
  }

  /** ValidationPipe guarda el motivo en la respuesta; su `message` es solo "Bad Request Exception" */
  private httpMessage(exception: HttpException): string {
    const detail = (exception.getResponse() as any)?.message;
    return Array.isArray(detail) ? [...new Set(detail)].join(' ') : exception.message;
  }

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const badInput = badInputMessage(exception);
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : badInput
        ? HttpStatus.BAD_REQUEST
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? this.httpMessage(exception)
        : exception instanceof Error
        ? exception.message
        : 'Unknown error';
    // El detalle de un fallo inesperado (rutas, consultas...) se queda en el log
    const publicMessage = exception instanceof HttpException ? message : badInput ?? 'Algo ha fallado en el servidor. Inténtalo otra vez.';

    const stack =
      exception instanceof Error
        ? exception.stack
        : 'No stack trace available';

    // Preparar entrada de log
    const logEntry = {
      timestamp: new Date().toISOString(),
      type: 'BACKEND_ERROR',
      status,
      method: request.method,
      url: request.url,
      message,
      stack,
      body: withoutSecrets(request.body),
      user: (request as any).user?.sub || 'anonymous',
    };

    // Escribir al log (append, no sobrescribir)
    try {
      const logLine = JSON.stringify(logEntry) + '\n';
      fs.appendFileSync(this.logPath, logLine);
    } catch (err) {
      console.error('Failed to write to error log:', err);
    }

    // En internet el disco se borra en cada reinicio: los fallos graves van también a la consola
    if (status >= 500 || badInput) console.error(`${request.method} ${request.url}: ${stack}`);

    // Enviar respuesta al cliente
    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      message: publicMessage,
    });
  }
}
