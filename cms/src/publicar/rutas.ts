import type { Core } from '@strapi/strapi';

type Dato = any;

const TIPOS = ['pagina', 'servicio', 'proyecto', 'integrante', 'pregunta', 'vacante', 'articulo'];
const PUBLICAR = 'plugin::content-manager.explorer.publish';

/** «Publicar sitio»: pide al contenedor de respaldos que guarde el contenido y construya el sitio. */
export const rutasPublicar = (strapi: Core.Strapi) => {
  const destino = () => ({ url: process.env.RESPALDOS_URL, secreto: process.env.RESPALDOS_SECRETO });

  /** Publicar el sitio equivale a poder publicar contenido: lo permiten los mismos roles. */
  const puede = (ctx: Dato) => TIPOS.some((t) => ctx.state.userAbility?.can(PUBLICAR, `api::${t}.${t}`));

  const llamar = async (ruta: string, init: RequestInit = {}): Promise<Dato> => {
    const { url, secreto } = destino();
    if (!url || !secreto) throw new Error('La publicación del sitio no está configurada en este entorno');
    const r = await fetch(`${url}${ruta}`, {
      ...init,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${secreto}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error(`El servicio de respaldos respondió ${r.status}`);
    return r.json();
  };

  /** Contenido publicado en un idioma pero no en el otro: se vería en una versión del sitio y no en la otra. */
  const desparejos = async () => {
    const avisos: { tipo: string; titulo: string; falta: string }[] = [];
    for (const tipo of TIPOS) {
      const uid = `api::${tipo}.${tipo}`;
      const modelo = strapi.getModel(uid as any) as Dato;
      if (!modelo) continue;
      const filas: Dato[] = await strapi.db.query(uid as any).findMany({ where: { publishedAt: { $notNull: true } } });
      const porDocumento = new Map<string, Dato[]>();
      for (const f of filas) porDocumento.set(f.documentId, [...(porDocumento.get(f.documentId) ?? []), f]);
      for (const versiones of porDocumento.values()) {
        const idiomas = new Set(versiones.map((v) => v.locale));
        for (const [tengo, falta] of [['es', 'en'], ['en', 'es']]) {
          if (idiomas.has(tengo) && !idiomas.has(falta)) {
            const f = versiones.find((v) => v.locale === tengo)!;
            avisos.push({ tipo: modelo.info.displayName, titulo: f.titulo ?? f.nombre ?? f.pregunta ?? f.clave ?? f.documentId, falta });
          }
        }
      }
    }
    return avisos;
  };

  /** Lo publicado, despublicado o borrado en el CMS después de construir el sitio que está en línea. */
  const pendientes = async (desde?: string) => {
    if (!desde) return null;
    const versiones: Dato[] = await strapi.db.query('api::historial.version' as any).findMany({
      where: { accion: { $in: ['publicado', 'despublicado', 'borrado'] }, createdAt: { $gt: new Date(desde) } },
      orderBy: { id: 'desc' },
      limit: 200,
    });
    const vistas = new Map<string, { tipo: string; titulo: string; accion: string; autor: string | null }>();
    for (const v of versiones) {
      const clave = `${v.tipo}|${v.documento}`;
      if (vistas.has(clave)) continue; // la más reciente: una sola fila para los dos idiomas
      const c = v.contenido ?? {};
      vistas.set(clave, {
        tipo: (strapi.getModel(v.tipo) as Dato)?.info.displayName ?? v.tipo,
        titulo: c.titulo ?? c.nombre ?? c.pregunta ?? c.clave ?? v.documento,
        accion: v.accion,
        autor: v.autor,
      });
    }
    return [...vistas.values()];
  };

  const estado = async (ctx: Dato) => {
    if (!puede(ctx)) return ctx.forbidden();
    try {
      const servicio = await llamar('/estado');
      ctx.body = {
        ...servicio,
        avisos: await desparejos(),
        pendientes: await pendientes(servicio.sitio?.builtAt),
        urlPrevia: process.env.PREVIEW_URL || null,
      };
    } catch (e) {
      ctx.body = { fase: 'sin-servicio', ultimo: null, avisos: [], error: (e as Error).message };
    }
  };

  const publicar = async (ctx: Dato) => {
    if (!puede(ctx)) return ctx.forbidden();
    const { firstname, lastname, email } = ctx.state.user;
    const usuario = [firstname, lastname].filter(Boolean).join(' ') || email;
    try {
      ctx.body = await llamar('/publicar', { method: 'POST', body: JSON.stringify({ usuario }) });
    } catch (e) {
      ctx.status = 502;
      ctx.body = { error: (e as Error).message };
    }
  };

  const previa = async (ctx: Dato) => {
    if (!puede(ctx)) return ctx.forbidden();
    const { firstname, lastname, email } = ctx.state.user;
    try {
      ctx.body = await llamar('/previa', { method: 'POST', body: JSON.stringify({ usuario: [firstname, lastname].filter(Boolean).join(' ') || email }) });
    } catch (e) {
      ctx.status = 502;
      ctx.body = { error: (e as Error).message };
    }
  };

  /** Enciende o apaga la cabecera que hace que los navegadores borren su caché del sitio. */
  const cache = async (ctx: Dato) => {
    if (!puede(ctx)) return ctx.forbidden();
    const activa = ctx.request.body?.activa;
    if (typeof activa !== 'boolean') return ctx.badRequest('Falta «activa»');
    const { firstname, lastname, email } = ctx.state.user;
    try {
      ctx.body = await llamar('/cache', { method: 'POST', body: JSON.stringify({ activa, usuario: [firstname, lastname].filter(Boolean).join(' ') || email }) });
    } catch (e) {
      ctx.status = 502;
      ctx.body = { error: (e as Error).message };
    }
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
    prefix: '/publicar',
    routes: [ruta('GET', '/estado', estado), ruta('POST', '/', publicar), ruta('POST', '/previa', previa), ruta('POST', '/cache', cache)],
  } as Dato);
};
