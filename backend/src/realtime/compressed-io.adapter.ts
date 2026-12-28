import { IoAdapter } from '@nestjs/platform-socket.io';
import { ServerOptions } from 'socket.io';

/**
 * Comprime lo que se manda por los sockets: el estado de un combate llega
 * entero a cada pantalla tras cada acción, y Render limita los datos del mes.
 */
export class CompressedIoAdapter extends IoAdapter {
  createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, {
      ...options,
      perMessageDeflate: {
        threshold: 1024, // bytes: por debajo no compensa
        zlibDeflateOptions: { level: 3 }, // el servidor publicado tiene muy poca CPU
        serverNoContextTakeover: true, // sin guardar memoria por cada conexión
      },
    } as ServerOptions);
  }
}
