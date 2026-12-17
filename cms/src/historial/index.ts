import type { Core } from '@strapi/strapi';
import { adaptar, fotografiar, iguales, populateDe, type Dato } from './contenido';

export const VERSION = 'api::historial.version';

type Accion = 'previo' | 'guardado' | 'publicado' | 'despublicado' | 'descartado' | 'restaurado' | 'borrado';

const ACCIONES: Record<string, Accion> = {
  create: 'guardado',
  clone: 'guardado',
  update: 'guardado',
  publish: 'publicado',
  unpublish: 'despublicado',
  discardDraft: 'descartado',
  delete: 'borrado',
};

export const conHistorial = (uid: string) => uid.startsWith('api::') && uid !== VERSION;

/** Última versión escrita en cada petición: «Publicar» guarda y publica, y debe quedar una sola. */
const enEstaPeticion = new WeakMap<object, Map<string, number>>();
const restaurando = new WeakSet<object>();

const peticion = (strapi: Core.Strapi) => strapi.requestContext.get() as Dato;

const versiones = (strapi: Core.Strapi) => strapi.db.query(VERSION as any);

/** Estado actual del borrador en cada idioma pedido (sin `idiomas`, todos). */
export const estadoActual = async (strapi: Core.Strapi, uid: string, documento: string, idiomas?: (string | null)[]) => {
  const modelo = strapi.getModel(uid as any) as Dato;
  const filas = await strapi.db.query(uid as any).findMany({
    where: { documentId: documento, ...(modelo.options?.draftAndPublish ? { publishedAt: null } : {}) },
    select: ['locale'],
  });
  const presentes: (string | null)[] = filas.map((f: Dato) => f.locale ?? null);

  const estados: { idioma: string | null; contenido: Dato }[] = [];
  for (const idioma of presentes.filter((i) => !idiomas || idiomas.includes(i))) {
    const entrada = await strapi.documents(uid as any).findOne({
      documentId: documento,
      ...(idioma ? { locale: idioma } : {}),
      ...(modelo.options?.draftAndPublish ? { status: 'draft' } : {}),
      populate: populateDe(strapi, modelo.attributes),
    } as Dato);
    if (entrada) estados.push({ idioma, contenido: fotografiar(strapi, modelo.attributes, entrada) });
  }
  return estados;
};

const ultima = (strapi: Core.Strapi, tipo: string, documento: string, idioma: string | null): Promise<Dato> =>
  versiones(strapi).findOne({ where: { tipo, documento, idioma }, orderBy: { id: 'desc' } });

const registrar = async (
  strapi: Core.Strapi,
  tipo: string,
  documento: string,
  accion: Accion,
  { idioma, contenido }: { idioma: string | null; contenido: Dato }
) => {
  const anterior = await ultima(strapi, tipo, documento, idioma);
  const sinCambios = Boolean(anterior) && anterior.accion !== 'borrado' && iguales(anterior.contenido, contenido);
  if (sinCambios && (accion === 'previo' || accion === 'guardado')) return;

  const ctx = peticion(strapi);
  const usuario = accion === 'previo' ? undefined : ctx?.state?.user;
  const propias = ctx ? (enEstaPeticion.get(ctx) ?? new Map<string, number>()) : undefined;
  if (ctx && propias) enEstaPeticion.set(ctx, propias);

  const clave = `${tipo}|${documento}|${idioma}`;
  if (sinCambios && propias?.get(clave) === anterior.id) {
    await versiones(strapi).update({ where: { id: anterior.id }, data: { accion } });
    return;
  }

  const nueva = await versiones(strapi).create({
    data: {
      tipo,
      documento,
      idioma,
      accion,
      contenido,
      autor: usuario ? [usuario.firstname, usuario.lastname].filter(Boolean).join(' ') || usuario.username || null : null,
      autorId: usuario?.id ?? null,
      createdAt: new Date(),
    },
  });
  if (accion !== 'previo') propias?.set(clave, nueva.id);
};

const idiomasDe = (resultado: Dato): (string | null)[] =>
  (resultado?.entries ?? [resultado]).filter(Boolean).map((e: Dato) => e.locale ?? null);

/**
 * Guarda una versión en cada cambio. Va en la misma transacción que el cambio:
 * o quedan los dos, o ninguno, así que no puede haber un cambio sin historial.
 */
export const activarHistorial = (strapi: Core.Strapi) => {
  strapi.documents.use(async (context: Dato, next: () => Promise<Dato>) => {
    const { uid, action, params } = context;
    let accion = ACCIONES[action];
    if (!accion || !conHistorial(uid)) return next();

    const ctx = peticion(strapi);
    if (accion === 'guardado' && ctx && restaurando.has(ctx)) accion = 'restaurado';

    return strapi.db.transaction(async () => {
      if (['update', 'discardDraft', 'delete'].includes(action)) {
        // Cubre lo que cambió sin pasar por aquí: contenido anterior al historial o campos compartidos entre idiomas.
        const antes = await estadoActual(strapi, uid, params.documentId);
        for (const estado of antes) await registrar(strapi, uid, params.documentId, 'previo', estado);

        if (action === 'delete') {
          const resultado = await next();
          const quedan = (await estadoActual(strapi, uid, params.documentId)).map((e) => e.idioma);
          for (const estado of antes.filter((e) => !quedan.includes(e.idioma))) {
            await registrar(strapi, uid, params.documentId, 'borrado', estado);
          }
          return resultado;
        }
      }

      const resultado = await next();
      const documento = resultado?.documentId ?? params.documentId;
      const idiomas = idiomasDe(resultado);
      if (documento && idiomas.length) {
        for (const estado of await estadoActual(strapi, uid, documento, idiomas)) {
          await registrar(strapi, uid, documento, accion, estado);
        }
      }
      return resultado;
    });
  });
};

/** Devuelve el contenido de una versión al borrador. Nunca publica. */
export const restaurar = async (
  strapi: Core.Strapi,
  version: Dato,
  filtrar: (datos: Dato) => Promise<Dato> | Dato = (datos) => datos
) => {
  const modelo = strapi.getModel(version.tipo) as Dato;
  const omitidos: string[] = [];
  const data = await filtrar(await adaptar(strapi, modelo.attributes, version.contenido, omitidos));
  const ctx = peticion(strapi);
  if (ctx) restaurando.add(ctx);
  try {
    await strapi.documents(version.tipo).update({
      documentId: version.documento,
      ...(version.idioma ? { locale: version.idioma } : {}),
      data,
    } as Dato);
  } finally {
    if (ctx) restaurando.delete(ctx);
  }
  return { omitidos };
};
