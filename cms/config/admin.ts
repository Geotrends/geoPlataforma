import type { Core } from '@strapi/strapi';

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Admin => ({
  auth: { secret: env('ADMIN_JWT_SECRET')! },
  apiToken: { salt: env('API_TOKEN_SALT')! },
  transfer: { token: { salt: env('TRANSFER_TOKEN_SALT')! } },
  secrets: { encryptionKey: env('ENCRYPTION_KEY')! },
  // Sin encuestas ni promociones de la edición de pago en el panel
  flags: { nps: false, promoteEE: false },
  // Sin vista previa por entrada (la del sitio está en «Publicar sitio»). Al no devolver dirección, Strapi oculta su
  // panel; sin esto muestra «Set up preview», que lleva a la documentación de Strapi.
  preview: { enabled: true, config: { handler: () => undefined } },
});

export default config;
