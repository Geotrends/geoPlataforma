import type { Core } from '@strapi/strapi';
import { conHistorial, estadoActual, restaurar, VERSION } from './index';
import { camposDe, iguales, legible, type Dato } from './contenido';

const POR_PAGINA = 20;

/** Rutas del panel: exigen sesión de administrador y respetan los permisos de cada tipo de contenido. */
export const rutasHistorial = (strapi: Core.Strapi) => {
  const permisos = (ctx: Dato, model: string) =>
    strapi.plugin('content-manager').service('permission-checker').create({ userAbility: ctx.state.userAbility, model });

  const buscar = async (ctx: Dato) => {
    const version: Dato = await strapi.db.query(VERSION as any).findOne({ where: { id: Number(ctx.params.id) || 0 } });
    return version && strapi.getModel(version.tipo) ? version : null;
  };

  const sujeto = (tipo: string, documentId: string, locale: string | null) =>
    strapi.db.query(tipo as any).findOne({ where: { documentId, locale }, populate: ['createdBy'] });

  const listar = async (ctx: Dato) => {
    const { tipo, documento } = ctx.params;
    const idioma = ctx.query.idioma || null;
    if (!conHistorial(tipo) || !strapi.getModel(tipo)) return ctx.notFound();
    const entrada = await sujeto(tipo, documento, idioma);
    if (!entrada) return ctx.notFound();
    if (permisos(ctx, tipo).cannot.read(entrada)) return ctx.forbidden();

    const where = { tipo, documento, idioma };
    const pagina = Math.max(1, Number(ctx.query.pagina) || 1);
    const [filas, total] = await Promise.all([
      strapi.db.query(VERSION as any).findMany({
        where,
        select: ['id', 'accion', 'autor', 'createdAt'],
        orderBy: { id: 'desc' },
        limit: POR_PAGINA,
        offset: (pagina - 1) * POR_PAGINA,
      }),
      strapi.db.query(VERSION as any).count({ where }),
    ]);
    ctx.body = { versiones: filas, total, hayMas: pagina * POR_PAGINA < total };
  };

  const comparar = async (ctx: Dato) => {
    const version = await buscar(ctx);
    if (!version) return ctx.notFound();
    const entrada = await sujeto(version.tipo, version.documento, version.idioma);
    if (!entrada) return ctx.notFound();
    const puede = permisos(ctx, version.tipo);
    if (puede.cannot.read(entrada)) return ctx.forbidden();

    const modelo = strapi.getModel(version.tipo) as Dato;
    const [actual] = await estadoActual(strapi, version.tipo, version.documento, [version.idioma]);
    const { metadatas } = await strapi.plugin('content-manager').service('content-types').findConfiguration(modelo);
    const vigentes = camposDe(modelo.attributes).map(([nombre]) => nombre);
    const retirados = Object.keys(version.contenido).filter((nombre) => !vigentes.includes(nombre));

    const cambios = [...vigentes, ...retirados]
      .filter((nombre) => retirados.includes(nombre) || puede.can.read(entrada, nombre))
      .filter((nombre) => !iguales(version.contenido[nombre], actual?.contenido[nombre]))
      .map((nombre) => ({
        campo: metadatas?.[nombre]?.edit?.label || nombre,
        retirado: retirados.includes(nombre),
        version: legible(version.contenido[nombre]),
        actual: legible(actual?.contenido[nombre]),
      }));

    ctx.body = {
      id: version.id,
      accion: version.accion,
      autor: version.autor,
      createdAt: version.createdAt,
      cambios,
      puedeRestaurar: cambios.some((c) => !c.retirado) && !puede.cannot.update(entrada),
    };
  };

  const recuperar = async (ctx: Dato) => {
    const version = await buscar(ctx);
    if (!version) return ctx.notFound();
    const entrada = await sujeto(version.tipo, version.documento, version.idioma);
    if (!entrada) return ctx.notFound();
    const puede = permisos(ctx, version.tipo);
    if (puede.cannot.update(entrada)) return ctx.forbidden();
    ctx.body = await restaurar(strapi, version, puede.sanitizeUpdateInput(entrada));
  };

  const ruta = (method: string, path: string, handler: (ctx: Dato) => Promise<unknown>) => ({
    method,
    path,
    handler,
    config: { policies: ['admin::isAuthenticatedAdmin'] },
    info: { pluginName: 'admin' },
  });

  strapi.server.routes({
    type: 'admin',
    prefix: '/historial',
    routes: [
      ruta('GET', '/contenido/:tipo/:documento', listar),
      ruta('GET', '/version/:id', comparar),
      ruta('POST', '/version/:id/restaurar', recuperar),
    ],
  } as Dato);
};
