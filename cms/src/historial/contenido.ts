import { isDeepStrictEqual } from 'node:util';
import type { Core } from '@strapi/strapi';

/** Los esquemas cambian con el tiempo, así que aquí se recorren como datos y no con tipos fijos. */
export type Dato = any;
type Atributos = Record<string, Dato>;

const INTERNOS = new Set([
  'id', 'documentId', 'createdAt', 'updatedAt', 'publishedAt', 'firstPublishedAt',
  'createdBy', 'updatedBy', 'locale', 'localizations',
]);

const CAMPOS_MEDIA = ['documentId', 'name', 'url', 'mime', 'alternativeText'];

/** Campos que edita una persona. El lado inverso de una relación se guarda en el otro contenido. */
export const camposDe = (atributos: Atributos) =>
  Object.entries(atributos).filter(
    ([nombre, a]) => !INTERNOS.has(nombre) && a.type !== 'password' && !(a.type === 'relation' && a.mappedBy)
  );

const atributosDe = (strapi: Core.Strapi, uid: string): Atributos | undefined =>
  (strapi.getModel(uid as any) as Dato)?.attributes;

const esLista = (a: Dato) =>
  a.type === 'media' ? Boolean(a.multiple) : a.type === 'relation' ? /Many$/.test(a.relation) : Boolean(a.repeatable);

const campoTitulo = (strapi: Core.Strapi, uid: string) =>
  Object.entries(atributosDe(strapi, uid) ?? {}).find(([n, a]) => !INTERNOS.has(n) && a.type === 'string')?.[0];

export const populateDe = (strapi: Core.Strapi, atributos: Atributos): Dato => {
  const populate: Dato = {};
  for (const [nombre, a] of camposDe(atributos)) {
    if (a.type === 'media') populate[nombre] = { fields: CAMPOS_MEDIA };
    else if (a.type === 'relation') {
      const titulo = campoTitulo(strapi, a.target);
      populate[nombre] = { fields: titulo ? ['documentId', titulo] : ['documentId'] };
    } else if (a.type === 'component') {
      populate[nombre] = { populate: populateDe(strapi, atributosDe(strapi, a.component) ?? {}) };
    } else if (a.type === 'dynamiczone') {
      populate[nombre] = {
        on: Object.fromEntries(
          a.components.map((c: string) => [c, { populate: populateDe(strapi, atributosDe(strapi, c) ?? {}) }])
        ),
      };
    }
  }
  return populate;
};

const mapear = (valor: Dato, fn: (v: Dato) => Dato) => (Array.isArray(valor) ? valor.map(fn) : valor ? fn(valor) : null);

/** Deja solo lo editable: sin ids de componentes ni fechas, que cambian en cada guardado. */
export const fotografiar = (strapi: Core.Strapi, atributos: Atributos, entrada: Dato): Dato => {
  const foto: Dato = {};
  for (const [nombre, a] of camposDe(atributos)) {
    const valor = entrada[nombre] ?? null;
    if (a.type === 'media') {
      foto[nombre] = mapear(valor, (v) => ({ id: v.id, nombre: v.name, url: v.url, mime: v.mime }));
    } else if (a.type === 'relation') {
      const titulo = campoTitulo(strapi, a.target);
      foto[nombre] = mapear(valor, (v) => ({ documentId: v.documentId, titulo: (titulo && v[titulo]) || v.documentId }));
    } else if (a.type === 'component') {
      foto[nombre] = mapear(valor, (v) => fotografiar(strapi, atributosDe(strapi, a.component) ?? {}, v));
    } else if (a.type === 'dynamiczone') {
      foto[nombre] = (valor ?? []).map((v: Dato) => ({
        __component: v.__component,
        ...fotografiar(strapi, atributosDe(strapi, v.__component) ?? {}, v),
      }));
    } else foto[nombre] = valor;
  }
  return JSON.parse(JSON.stringify(foto));
};

export const iguales = (a: Dato, b: Dato) => isDeepStrictEqual(a ?? null, b ?? null);

const NUMERICOS = new Set(['integer', 'float', 'decimal']);

/** Un valor simple antiguo solo sirve si todavía cabe en el tipo actual del campo. */
const sigueValiendo = (a: Dato, valor: Dato) => {
  if (valor === null || a.type === 'json') return true;
  if (a.type === 'boolean') return typeof valor === 'boolean';
  if (NUMERICOS.has(a.type)) return typeof valor === 'number';
  if (a.type === 'blocks') return Array.isArray(valor);
  if (a.type === 'enumeration') return a.enum.includes(valor);
  return typeof valor === 'string' || (a.type === 'biginteger' && typeof valor === 'number');
};

/**
 * Convierte una versión en datos que el esquema de hoy acepta. Lo que ya no existe
 * (campos, tipos de sección, imágenes o contenidos borrados) se omite y se anota en `omitidos`.
 */
export const adaptar = async (
  strapi: Core.Strapi,
  atributos: Atributos,
  foto: Dato,
  omitidos: string[],
  ruta = ''
): Promise<Dato> => {
  const datos: Dato = {};
  const vigentes = new Map(camposDe(atributos));

  for (const nombre of Object.keys(foto)) {
    if (nombre !== '__component' && !vigentes.has(nombre)) omitidos.push(`${ruta}${nombre}`);
  }

  for (const [nombre, a] of vigentes) {
    if (!(nombre in foto)) continue;
    const donde = `${ruta}${nombre}`;
    const valor = foto[nombre];
    const lista: Dato[] = Array.isArray(valor) ? valor : valor ? [valor] : [];
    const compuesto = ['media', 'relation', 'component', 'dynamiczone'].includes(a.type);

    if (!compuesto) {
      if (sigueValiendo(a, valor)) datos[nombre] = valor;
      else omitidos.push(donde);
      continue;
    }

    const buenos: Dato[] = [];
    for (const v of lista) {
      if (a.type === 'media') {
        const existe = v?.id && (await strapi.db.query('plugin::upload.file').findOne({ where: { id: v.id }, select: ['id'] }));
        if (existe) buenos.push(v.id);
        else omitidos.push(`${donde} (${v?.nombre ?? 'archivo'})`);
      } else if (a.type === 'relation') {
        const existe = v?.documentId && (await strapi.db.query(a.target).findOne({ where: { documentId: v.documentId }, select: ['id'] }));
        if (existe) buenos.push({ documentId: v.documentId });
        else omitidos.push(`${donde} (${v?.titulo ?? 'contenido'})`);
      } else {
        const uid = a.type === 'component' ? a.component : v?.__component;
        const hijos = atributosDe(strapi, uid);
        if (!hijos || typeof v !== 'object' || (a.type === 'dynamiczone' && !a.components.includes(uid))) {
          omitidos.push(`${donde} (${uid ?? 'sección'})`);
          continue;
        }
        const dentro = await adaptar(strapi, hijos, v, omitidos, `${donde}.`);
        buenos.push(a.type === 'dynamiczone' ? { __component: uid, ...dentro } : dentro);
      }
    }

    if (a.type === 'relation') datos[nombre] = { set: buenos };
    else datos[nombre] = a.type === 'dynamiczone' || esLista(a) ? buenos : (buenos[0] ?? null);
  }
  return datos;
};

const textoDeBloques = (nodo: Dato): string =>
  typeof nodo?.text === 'string' ? nodo.text : (nodo?.children ?? []).map(textoDeBloques).join('');

/** Versión en texto de un valor, para comparar en el panel. No necesita el esquema. */
export const legible = (valor: Dato): string => {
  if (valor === null || valor === undefined || valor === '') return '';
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (Array.isArray(valor)) {
    const bloques = valor.length > 0 && valor.every((v) => v?.type && v?.children);
    return valor.map((v) => (bloques ? textoDeBloques(v) : legible(v))).filter(Boolean).join(bloques ? '\n' : '\n\n');
  }
  if (typeof valor !== 'object') return String(valor);
  if (valor.url && valor.nombre) return valor.nombre;
  if (valor.documentId && valor.titulo) return valor.titulo;
  return Object.entries(valor)
    .filter(([clave]) => clave !== '__component')
    .map(([, v]) => legible(v))
    .filter(Boolean)
    .join('\n');
};
