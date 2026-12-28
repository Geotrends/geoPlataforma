/** Contenido del sitio: cómo se lee del HTML (para la migración) y cómo se aplica en el build. */
import fs from 'node:fs';
import path from 'node:path';
import { analizar, atributo, buscar, leer, pintar, textoDe } from './plantilla.mjs';
import { etiquetaDeMensaje, etiquetasDePaginas } from './etiquetas.mjs';
import { leerProyecto, pintarProyecto } from './proyectos.mjs';

export const IDIOMAS = ['es', 'en'];
const SITIO = 'https://geotrends.co';
/** Secciones sin un título propio del que sacar el nombre. */
const NOMBRES = {
    seo: 'Buscadores y redes sociales',
    'global-menu': 'Menú',
    'global-pie': 'Pie de página',
    'global-articulo': 'Página de artículo',
    'error-page-logo': 'Logo',
    'error-page-code': 'Código',
    'error-page-text': 'Explicación',
    'error-page-actions': 'Botones',
    'section-seo-intro': 'Introducción para buscadores',
    'contacto-cards': 'Teléfono, correo y ubicación',
    'contacto-map-section': 'Mapa',
    'about-tabs': 'Pestañas',
    'about-bg': 'Fondo de la página',
    template: 'Propósito',
    'template-2': 'Valores corporativos',
    'proyectos-filters-container': 'Proyectos: filtros',
    'proyectos-content': 'Proyectos: aviso sin resultados',
    'proyecto-panel': 'Proyectos: ventana de detalle',
    'proyecto-imagen-modal': 'Proyectos: imagen ampliada',
};

/** Cómo se llama cada página en el editor. */
const PAGINAS = {
    404: 'Página no encontrada (404)',
    blog: 'Blog (listado)',
    ciudades: 'Servicios para ciudades',
    contacto: 'Contacto',
    global: 'Menú y pie de página (en todas las páginas)',
    index: 'Inicio',
    industria: 'Servicios para industria',
    mensajes: 'Mensajes y avisos del sitio',
    nosotros: 'Nosotros',
    'politicas-privacidad': 'Políticas de privacidad',
    'representaciones-distribucion': 'Representación y distribución',
    'trabaja-con-nosotros': 'Trabaja con nosotros',
};

const carpeta = (raiz, idioma) => path.join(raiz, 'html', idioma === 'en' ? 'en' : '');
const paginasDe = (dir) =>
    fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.html') && fs.readFileSync(path.join(dir, f), 'utf8').includes('data-cms'));
const rutaTextos = (raiz, idioma) => path.join(raiz, 'js/textos', `${idioma}.js`);
const MENSAJES = /(window\.GEO_TEXTOS = )(\{[\s\S]*\})(;\s*)$/;

export const leerMensajes = (raiz, idioma) =>
    JSON.parse(fs.readFileSync(rutaTextos(raiz, idioma), 'utf8').match(MENSAJES)[2]);

/* ---------- Leer el HTML ---------- */

/** Nombre de una sección para el editor: su primer título, o su clave. */
function nombresDeSecciones(html) {
    const nombres = {};
    const vistas = buscar(analizar(html), (n) => atributo(n, 'data-cms'));
    for (const n of vistas) {
        for (const [, seccion, resto] of atributo(n, 'data-cms').matchAll(/([\w-]+)\/([\w-]+)/g)) {
            if (!/^titulo/.test(resto) && nombres[seccion]) continue;
            const texto = textoDe(n).replace(/\s+/g, ' ').trim() || atributo(n, 'data-titulo');
            if (/^titulo/.test(resto) && texto) nombres[seccion] ??= texto;
        }
    }
    return nombres;
}

const enSecciones = ({ textos, imagenes }, nombres, etiquetas = {}) => {
    const secciones = new Map();
    const de = (clave) => {
        const s = clave.split('/')[0];
        if (!secciones.has(s))
            secciones.set(s, { clave: s, nombre: nombres[s] ?? s, textos: [], imagenes: [], grupos: [] });
        return secciones.get(s);
    };
    // Lo que es de una tarjeta (paso, pestaña…) va en su grupo; lo demás, en la sección
    const lugar = (clave, tipo) => {
        const seccion = de(clave);
        const nombre = etiquetas[clave]?.grupo;
        if (!nombre) return seccion[tipo];
        let grupo = seccion.grupos.find((g) => g.nombre === nombre);
        if (!grupo) seccion.grupos.push((grupo = { nombre, textos: [], imagenes: [] }));
        return grupo[tipo];
    };
    for (const [clave, { valor }] of Object.entries(textos))
        lugar(clave, 'textos').push({ clave, etiqueta: etiquetas[clave]?.etiqueta, valor });
    for (const [clave, { ruta }] of Object.entries(imagenes))
        lugar(clave, 'imagenes').push({ clave, etiqueta: etiquetas[clave]?.etiqueta, archivo: { ruta } });
    return [...secciones.values()];
};

/** Todo el contenido de un idioma con la misma forma que entrega el CMS. */
export function extraer(raiz, idioma) {
    const dir = carpeta(raiz, idioma);
    const paginas = [];
    const global = { textos: {}, imagenes: {} };
    const listas = {};
    const etiquetas = etiquetasDePaginas(raiz);

    for (const f of paginasDe(dir)) {
        const html = fs.readFileSync(path.join(dir, f), 'utf8');
        const { listas: propias, ...c } = leer(html, { proyecto: leerProyecto });
        const propio = { textos: {}, imagenes: {} };
        for (const t of ['textos', 'imagenes']) {
            for (const [k, v] of Object.entries(c[t])) {
                if (k.startsWith('global-')) global[t][k] ??= v;
                else propio[t][k] = v;
            }
        }
        const nombres = { ...nombresDeSecciones(html), ...NOMBRES };
        const clavePagina = f.replace('.html', '');
        paginas.push({
            clave: clavePagina,
            nombre: PAGINAS[clavePagina],
            secciones: enSecciones(propio, nombres, etiquetas[clavePagina]),
        });
        for (const [k, v] of Object.entries(propias)) listas[k] ??= v;
    }

    const articulo = fs.readdirSync(path.join(dir, 'blog')).map((f) => {
        const slug = f.replace('.html', '');
        const { textos, propio } = leer(fs.readFileSync(path.join(dir, 'blog', f), 'utf8'));
        for (const [k, v] of Object.entries(textos)) global.textos[k] ??= v;
        const { tituloTarjeta, resumen, portada } = listas.articulo.find((a) => a.id === slug);
        return {
            id: slug,
            slug,
            titulo: propio.titulo,
            tituloTarjeta,
            resumen,
            portada,
            fecha: propio.fecha,
            cuerpo: propio.cuerpo,
        };
    });

    const mensajes = Object.entries(leerMensajes(raiz, idioma)).map(([clave, valor]) => ({
        clave,
        etiqueta: etiquetaDeMensaje(clave),
        valor,
    }));
    paginas.push({
        clave: 'global',
        nombre: PAGINAS.global,
        secciones: enSecciones(global, NOMBRES, etiquetas.global),
    });
    paginas.push({
        clave: 'mensajes',
        nombre: PAGINAS.mensajes,
        secciones: [{ clave: 'mensajes', nombre: 'Mensajes', textos: mensajes, imagenes: [], grupos: [] }],
    });
    return { paginas, listas: unir({ ...listas, articulo }) };
}

/** Junta lo que el HTML repite en varias páginas en un solo registro por servicio, proyecto, etc. */
function unir(l) {
    const enOrden = (lista) => lista.map((x, i) => ({ ...x, doc: x.id, orden: (i + 1) * 10 }));
    const servicio = ['ciudades', 'industria'].flatMap((grupo) => {
        const inicio = l[`servicioInicio:${grupo}`];
        return l[`servicio:${grupo}`].map((s) => {
            const destacado = inicio.find((x) => x.id === s.id);
            return {
                ...s,
                grupo,
                enlace: s.enlace ?? true,
                enPagina: true,
                enInicio: Boolean(destacado),
                resumen: destacado?.resumen,
            };
        });
    });
    const proyecto = l.proyecto.map((p, i) => ({ ...p, inicio: { mostrar: true, orden: (i + 1) * 10, ...p.inicio } }));
    return {
        servicio: enOrden(servicio),
        proyecto: enOrden(proyecto),
        articulo: enOrden(l.articulo),
        integrante: enOrden(l.integrante.map((x) => ({ ...x, funciones: x.funciones.join('\n') }))),
        pregunta: enOrden(l.pregunta),
        vacante: enOrden(l.vacante),
    };
}

/* ---------- Aplicar en el build ---------- */

const porOrden = (a, b) => (a.orden ?? 1e6) - (b.orden ?? 1e6) || String(a.id).localeCompare(String(b.id));

const ordenEnInicio = (p) => (p.inicio?.mostrar ? (p.inicio.orden ?? 1e6) : 1e7);

/** Listas que se ven en varias páginas, derivadas del contenido de cada tipo. */
function derivar(listas, idioma) {
    const l = Object.fromEntries(Object.entries(listas).map(([k, v]) => [k, [...v].sort(porOrden)]));
    const servicio = l.servicio.filter((s) => s.enPagina);
    const etiquetaDe = (c) => l.servicio.find((s) => s.clave === c)?.etiqueta ?? c;
    return {
        ...l,
        servicio,
        servicioInicio: l.servicio.filter((s) => s.enInicio).sort((a, b) => a.ordenInicio - b.ordenInicio),
        filtro: servicio
            .filter((s, i) => servicio.findIndex((x) => x.clave === s.clave) === i)
            .map((s) => ({ ...s, id: s.clave })),
        // El carrusel muestra todos los proyectos: primero los marcados «En la página de inicio», en su orden
        proyecto: l.proyecto
            .map((p) => ({ ...p, etiquetas: p.servicios.map(etiquetaDe) }))
            .sort((a, b) => ordenEnInicio(a) - ordenEnInicio(b)),
        integrante: l.integrante.map((i) => ({
            ...i,
            funciones: i.funciones
                ?.split('\n')
                .map((x) => x.trim())
                .filter(Boolean),
        })),
        articulo: l.articulo
            .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || porOrden(a, b))
            .map((a) => ({
                ...a,
                tituloTarjeta: a.tituloTarjeta || a.titulo,
                tituloPagina: `${a.titulo} - Geotrends`,
                ano: String(a.fecha).slice(0, 4),
                portadaRuta: a.portada?.ruta,
                [idioma === 'en' ? 'slugEn' : 'slugEs']: a.slug,
            })),
    };
}

const aplanar = (paginas) => {
    const textos = {};
    const imagenes = {};
    for (const s of paginas.flatMap((p) => p?.secciones ?? [])) {
        for (const parte of [s, ...(s.grupos ?? [])]) {
            for (const t of parte.textos ?? []) if (t.valor) textos[t.clave] = t.valor;
            for (const i of parte.imagenes ?? []) if (i.archivo) imagenes[i.clave] = i.archivo;
        }
    }
    return { textos, imagenes };
};

/**
 * El carrusel de proyectos vivía en la página «Proyectos» del CMS: sus textos se siguen leyendo de allí mientras no
 * estén en «Inicio».
 */
export const seccionesDeProyectos = (pagina) => ({
    secciones: (pagina?.secciones ?? []).filter((s) => /^proyectos?-/.test(s.clave)),
});

const cambiarJsonLd = (html, antes, despues) =>
    html.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/g, (_, a, json, b) => {
        let nuevo = json;
        for (const clave of ['seo/titulo', 'seo/descripcion']) {
            const [v, n] = [antes[clave]?.valor, despues[clave]].map(
                (t) => t && JSON.stringify(t).slice(1, -1).replace(/</g, '\\u003c')
            );
            if (v && n && v !== n) nuevo = nuevo.split(`"${v}"`).join(`"${n}"`);
        }
        return a + nuevo + b;
    });

/** Escribe el contenido en las páginas de `raiz` (dist/ en el build). Devuelve avisos para el editor. */
export function aplicar(raiz, contenido, opciones = {}) {
    const avisos = [];
    const listasPorIdioma = Object.fromEntries(IDIOMAS.map((i) => [i, derivar(contenido[i].listas, i)]));
    const { es, en } = listasPorIdioma;
    for (const tipo of ['servicio', 'proyecto', 'articulo', 'integrante', 'pregunta', 'vacante']) {
        if (!contenido.es.listas[tipo]?.length && tipo !== 'vacante')
            throw new Error(`El CMS no devolvió ningún «${tipo}» publicado en español`);
        for (const [a, b, falta] of [
            [es, en, 'inglés'],
            [en, es, 'español'],
        ]) {
            for (const x of a[tipo])
                if (!b[tipo].some((y) => y.doc === x.doc))
                    avisos.push(`${tipo} «${x.titulo ?? x.nombre ?? x.pregunta}» no está publicado en ${falta}`);
        }
    }
    for (const x of [...es.articulo, ...en.articulo]) {
        x.slugEs = es.articulo.find((a) => a.doc === x.doc)?.slug ?? x.slug;
        x.slugEn = en.articulo.find((a) => a.doc === x.doc)?.slug ?? x.slug;
    }

    for (const idioma of IDIOMAS) {
        const dir = carpeta(raiz, idioma);
        const { paginas } = contenido[idioma];
        const de = (clave) => paginas.find((p) => p.clave === clave);
        const listas = listasPorIdioma[idioma];
        const pintores = { proyecto: (p) => pintarProyecto(p, idioma) };
        const componer = (html, datos) => {
            const salida = pintar(html, { ...datos, pintores }, opciones);
            return cambiarJsonLd(salida, leer(html, { proyecto: leerProyecto }).textos, datos.textos);
        };

        for (const f of paginasDe(dir)) {
            const clave = f.replace('.html', '');
            if (!de(clave))
                avisos.push(`la página «${clave}» no está publicada en ${idioma}: se usa la copia del repositorio`);
            const ruta = path.join(dir, f);
            const heredadas = clave === 'index' ? seccionesDeProyectos(de('proyectos')) : null;
            const datos = { ...aplanar([de('global'), heredadas, de(clave)]), listas };
            fs.writeFileSync(ruta, componer(fs.readFileSync(ruta, 'utf8'), datos));
        }

        const blog = path.join(dir, 'blog');
        const moldes = new Map(
            fs.readdirSync(blog).map((f) => [f.replace('.html', ''), fs.readFileSync(path.join(blog, f), 'utf8')])
        );
        for (const f of fs.readdirSync(blog)) fs.rmSync(path.join(blog, f));
        for (const a of listas.articulo) {
            if (!/^[a-z0-9-]+$/.test(a.slug)) throw new Error(`Dirección de artículo no válida: «${a.slug}»`);
            const molde = moldes.get(a.slug) ?? [...moldes.values()][0];
            fs.writeFileSync(
                path.join(blog, `${a.slug}.html`),
                pintarArticulo(molde, a, aplanar([de('global')]), opciones)
            );
        }

        const mensajes = aplanar([de('mensajes')]).textos;
        const js = rutaTextos(raiz, idioma);
        const unidos = { ...leerMensajes(raiz, idioma), ...mensajes };
        const texto = JSON.stringify(unidos, null, 4).replace(/</g, '\\u003c');
        fs.writeFileSync(
            js,
            fs.readFileSync(js, 'utf8').replace(MENSAJES, (_, a, _b, c) => a + texto + c)
        );
    }
    return avisos;
}

function pintarArticulo(molde, articulo, global, opciones) {
    return pintar(molde, { ...global, listas: {}, articulo }, opciones);
}

/** El sitemap lista las páginas fijas; los artículos salen del contenido. */
export function sitemap(raiz) {
    const ruta = path.join(raiz, 'sitemap.xml');
    const urls = IDIOMAS.flatMap((i) =>
        fs
            .readdirSync(path.join(carpeta(raiz, i), 'blog'))
            .map((f) => `${SITIO}${i === 'en' ? '/en' : ''}/blog/${f.replace('.html', '')}`)
    );
    const lineas = urls
        .sort()
        .map((u) => `  <url><loc>${u}</loc><changefreq>monthly</changefreq><priority>0.7</priority></url>\n`);
    fs.writeFileSync(ruta, fs.readFileSync(ruta, 'utf8').replace('</urlset>', `${lineas.join('')}</urlset>`));
}
