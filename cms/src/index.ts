import type { Core } from '@strapi/strapi';
import { rutasAnalitica } from './analitica/rutas';
import { activarHistorial } from './historial';
import { rutasHistorial } from './historial/rutas';
import { rutasPublicar } from './publicar/rutas';
import { ajustarPantallas } from './pantallas';
import { crearPrimera } from './personas/archivo';
import { rutasPersonas } from './personas/rutas';
import { asegurarRoles } from './roles';

export default {
  register({ strapi }: { strapi: Core.Strapi }) {
    rutasHistorial(strapi);
    rutasPublicar(strapi);
    rutasPersonas(strapi);
    rutasAnalitica(strapi);
  },

  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    activarHistorial(strapi);
    await asegurarRoles(strapi);
    await ajustarPantallas(strapi);
    if (process.env.ACCESO_CMS_SECRETO && (await crearPrimera())) strapi.log.info('Acceso: lista de personas creada');

    // El español llega por STRAPI_PLUGIN_I18N_INIT_LOCALE_CODE; aquí se asegura el inglés.
    const locales = strapi.plugin('i18n').service('locales');
    if (!(await locales.findByCode('en'))) await locales.create({ code: 'en', name: 'English (en)' });
  },
};
