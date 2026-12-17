import type { ContentManagerPlugin } from '@strapi/content-manager/strapi-admin';
import type { StrapiApp } from '@strapi/strapi/admin';
import { PanelHistorial } from './historial';

// Strapi arranca en inglés. Cada persona puede cambiarlo en su perfil.
if (!localStorage.getItem('strapi-admin-language')) localStorage.setItem('strapi-admin-language', 'es');

export default {
  config: {
    locales: ['es'],
    tutorials: false,
    notifications: { releases: false },
  },
  bootstrap(app: StrapiApp) {
    const { addEditViewSidePanel } = app.getPlugin('content-manager').apis as ContentManagerPlugin['config']['apis'];
    addEditViewSidePanel([PanelHistorial]);
  },
};
