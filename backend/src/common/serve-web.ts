import { INestApplication } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { join } from 'path';

const BACKEND_PATHS = /^\/(api|socket\.io)(\/|\?|$)/;

/**
 * Con SERVE_WEB=true el backend sirve también la web ya compilada (`next build`),
 * para publicarlo todo como un solo servicio y en una sola dirección. En el PC no
 * se usa: ahí la web va aparte, en el puerto 3000.
 */
export async function serveWeb(app: INestApplication) {
  const dir = join(process.cwd(), '..', 'frontend');
  // Next está instalado en frontend/, no aquí
  const next = require(require.resolve('next', { paths: [dir] }));
  const web = next({ dev: false, dir });
  await web.prepare();
  const handle = web.getRequestHandler();
  app.use((req: Request, res: Response, forward: NextFunction) =>
    BACKEND_PATHS.test(req.url) ? forward() : handle(req, res).catch(forward),
  );
}
