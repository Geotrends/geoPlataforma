import type { Core } from '@strapi/strapi';
import { activarHistorial } from './historial';
import { rutasHistorial } from './historial/rutas';
import { rutasPublicar } from './publicar/rutas';
import { ajustarPantallas } from './pantallas';
import { asegurarRoles } from './roles';

export default {
  register({ strapi }: { strapi: Core.Strapi }) {
    rutasHistorial(strapi);
    rutasPublicar(strapi);
  },

  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    activarHistorial(strapi);
    await asegurarRoles(strapi);
    await ajustarPantallas(strapi);

    // El español llega por STRAPI_PLUGIN_I18N_INIT_LOCALE_CODE; aquí se asegura el inglés.
    const locales = strapi.plugin('i18n').service('locales');
    if (!(await locales.findByCode('en'))) await locales.create({ code: 'en', name: 'English (en)' });
  },
};
