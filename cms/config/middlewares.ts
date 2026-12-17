import type { Core } from '@strapi/strapi';

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Middlewares => {
  // En el build de la imagen todavía no hay variables de entorno.
  const url = env('S3_PUBLIC_URL');
  const media = url ? [new URL(url).origin] : [];
  return [
    'strapi::logger',
    'strapi::errors',
    {
      name: 'strapi::security',
      config: {
        contentSecurityPolicy: {
          useDefaults: true,
          directives: {
            'connect-src': ["'self'", 'https:', ...media],
            'img-src': ["'self'", 'data:', 'blob:', ...media],
            'media-src': ["'self'", 'data:', 'blob:', ...media],
            upgradeInsecureRequests: null,
          },
        },
      },
    },
    'strapi::cors',
    'strapi::query',
    { name: 'strapi::body', config: { formidable: { maxFileSize: 100 * 1024 * 1024 } } },
    'strapi::session',
    'strapi::favicon',
    'strapi::public',
    // Un solo inicio de sesión con Authelia (solo actúa si existe ACCESO_CMS_SECRETO)
    'global::acceso',
  ];
};

export default config;
