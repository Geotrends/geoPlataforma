import { createHash } from 'node:crypto';
import type { Core } from '@strapi/strapi';

/** Entrega todo el contenido del sitio en una sola respuesta: es lo que lee el build. */
type Dato = any;
const IDIOMAS = ['es', 'en'];

const media = (m: Dato) =>
  m
    ? { url: m.url, mime: m.mime, nombre: m.name, ancho: m.width ?? undefined, alto: m.height ?? undefined }
    : undefined;

const POPULAR: Record<string, Dato> = {
  servicio: { imagen: true },
  proyecto: {
    servicios: true,
    imagen: true,
    portada: true,
    poster: true,
    variantes: { populate: { imagen: true, portada: true, poster: true } },
    inicio: { populate: { imagen: true } },
  },
  integrante: { foto: true },
  pregunta: '*',
  vacante: { imagen: true },
  articulo: {
    portada: true,
    cuerpo: { on: { 'contenido.texto': {}, 'contenido.imagen': { populate: { imagen: true } }, 'contenido.destacado': {} } },
  },
  pagina: {
    secciones: {
      populate: {
        textos: true,
        imagenes: { populate: { archivo: true } },
        grupos: { populate: { textos: true, imagenes: { populate: { archivo: true } } } },
      },
    },
  },
};

const base = (x: Dato) => ({ id: x.documentId, doc: x.documentId, orden: x.orden ?? 100 });

const MAPAS: Record<string, (x: Dato) => Dato> = {
  servicio: (x) => ({
    ...base(x),
    id: `${x.grupo}-${x.clave}`,
    grupo: x.grupo,
    clave: x.clave,
    etiqueta: x.etiqueta,
    titulo: x.titulo,
    descripcion: x.descripcion,
    imagen: media(x.imagen),
    alternativo: x.alternativo,
    enPagina: x.enPagina,
    enlace: x.enlace,
    enInicio: x.enInicio,
    ordenInicio: x.ordenInicio,
    resumen: x.resumen,
  }),
  proyecto: (x) => ({
    ...base(x),
    id: x.slug,
    grupo: x.grupo,
    servicios: (x.servicios ?? []).map((s: Dato) => s.servicio),
    titulo: x.titulo,
    ano: x.ano,
    cliente: x.cliente,
    resumen: x.resumen,
    descripcion: x.descripcion,
    imagen: media(x.imagen),
    portada: media(x.portada),
    poster: media(x.poster),
    variantes: (x.variantes ?? []).map((v: Dato) => ({
      servicio: v.servicio,
      ampliable: v.ampliable,
      titulo: v.titulo || undefined,
      ano: v.ano || undefined,
      cliente: v.cliente || undefined,
      resumen: v.resumen || undefined,
      descripcion: v.descripcion || undefined,
      imagen: media(v.imagen),
      portada: media(v.portada),
      poster: media(v.poster),
    })),
    inicio: x.inicio
      ? {
          mostrar: x.inicio.mostrar,
          orden: x.inicio.orden,
          titulo: x.inicio.titulo || undefined,
          resumen: x.inicio.resumen || undefined,
          imagen: media(x.inicio.imagen),
        }
      : { mostrar: false },
  }),
  integrante: (x) => ({
    ...base(x),
    nombre: x.nombre,
    cargo: x.cargo,
    foto: media(x.foto),
    linkedin: x.linkedin || undefined,
    funciones: x.funciones ?? '',
  }),
  pregunta: (x) => ({ ...base(x), grupo: x.grupo, pregunta: x.pregunta, respuesta: x.respuesta }),
  vacante: (x) => ({
    ...base(x),
    titulo: x.titulo,
    apertura: x.apertura || undefined,
    cierre: x.cierre || undefined,
    imagen: media(x.imagen),
    cuerpo: x.cuerpo,
  }),
  articulo: (x) => ({
    ...base(x),
    id: x.slug,
    slug: x.slug,
    titulo: x.titulo,
    tituloTarjeta: x.tituloTarjeta || undefined,
    resumen: x.resumen,
    portada: media(x.portada),
    fecha: x.fecha,
    cuerpo: (x.cuerpo ?? []).map((s: Dato) => ({
      __component: s.__component,
      titulo: s.titulo || undefined,
      texto: s.texto,
      estilo: s.estilo,
      imagen: media(s.imagen),
      alternativo: s.alternativo,
      pie: s.pie || undefined,
    })),
  }),
};

export default ({ strapi }: { strapi: Core.Strapi }) => ({
  async find(ctx: Dato) {
    const estado = ctx.query.estado === 'borrador' ? 'draft' : 'published';
    const salida: Dato = {};
    const huella = createHash('sha256');

    for (const idioma of IDIOMAS) {
      const datos = async (nombre: string) => {
        const filas = await strapi.documents(`api::${nombre}.${nombre}` as any).findMany({
          locale: idioma,
          status: estado,
          populate: POPULAR[nombre],
          limit: 1000,
        } as Dato);
        for (const f of filas as Dato[]) huella.update(`${f.documentId}|${idioma}|${f.updatedAt}`);
        return filas as Dato[];
      };
      const listas: Dato = {};
      for (const nombre of Object.keys(MAPAS)) {
        listas[nombre] = (await datos(nombre)).map(MAPAS[nombre]);
      }
      const paginas = (await datos('pagina')).map((p) => ({
        clave: p.clave,
        // Los grupos (tarjeta 1, tarjeta 2…) son solo para quien edita: el sitio recibe los textos e imágenes de la sección juntos
        secciones: (p.secciones ?? []).map((s: Dato) => {
          const partes: Dato[] = [s, ...(s.grupos ?? [])];
          return {
            clave: s.clave,
            nombre: s.nombre,
            textos: partes.flatMap((x) => x.textos ?? []).map((t: Dato) => ({ clave: t.clave, valor: t.valor })),
            imagenes: partes
              .flatMap((x) => x.imagenes ?? [])
              .map((i: Dato) => ({ clave: i.clave, archivo: media(i.archivo) })),
          };
        }),
      }));
      salida[idioma] = { paginas, listas };
    }
    ctx.body = { ...salida, version: huella.digest('hex').slice(0, 16) };
  },
});
