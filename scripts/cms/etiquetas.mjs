/**
 * Nombres que ve la persona que edita en Strapi: «Valores corporativos › Título de la tarjeta 2» en vez de «template-2/titulo-3».
 * Se calculan una vez, a partir del HTML en español, y valen para los dos idiomas.
 */
import fs from 'node:fs';
import path from 'node:path';
import { analizar, atributo, buscar, hijos, textoDe } from './plantilla.mjs';

const ROL = {
    titulo: 'Título',
    parrafo: 'Texto',
    texto: 'Texto',
    descripcion: 'Descripción',
    accesible: 'Texto accesible (lectores de pantalla)',
    enlace: 'Enlace',
    boton: 'Botón',
    imagen: 'Imagen',
    'imagen-descripcion': 'Descripción de la imagen',
    destino: 'Dirección a la que lleva',
    video: 'Video',
    'video-portada': 'Imagen de portada del video',
    elemento: 'Elemento',
    ayuda: 'Texto de ayuda',
    campo: 'Texto del campo',
    mapa: 'Mapa',
};
const SEO = {
    titulo: 'Título en Google y pestaña del navegador',
    descripcion: 'Descripción en Google y redes sociales',
};
/** Qué es cada elemento repetido (por la última palabra de su clase CSS). */
const SUSTANTIVO = {
    card: 'tarjeta',
    item: 'elemento',
    step: 'paso',
    tab: 'pestaña',
    link: 'enlace',
    col: 'columna',
    row: 'fila',
    faq: 'pregunta',
    tech: 'tecnología',
    stat: 'dato',
    slide: 'diapositiva',
    group: 'grupo',
    block: 'bloque',
    feature: 'característica',
    benefit: 'beneficio',
    badge: 'etiqueta',
    box: 'caja',
    field: 'campo',
};
const PALABRAS = {
    menu: 'menú',
    videos: 'videos',
    proyectos: 'proyectos',
    cookies: 'cookies',
    contacto: 'contacto',
    tema: 'tema',
};

/** Nombres fijos, para lo que no se entiende por su posición en la página. */
const FIJAS = {
    'hero/imagen': 'Logo en modo oscuro',
    'hero/imagen-claro': 'Logo en modo claro',
    'contacto-main/autorizacion': 'Autorización de datos: texto de la casilla',
    'contacto-main/autorizacion-enlace': 'Autorización de datos: texto del enlace a la política',
    'global-menu/logo': 'Logo en computador, modo oscuro',
    'global-menu/logo-claro': 'Logo en computador, modo claro',
    'global-menu/logo-movil': 'Logo en celular y tableta, modo oscuro',
    'global-menu/logo-movil-claro': 'Logo en celular y tableta, modo claro',
    'global-pie/logo': 'Logo en modo oscuro',
    'global-pie/logo-claro': 'Logo en modo claro',
    'error-page-logo/imagen': 'Logo en modo oscuro',
    'error-page-logo/imagen-claro': 'Logo en modo claro',
};

const corto = (t, n = 38) => {
    const s = t.replace(/\s+/g, ' ').trim();
    return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
};
const clases = (n) => (atributo(n, 'class') ?? '').split(/\s+/).filter(Boolean);
/** El elemento repetido más cercano (una tarjeta entre varias iguales) y su número. */
function repetido(n) {
    for (let p = n.parentNode; p && p.nodeName !== '#document'; p = p.parentNode) {
        const c = clases(p)[0];
        const padre = p.parentNode;
        if (!c || !padre) continue;
        const iguales = hijos(padre).filter((h) => h.attrs && clases(h)[0] === c);
        if (iguales.length > 1 && !hijos(padre).some((h) => atributo(h, 'data-cms-lista'))) {
            const ultima = c.split('-').at(-1);
            return { nombre: SUSTANTIVO[ultima] ?? 'bloque', numero: iguales.indexOf(p) + 1 };
        }
    }
    return null;
}

/** Marcas «destino=clave» de un nodo: [{ destino, clave }]; el destino vacío es el texto del propio elemento. */
const marcas = (n) =>
    (atributo(n, 'data-cms') ?? '')
        .split(';')
        .map((m) => m.trim())
        .filter(Boolean)
        .map((m) => {
            const i = m.search(/=/);
            const tieneDestino = i > 0 && /^@?[\w-]+$/.test(m.slice(0, i));
            return { destino: tieneDestino ? m.slice(0, i) : '', clave: tieneDestino ? m.slice(i + 1) : m };
        })
        .flatMap((x) =>
            x.clave.split('|').map((clave) => ({ ...x, clave: clave.trim(), varias: x.clave.includes('|') }))
        )
        .filter((x) => x.clave && !x.clave.startsWith('.') && !x.clave.includes('{') && x.clave.includes('/'));

const ROLES_CON_TEXTO = new Set([
    'destino',
    'titulo',
    'parrafo',
    'texto',
    'descripcion',
    'enlace',
    'boton',
    'accesible',
    'imagen-descripcion',
    'ayuda',
    'campo',
]);

const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Etiquetas de los textos e imágenes de cada página: { página: { clave → { etiqueta, grupo } } }.
 * El grupo agrupa lo que pertenece a una misma tarjeta (paso, pestaña…) de la sección: «Tarjeta 1», «Tarjeta 2» y, para
 * lo que comparten todas, «Compartido por todas las tarjetas». Un grupo con un solo elemento no se crea.
 * Las claves «global-…» (menú y pie) salen en la página «global».
 */
export function etiquetasDePaginas(raiz) {
    const dir = path.join(raiz, 'html');
    const resultado = {};
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
        const html = fs.readFileSync(path.join(dir, f), 'utf8');
        if (!html.includes('data-cms')) continue;
        const nodos = buscar(analizar(html), (n) => atributo(n, 'data-cms'));
        const filas = [];
        for (const n of nodos) {
            for (const { destino, clave, varias } of marcas(n)) {
                const [seccion, resto] = clave.split('/');
                const base = resto.replace(/-\d+$/, '');
                const rep = repetido(n);
                const valor = varias
                    ? ''
                    : base === 'destino'
                      ? (atributo(n, 'aria-label') ?? textoDe(n))
                      : destino && !destino.startsWith('@')
                        ? atributo(n, destino)
                        : n.nodeName === 'template'
                          ? atributo(n, 'data-titulo')
                          : textoDe(n);
                const previa = filas.find((y) => y.clave === clave);
                if (previa) {
                    // La misma clave en varias tarjetas: es un texto que comparten
                    if (rep && previa.rep && rep.numero !== previa.rep.numero) previa.compartido = true;
                    continue;
                }
                filas.push({ clave, seccion, base, rep, texto: ROLES_CON_TEXTO.has(base) ? corto(valor ?? '') : '' });
            }
        }
        const pagina = (resultado[f.replace('.html', '')] = {});
        const global = (resultado.global ??= {});
        // Grupo de cada elemento; si queda solo en su grupo, no se agrupa
        for (const x of filas) {
            if (!x.rep) continue;
            x.grupo = x.compartido
                ? `Compartido por todas las ${x.rep.nombre}s`
                : `${mayuscula(x.rep.nombre)} ${x.rep.numero}`;
        }
        for (const x of filas)
            if (x.grupo && filas.filter((y) => y.seccion === x.seccion && y.grupo === x.grupo).length < 2)
                x.grupo = null;
        // Primero la etiqueta sin número; si dos de una misma sección y grupo quedan iguales, se numeran
        const cuantas = {};
        for (const x of filas) {
            let rol = x.seccion === 'seo' ? (SEO[x.base] ?? ROL[x.base]) : (ROL[x.base] ?? x.base);
            if (x.rep && !x.grupo) rol += ` (${x.rep.nombre} ${x.rep.numero})`;
            x.etiqueta = FIJAS[x.clave] ?? (x.texto ? `${rol} «${x.texto}»` : rol);
            const k = `${x.seccion}|${x.grupo}|${x.etiqueta}`;
            cuantas[k] = (cuantas[k] ?? 0) + 1;
            x.veces = cuantas[k];
        }
        for (const x of filas) {
            const igual = filas.filter(
                (y) => y.seccion === x.seccion && y.grupo === x.grupo && y.etiqueta === x.etiqueta
            ).length;
            const final = igual > 1 ? `${x.etiqueta} n.º ${x.veces}` : x.etiqueta;
            (x.clave.startsWith('global-') ? global : pagina)[x.clave] ??= {
                etiqueta: final,
                grupo: x.grupo ?? undefined,
            };
        }
    }
    return resultado;
}

/** «cookiesAceptar» → «Cookies: aceptar». */
export function etiquetaDeMensaje(clave) {
    const palabras = clave
        .replace(/([A-Z])/g, ' $1')
        .toLowerCase()
        .split(' ');
    const [tema, ...resto] = palabras.map((p) => PALABRAS[p] ?? p);
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    return resto.length ? `${cap(tema)}: ${resto.join(' ')}` : cap(tema);
}
