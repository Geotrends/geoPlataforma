import type { Core } from '@strapi/strapi';

// Solo Postgres, igual en local y en producción
const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Database => ({
  connection: {
    client: 'postgres',
    connection: {
      host: env('DATABASE_HOST', 'localhost'),
      port: env.int('DATABASE_PORT', 5432),
      database: env('DATABASE_NAME')!,
      user: env('DATABASE_USERNAME')!,
      password: env('DATABASE_PASSWORD')!,
      ssl: env.bool('DATABASE_SSL', false) && { rejectUnauthorized: true },
    },
    pool: { min: 0, max: env.int('DATABASE_POOL_MAX', 10) },
  },
});

export default config;
