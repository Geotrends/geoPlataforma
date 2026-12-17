import type { ContentManagerPlugin } from '@strapi/content-manager/strapi-admin';
import { Rocket } from '@strapi/icons';
import type { StrapiApp } from '@strapi/strapi/admin';
import { PanelHistorial } from './historial';
import { PaginaPublicar } from './publicar';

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
    app.addMenuLink({
      to: '/publicar-sitio',
      icon: Rocket,
      intlLabel: { id: 'publicar.menu', defaultMessage: 'Publicar sitio' },
      Component: async () => ({ default: PaginaPublicar }),
      permissions: [],
    });
  },
};
