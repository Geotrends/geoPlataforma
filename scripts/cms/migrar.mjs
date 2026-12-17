/**
 * Carga a Strapi el contenido que hoy está en el HTML (es y en). Se puede repetir: lo que ya existe se actualiza.
 * Uso: CMS_URL=http://localhost:1337 CMS_TOKEN=<token de acceso completo> node scripts/cms/migrar.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extraer } from './contenido.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');
const { CMS_URL, CMS_TOKEN } = process.env;
if (!CMS_URL || !CMS_TOKEN) throw new Error('Faltan CMS_URL y CMS_TOKEN');

const api = async (metodo, ruta, cuerpo) => {
    const r = await fetch(`${CMS_URL.replace(/\/$/, '')}${ruta}`, {
        method: metodo,
        headers: {
            Authorization: `Bearer ${CMS_TOKEN}`,
            ...(cuerpo && !(cuerpo instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        },
        body: cuerpo instanceof FormData ? cuerpo : cuerpo && JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    if (!r.ok) throw new Error(`${metodo} ${ruta.split('?')[0]} → ${r.status} ${texto.slice(0, 400)}`);
    return texto ? JSON.parse(texto) : {};
};

const subidas = new Map();
const mime = {
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.mp4': 'video/mp4',
    '.svg': 'image/svg+xml',
};
async function subir(ruta) {
    if (!ruta) return undefined;
    if (subidas.has(ruta)) return subidas.get(ruta);
    const archivo = path.join(RAIZ, ruta.replace(/^\//, ''));
    if (!fs.existsSync(archivo)) throw new Error(`No existe el archivo ${ruta}`);
    const nombre = ruta.replace(/^\/img_video\//, '').replace(/\//g, '__');
    const previo = await api('GET', `/api/upload/files?filters[name][$eq]=${encodeURIComponent(nombre)}`);
    let id = previo[0]?.id;
    if (!id) {
        const f = new FormData();
        f.append(
            'files',
            new Blob([fs.readFileSync(archivo)], { type: mime[path.extname(archivo)] ?? 'application/octet-stream' }),
            nombre
        );
        id = (await api('POST', '/api/upload', f))[0].id;
    }
    subidas.set(ruta, id);
    return id;
}
const media = (m) => subir(m?.ruta);

const DOCS = new Map();
/** Crea o actualiza un documento por clave y devuelve su documentId. */
async function guardar(plural, idioma, filtro, datos, docId) {
    const q = Object.entries(filtro)
        .map(([k, v]) => `filters[${k}][$eq]=${encodeURIComponent(v)}`)
        .join('&');
    if (!docId) docId = (await api('GET', `/api/${plural}?locale=${idioma}&status=draft&${q}`)).data[0]?.documentId;
    if (docId) {
        await api('PUT', `/api/${plural}/${docId}?locale=${idioma}`, { data: datos });
        return docId;
    }
    return (await api('POST', `/api/${plural}?locale=${idioma}`, { data: datos })).data.documentId;
}

const EXTRA = {
    es: [
        { clave: 'clasificacion-fuentes', etiqueta: 'Clasificación de fuentes' },
        { clave: 'medicion-vibraciones', etiqueta: 'Medición de vibraciones' },
    ],
    en: [
        { clave: 'clasificacion-fuentes', etiqueta: 'Source classification' },
        { clave: 'medicion-vibraciones', etiqueta: 'Vibration measurement' },
    ],
};

const MAPAS = {
    servicio: {
        plural: 'servicios',
        clave: (x) => ({ grupo: x.grupo, clave: x.clave }),
        datos: async (x) => ({
            grupo: x.grupo,
            clave: x.clave,
            etiqueta: x.etiqueta,
            titulo: x.titulo,
            descripcion: x.descripcion,
            imagen: await media(x.imagen),
            alternativo: x.alternativo || x.titulo,
            enPagina: x.enPagina,
            enlace: x.enlace,
            enInicio: x.enInicio,
            ordenInicio: x.ordenInicio || 100,
            resumen: x.resumen,
            orden: x.orden,
        }),
    },
    proyecto: {
        plural: 'proyectos',
        clave: (x) => ({ slug: x.id }),
        datos: async (x) => ({
            slug: x.id,
            grupo: x.grupo,
            servicios: x.servicios.map((servicio) => ({ servicio })),
            titulo: x.titulo,
            ano: x.ano,
            cliente: x.cliente,
            resumen: x.resumen,
            descripcion: x.descripcion || x.resumen,
            imagen: await media(x.imagen || x.portada || x.poster || x.variantes?.find((v) => v.imagen)?.imagen),
            portada: await media(x.portada),
            poster: await media(x.poster),
            orden: x.orden,
            variantes: await Promise.all(
                x.variantes.map(async (v) => ({
                    servicio: v.servicio,
                    ampliable: Boolean(v.ampliable),
                    titulo: v.titulo,
                    ano: v.ano,
                    cliente: v.cliente,
                    resumen: v.resumen,
                    descripcion: v.descripcion,
                    imagen: await media(v.imagen),
                    portada: await media(v.portada),
                    poster: await media(v.poster),
                }))
            ),
            inicio: {
                mostrar: Boolean(x.inicio?.mostrar),
                orden: x.inicio?.orden ?? 100,
                titulo: x.inicio?.titulo,
                resumen: x.inicio?.resumen,
                imagen: await media(x.inicio?.imagen),
            },
        }),
    },
    integrante: {
        plural: 'integrantes',
        clave: (x, i) => ({ orden: x.orden ?? i }),
        datos: async (x) => ({
            nombre: x.nombre,
            cargo: x.cargo,
            foto: await media(x.foto),
            linkedin: typeof x.linkedin === 'string' && x.linkedin.startsWith('http') ? x.linkedin : null,
            funciones: x.funciones,
            orden: x.orden,
        }),
    },
    pregunta: {
        plural: 'preguntas',
        clave: (x) => ({ orden: x.orden }),
        datos: async (x) => ({ grupo: x.grupo, pregunta: x.pregunta, respuesta: x.respuesta, orden: x.orden }),
    },
    vacante: {
        plural: 'vacantes',
        clave: (x) => ({ orden: x.orden }),
        datos: async (x) => ({
            titulo: x.titulo,
            apertura: x.apertura,
            cierre: x.cierre,
            cuerpo: x.cuerpo,
            orden: x.orden,
        }),
    },
    articulo: {
        plural: 'articulos',
        clave: (x) => ({ slug: x.slug }),
        datos: async (x) => ({
            slug: x.slug,
            titulo: x.titulo,
            tituloTarjeta: x.tituloTarjeta,
            resumen: x.resumen,
            portada: await media(x.portada),
            fecha: x.fecha,
            cuerpo: x.cuerpo.map((s) => ({
                __component: s.__component,
                titulo: s.titulo || undefined,
                texto: s.texto,
                estilo: s.estilo,
            })),
        }),
    },
};

const contenido = { es: extraer(RAIZ, 'es'), en: extraer(RAIZ, 'en') };
for (const idioma of ['es', 'en']) {
    const extra = EXTRA[idioma].map((e, i) => ({
        id: `industria-${e.clave}`,
        grupo: 'industria',
        ...e,
        titulo: e.etiqueta,
        descripcion: e.etiqueta,
        enPagina: false,
        enlace: false,
        enInicio: false,
        orden: 900 + i,
        alternativo: e.etiqueta,
        // No se muestra en ninguna página (enPagina: false); solo da nombre a la etiqueta de los proyectos
        imagen: { ruta: '/img_video/servicios/industria/clasificacionFuentes.webp' },
    }));
    contenido[idioma].listas.servicio.push(...extra);
}

for (const [tipo, m] of Object.entries(MAPAS)) {
    for (const idioma of ['es', 'en']) {
        for (const [i, x] of contenido[idioma].listas[tipo].entries()) {
            // El mismo contenido en los dos idiomas comparte documento: se une por su identificador
            const clave = `${tipo}|${x.id}`;
            const id = await guardar(m.plural, idioma, m.clave(x, i), await m.datos(x, i), DOCS.get(clave));
            DOCS.set(clave, id);
        }
    }
    console.log(`${tipo}: ${contenido.es.listas[tipo].length} es / ${contenido.en.listas[tipo].length} en`);
}

for (const idioma of ['es', 'en']) {
    for (const p of contenido[idioma].paginas) {
        const secciones = await Promise.all(
            p.secciones.map(async (s) => ({
                clave: s.clave,
                nombre: s.nombre,
                textos: s.textos.map((t) => ({ clave: t.clave, etiqueta: t.etiqueta, valor: t.valor })),
                imagenes: (
                    await Promise.all(
                        s.imagenes.map(async (im) => ({
                            clave: im.clave,
                            etiqueta: im.etiqueta,
                            archivo: await media(im.archivo),
                        }))
                    )
                ).filter((im) => im.archivo),
            }))
        );
        const clave = `pagina|${p.clave}`;
        DOCS.set(
            clave,
            await guardar(
                'paginas',
                idioma,
                { clave: p.clave },
                { clave: p.clave, nombre: p.nombre, secciones },
                DOCS.get(clave)
            )
        );
    }
    console.log(`páginas ${idioma}: ${contenido[idioma].paginas.length}`);
}
console.log(`archivos subidos: ${subidas.size}`);
