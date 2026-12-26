import { Controller, Post, Body } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Endpoint para recibir errores del frontend y loguearlos
 */
@Controller('logging')
export class LoggingController {
  private readonly logPath = path.join(process.cwd(), 'logs', 'errors.log');

  constructor() {
    const logDir = path.dirname(this.logPath);
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
  }

  /** Este endpoint no pide sesión: se guardan solo los campos conocidos, y recortados */
  private pickFields(errorData: any) {
    const fields = ['message', 'stack', 'url', 'userAgent', 'componentStack', 'metadata'];
    return Object.fromEntries(
      fields
        .filter((field) => errorData?.[field] !== undefined)
        .map((field) => {
          const value = errorData[field];
          return [field, (typeof value === 'string' ? value : JSON.stringify(value)).slice(0, 4000)];
        }),
    );
  }

  @Post('frontend-error')
  logFrontendError(@Body() errorData: any) {
    const logEntry = {
      timestamp: new Date().toISOString(),
      type: 'FRONTEND_ERROR',
      ...this.pickFields(errorData),
    };

    try {
      const logLine = JSON.stringify(logEntry) + '\n';
      fs.appendFileSync(this.logPath, logLine);
      return { success: true };
    } catch (err) {
      console.error('Failed to write frontend error to log:', err);
      return { success: false };
    }
  }
}
