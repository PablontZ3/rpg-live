import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { databaseUrl } from './common/database-url';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private keepAlive?: NodeJS.Timeout;

  constructor() {
    super({ datasourceUrl: databaseUrl(process.env.DATABASE_URL) });
  }

  async onModuleInit() {
    await this.$connect();
    this.startKeepAlive();
  }

  async onModuleDestroy() {
    clearInterval(this.keepAlive);
    await this.$disconnect();
  }

  /**
   * Una base gratuita en la nube se duerme tras unos minutos sin consultas y corta
   * las conexiones, así que la primera acción después de una pausa fallaría. Con
   * DATABASE_KEEPALIVE_SECONDS se le pregunta algo cada tanto mientras el servidor
   * esté en marcha; cuando el servidor se duerme, la base también.
   */
  private startKeepAlive() {
    const seconds = Number(process.env.DATABASE_KEEPALIVE_SECONDS);
    if (!(seconds > 0)) return;
    this.keepAlive = setInterval(() => {
      this.$queryRaw`SELECT 1`.catch((error) => this.logger.warn(`La base de datos no responde: ${error.message}`));
    }, seconds * 1000);
  }
}
