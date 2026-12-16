import { fromNodeProviderChain } from '@aws-sdk/credential-providers';
import type { Core } from '@strapi/strapi';

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Plugin => ({
  upload: {
    config: {
      provider: 'aws-s3',
      providerOptions: {
        // URL desde la que el navegador lee los archivos (en producción, CloudFront)
        baseUrl: env('S3_PUBLIC_URL'),
        s3Options: {
          // En local salen de variables de entorno; en producción, del rol de la EC2
          credentials: fromNodeProviderChain(),
          region: env('AWS_REGION', 'us-east-1'),
          // Solo en local (SeaweedFS); con AWS se deja vacío
          ...(env('S3_ENDPOINT') ? { endpoint: env('S3_ENDPOINT'), forcePathStyle: true } : {}),
          params: { Bucket: env('S3_MEDIA_BUCKET') },
        },
      },
      sizeLimit: 100 * 1024 * 1024,
      security: {
        allowedTypes: ['image/*', 'video/*', 'application/pdf'],
        deniedTypes: ['image/svg+xml'], // un SVG puede llevar scripts
      },
    },
  },
});

export default config;
