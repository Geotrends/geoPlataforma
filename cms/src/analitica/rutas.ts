import type { Core } from '@strapi/strapi';
import { esPeriodo, type Periodo } from './periodos';
import { armarResumen } from './resumen';
import { crearUmami } from './umami';

type Dato = any;

const VIGENCIA = 5 * 60 * 1000;

/** «Analítica»: visitas y clics del sitio. La ve cualquier persona con acceso al CMS: son datos agregados. */
export const rutasAnalitica = (strapi: Core.Strapi) => {
  const { UMAMI_URL: url, UMAMI_CLAVE: clave, UMAMI_SITIO_ID: sitio } = process.env;
  const umami = url && clave && sitio ? crearUmami({ url, clave, sitio }) : null;
  const guardados = new Map<Periodo, { vence: number; resumen: Promise<Dato> }>();

  /** Quienes piden el mismo periodo a la vez comparten una sola consulta. Los errores no se guardan. */
  const resumenDe = (periodo: Periodo) => {
    const guardado = guardados.get(periodo);
    if (guardado && guardado.vence > Date.now()) return guardado.resumen;
    const resumen = armarResumen(umami!, periodo);
    guardados.set(periodo, { vence: Date.now() + VIGENCIA, resumen });
    resumen.catch(() => guardados.delete(periodo));
    return resumen;
  };

  const ver = async (ctx: Dato) => {
    const { periodo } = ctx.query;
    if (!esPeriodo(periodo)) return ctx.badRequest('Periodo no válido');
    if (!umami) {
      ctx.body = { estado: 'apagada' };
      return;
    }
    try {
      ctx.body = { estado: 'lista', ...(await resumenDe(periodo)) };
    } catch (e) {
      strapi.log.warn(`Analítica: ${(e as Error).message}`);
      ctx.body = { estado: 'sin-servicio' };
    }
  };

  strapi.server.routes({
    type: 'admin',
    prefix: '/analitica',
    routes: [
      {
        method: 'GET',
        path: '/',
        handler: ver,
        config: { policies: ['admin::isAuthenticatedAdmin'] },
        info: { pluginName: 'admin' },
      },
    ],
  } as Dato);
};
