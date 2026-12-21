import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import type { MongoClient } from 'mongodb';

@Injectable()
export class MigrationService implements OnApplicationBootstrap {
  private readonly logger = new Logger(MigrationService.name);

  async onApplicationBootstrap(): Promise<void> {
    let client: MongoClient | undefined;

    try {
      const { database, up } = await import('migrate-mongo');
      const connection = await database.connect();

      client = connection.client;

      const migrations = await up(connection.db, client);

      if (!migrations.length) {
        this.logger.log('No pending database migrations.');
        return;
      }

      for (const migration of migrations) {
        this.logger.log(`Applied migration: ${migration}`);
      }
    } catch (error) {
      this.logger.error('Database migrations failed.', error);
      throw error;
    } finally {
      await client?.close();
    }
  }
}
