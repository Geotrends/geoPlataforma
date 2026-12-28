/**
 * Carga a Strapi el contenido que hoy está en el HTML (es y en).
 *
 *   node scripts/cms/migrar.mjs               Carga completa: lo que ya existe se SOBRESCRIBE con lo del HTML.
 *                                             Solo para llenar un CMS vacío. En uno con cambios, los pierde.
 *   node scripts/cms/migrar.mjs --solo-nuevo  Agrega solo lo que falta (secciones y textos nuevos de las páginas,
 *                                             servicios, proyectos y artículos nuevos) y no toca nada de lo existente.
 *   node scripts/cms/migrar.mjs --agrupar     Como --solo-nuevo, y además ordena los textos e imágenes de las páginas
 *                                             en grupos (Tarjeta 1, Tarjeta 2…) conservando lo que se editó en el CMS.
 *
 * Uso: CMS_URL=http://localhost:1337 CMS_TOKEN=<token de acceso completo> node scripts/cms/migrar.mjs [--solo-nuevo|--agrupar]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extraer, seccionesDeProyectos } from './contenido.mjs';

const AGRUPAR = process.argv.includes('--agrupar');
const SOLO_NUEVO = AGRUPAR || process.argv.includes('--solo-nuevo');
// MIGRAR_RAIZ: carpeta con el sitio (html/, js/textos/, img_video/); por defecto, public/. La usan las pruebas.
const RAIZ = process.env.MIGRAR_RAIZ
    ? path.resolve(process.env.MIGRAR_RAIZ)
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');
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
const consulta = (filtro) =>
    Object.entries(filtro)
        .map(([k, v]) => `filters[${k}][$eq]=${encodeURIComponent(v)}`)
        .join('&');

/** Crea o actualiza un documento por clave y devuelve su documentId. Con --solo-nuevo, lo que existe no se toca. */
async function guardar(plural, idioma, filtro, datos, docId) {
    if (!docId)
        docId = (await api('GET', `/api/${plural}?locale=${idioma}&status=draft&${consulta(filtro)}`)).data[0]
            ?.documentId;
    if (docId && SOLO_NUEVO) return docId;
    // datos puede ser una función: así con --solo-nuevo no se preparan (ni se suben imágenes) de lo que ya existe
    const cuerpo = typeof datos === 'function' ? await datos() : datos;
    if (docId) {
        await api('PUT', `/api/${plural}/${docId}?locale=${idioma}`, { data: cuerpo });
        return docId;
    }
    nuevos += 1;
    return (await api('POST', `/api/${plural}?locale=${idioma}`, { data: cuerpo })).data.documentId;
}
let nuevos = 0;

/* ---------- --solo-nuevo: páginas ---------- */
let agregados = 0;
let reorganizados = 0;
const conBorrador = [];
const POBLAR =
    'populate[secciones][populate][textos]=true&populate[secciones][populate][imagenes][populate]=archivo' +
    '&populate[secciones][populate][grupos][populate][textos]=true' +
    '&populate[secciones][populate][grupos][populate][imagenes][populate]=archivo';

const paginaExistente = async (idioma, clave, estado = 'draft') =>
    (await api('GET', `/api/paginas?locale=${idioma}&status=${estado}&${consulta({ clave })}&${POBLAR}`)).data[0];

/** Las partes de una sección: lo suelto y cada grupo (tarjeta 1, tarjeta 2…). */
const partesDe = (s) => [{ nombre: null, textos: s.textos ?? [], imagenes: s.imagenes ?? [] }, ...(s.grupos ?? [])];

/** Lo que una persona puede cambiar en una página, sin los números internos de Strapi. */
const contenidoDe = (secciones) =>
    secciones.map((s) => ({
        clave: s.clave,
        nombre: s.nombre,
        partes: partesDe(s).map((p) => ({
            nombre: p.nombre ?? null,
            textos: p.textos.map((t) => [t.clave, t.etiqueta, t.valor]),
            imagenes: p.imagenes.map((im) => [im.clave, im.etiqueta, im.alternativo ?? null, im.archivo?.id]),
        })),
    }));

const textoPlano = (t) => ({ clave: t.clave, etiqueta: t.etiqueta, valor: t.valor });
const imagenPlana = (im) => ({
    clave: im.clave,
    etiqueta: im.etiqueta,
    alternativo: im.alternativo,
    archivo: im.archivo?.id,
});
/** Una sección de Strapi como se vuelve a enviar: sin números internos, con los grupos. */
const seccionPlana = (s) => ({
    clave: s.clave,
    nombre: s.nombre,
    textos: s.textos.map(textoPlano),
    imagenes: s.imagenes.map(imagenPlana),
    grupos: (s.grupos ?? []).map((g) => ({
        nombre: g.nombre,
        textos: g.textos.map(textoPlano),
        imagenes: g.imagenes.map(imagenPlana),
    })),
});

/**
 * Agrega a la página las secciones, textos e imágenes que le faltan (se reconocen por su clave, estén sueltos o en un
 * grupo) y deja intacto todo lo demás: valores editados, textos alternativos y orden. Con --agrupar, además pasa cada
 * texto e imagen a su grupo y le pone la etiqueta nueva, sin cambiar su valor. Devuelve cuántos cambió.
 * Si alguien dejó cambios sin publicar en esa página, lo nuevo se guarda también como borrador y no se publica nada
 * por ellos: se publicará junto con sus cambios.
 */
async function completarPagina(idioma, previa, nuevas) {
    let n = 0;
    const secciones = previa.secciones.map(seccionPlana);
    const donde = (actual, tipo, clave) => {
        for (const parte of [actual, ...actual.grupos]) {
            const i = parte[tipo].findIndex((x) => x.clave === clave);
            if (i >= 0) return { parte, i };
        }
        return null;
    };
    const parteDe = (actual, nombre) => {
        if (!nombre) return actual;
        let g = actual.grupos.find((x) => x.nombre === nombre);
        if (!g) actual.grupos.push((g = { nombre, textos: [], imagenes: [] }));
        return g;
    };
    for (const nueva of nuevas) {
        const actual = secciones.find((s) => s.clave === nueva.clave);
        if (!actual) {
            secciones.push(nueva);
            const cuantos = partesDe(nueva).reduce((a, p) => a + p.textos.length + p.imagenes.length, 0);
            n += cuantos;
            agregados += cuantos;
            continue;
        }
        for (const parte of partesDe(nueva)) {
            for (const tipo of ['textos', 'imagenes']) {
                for (const x of parte[tipo]) {
                    const hallado = donde(actual, tipo, x.clave);
                    if (!hallado) {
                        parteDe(actual, parte.nombre)[tipo].push(x);
                        n += 1;
                        agregados += 1;
                    } else if (AGRUPAR) {
                        const destino = parteDe(actual, parte.nombre);
                        const existente = hallado.parte[tipo][hallado.i];
                        const cambia =
                            hallado.parte !== destino || (existente.etiqueta ?? null) !== (x.etiqueta ?? null);
                        if (!cambia) continue;
                        hallado.parte[tipo].splice(hallado.i, 1);
                        destino[tipo].push({ ...existente, etiqueta: x.etiqueta });
                        n += 1;
                        reorganizados += 1;
                    }
                }
            }
        }
    }
    if (!n) return 0;
    // Sin «status», Strapi guarda y publica; con status=draft solo guarda el borrador
    const publicada = await paginaExistente(idioma, previa.clave, 'published');
    const alDia =
        publicada && JSON.stringify(contenidoDe(publicada.secciones)) === JSON.stringify(contenidoDe(previa.secciones));
    if (!alDia) conBorrador.push(`${previa.clave} (${idioma})`);
    await api('PUT', `/api/paginas/${previa.documentId}?locale=${idioma}${alDia ? '' : '&status=draft'}`, {
        data: { secciones },
    });
    return n;
}

/** Pone en las secciones del carrusel los valores que tienen en la antigua página «Proyectos» del CMS. */
function heredar(secciones, proyectos) {
    const valores = new Map(
        seccionesDeProyectos(proyectos)
            .secciones.flatMap(partesDe)
            .flatMap((p) => p.textos)
            .map((t) => [t.clave, t.valor])
    );
    for (const t of secciones.flatMap(partesDe).flatMap((p) => p.textos)) t.valor = valores.get(t.clave) || t.valor;
}

/** El logo del modo claro empieza con la imagen que ya tiene el logo de la portada en el CMS. */
function heredarLogo(secciones, previa) {
    const imagenes = (l) => l.flatMap(partesDe).flatMap((p) => p.imagenes);
    const actual = imagenes(previa.secciones).find((im) => im.clave === 'hero/imagen')?.archivo?.id;
    const claro = imagenes(secciones).find((im) => im.clave === 'hero/imagen-claro');
    if (actual && claro) claro.archivo = actual;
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
        // Se distingue por su posición, que el CMS permite cambiar: con --solo-nuevo solo se carga si no hay ninguno
        soloSiVacia: true,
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
        // Se distingue por su posición, que el CMS permite cambiar: con --solo-nuevo solo se carga si no hay ninguno
        soloSiVacia: true,
        plural: 'preguntas',
        clave: (x) => ({ orden: x.orden }),
        datos: async (x) => ({ grupo: x.grupo, pregunta: x.pregunta, respuesta: x.respuesta, orden: x.orden }),
    },
    vacante: {
        // Se distingue por su posición, que el CMS permite cambiar: con --solo-nuevo solo se carga si no hay ninguno
        soloSiVacia: true,
        plural: 'vacantes',
        clave: (x) => ({ orden: x.orden }),
        datos: async (x) => ({
            titulo: x.titulo,
            apertura: x.apertura,
            cierre: x.cierre,
            // La imagen de la tarjeta era la misma para todas, puesta por CSS: se carga como imagen de cada vacante
            imagen: await media({ ruta: '/img_video/trabaja/b96bd895-ef15-4ecd-9639-6cbcb5633a99.webp' }),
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
        if (SOLO_NUEVO && m.soloSiVacia) {
            const { data } = await api('GET', `/api/${m.plural}?locale=${idioma}&status=draft&pagination[pageSize]=1`);
            if (data.length) continue;
        }
        for (const [i, x] of contenido[idioma].listas[tipo].entries()) {
            // El mismo contenido en los dos idiomas comparte documento: se une por su identificador
            const clave = `${tipo}|${x.id}`;
            const id = await guardar(m.plural, idioma, m.clave(x, i), () => m.datos(x, i), DOCS.get(clave));
            DOCS.set(clave, id);
        }
    }
    console.log(`${tipo}: ${contenido.es.listas[tipo].length} es / ${contenido.en.listas[tipo].length} en`);
}

for (const idioma of ['es', 'en']) {
    for (const p of contenido[idioma].paginas) {
        const imagenes = (lista) =>
            Promise.all(
                lista.map(async (im) => ({
                    clave: im.clave,
                    etiqueta: im.etiqueta,
                    archivo: await media(im.archivo),
                }))
            ).then((l) => l.filter((im) => im.archivo));
        const textos = (lista) => lista.map((t) => ({ clave: t.clave, etiqueta: t.etiqueta, valor: t.valor }));
        const secciones = await Promise.all(
            p.secciones.map(async (s) => ({
                clave: s.clave,
                nombre: s.nombre,
                textos: textos(s.textos),
                imagenes: await imagenes(s.imagenes),
                grupos: await Promise.all(
                    (s.grupos ?? []).map(async (g) => ({
                        nombre: g.nombre,
                        textos: textos(g.textos),
                        imagenes: await imagenes(g.imagenes),
                    }))
                ),
            }))
        );
        const clave = `pagina|${p.clave}`;
        if (SOLO_NUEVO) {
            const previa = await paginaExistente(idioma, p.clave);
            if (previa) {
                // Los textos del carrusel pasan de la página «Proyectos» a «Inicio» con lo que se haya editado allí
                if (p.clave === 'index') {
                    heredar(secciones, await paginaExistente(idioma, 'proyectos', 'published'));
                    heredarLogo(secciones, previa);
                }
                await completarPagina(idioma, previa, secciones);
                DOCS.set(clave, previa.documentId);
                continue;
            }
        }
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
if (SOLO_NUEVO) {
    console.log(`agregado: ${nuevos} documentos nuevos y ${agregados} textos o imágenes nuevos en páginas`);
    if (AGRUPAR) console.log(`reorganizado: ${reorganizados} textos o imágenes pasaron a su grupo`);
    if (conBorrador.length)
        console.log(`con cambios sin publicar (lo nuevo quedó en el borrador): ${conBorrador.join(', ')}`);
}
console.log(`archivos subidos: ${subidas.size}`);
