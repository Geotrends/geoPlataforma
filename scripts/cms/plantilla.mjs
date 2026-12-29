/**
 * El HTML de public/ es la plantilla y a la vez la copia de respaldo del contenido.
 * Los atributos data-cms* dicen qué partes vienen del CMS; el build las reemplaza y borra los atributos.
 *
 *   data-cms="clave|clave2; alt=clave; href=clave; @src=clave; @fondo=clave"
 *       texto del elemento (una clave por cada nodo de texto), atributos, e imágenes (@)
 *       En una imagen, «@src=clave|clave2» usa la segunda mientras la primera no esté en el CMS
 *   data-cms-lista="servicio:ciudades"   contenedor de elementos que se pueden agregar, quitar y ordenar
 *   data-cms-item="id"                   un elemento de la lista; el más completo sirve de molde para los nuevos
 *   data-cms-hueco="integrante:2"        posición fija de una lista
 *   data-cms-si=".campo"                 el elemento solo existe si el campo tiene valor
 *   data-cms-bloques=".campo:estilo"     texto enriquecido
 *
 * Dentro de un elemento de lista, «.campo» es del elemento, y los atributos admiten plantillas: href=/blog/{.slug}
 * Solo se toca lo que cambió: con el mismo contenido, la salida es idéntica byte a byte.
 */
import { parse } from 'parse5';
import { BLOQUES, leerBloques } from './bloques.mjs';

const limpio = (t) => t.replace(/\s+/g, ' ').trim();
export const escapar = (t) =>
    String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export const atributo = (n, nombre) => n.attrs?.find((a) => a.name === nombre)?.value;
export const hijos = (n) => (n.content ? n.content.childNodes : n.childNodes) ?? [];
export const buscar = (n, prueba) => hijos(n).flatMap((h) => [...(prueba(h) ? [h] : []), ...buscar(h, prueba)]);
export const textoDe = (n) => (n.nodeName === '#text' ? n.value : hijos(n).map(textoDe).join(''));
export const analizar = (html) => parse(html, { sourceCodeLocationInfo: true });

/** Un enlace del CMS no puede ejecutar código. */
export const enlaceSeguro = (v) => {
    // «linkedin.com/in/x» o «www.x.com» sin https:// serían rutas relativas del sitio: se completan
    if (/^(www\.|(\w+\.)?linkedin\.com([/?#]|$))/i.test(v)) v = `https://${v}`;
    if (/^(https?:|mailto:|tel:)/i.test(v) || /^(#|\/(?!\/)|[\w.-]+([/?#]|$))/.test(v)) return v;
    throw new Error(`Enlace no permitido: «${v}». Use una dirección https://, mailto:, tel: o una ruta del sitio`);
};

const leerMarcas = (valor) =>
    (valor ?? '')
        .split(';')
        .map((m) => m.trim())
        .filter(Boolean)
        .map((m) => {
            const i = m.search(/=/);
            return i > 0 && /^@?[\w-]+$/.test(m.slice(0, i))
                ? { destino: m.slice(0, i), clave: m.slice(i + 1) }
                : { destino: '', clave: m };
        });

const URL_FONDO = /url\((['"]?)(.*?)\1\)/;
export const rutaLocal = (ruta) =>
    ('/' + ruta)
        .replace(/[?#].*$/, '')
        .replace(/\/(\.\.?\/)+/g, '/')
        .replace(/\/{2,}/g, '/');

const textosDe = (n) => hijos(n).filter((h) => h.nodeName === '#text' && h.value.trim());

/* ---------- Escribir ---------- */

export function pintar(html, contenido, { conservarMarcas = false } = {}) {
    const doc = analizar(html);

    const valor = (clave, item) =>
        clave.startsWith('.') ? (item ?? contenido?.articulo)?.[clave.slice(1)] : contenido?.textos?.[clave];
    const imagen = (claves, item) =>
        claves
            .split('|')
            .map((c) => (c.startsWith('.') ? item?.[c.slice(1)] : contenido?.imagenes?.[c]))
            .find((x) => x?.ruta);
    const interpolar = (t, item) =>
        t.includes('{') ? t.replace(/\{(.+?)\}/g, (_, c) => valor(c, item) ?? '') : valor(t, item);

    const listaDe = (nombre, item) => {
        if (nombre.startsWith('.')) return item?.[nombre.slice(1)];
        const [tipo, grupo] = nombre.split(':');
        const lista = contenido?.listas?.[tipo];
        return grupo ? lista?.filter((x) => x.grupo === grupo) : lista;
    };

    function rango(n, item) {
        const loc = n.sourceCodeLocation;
        const cambios = [];
        visitar(n, item, cambios, true);
        return aplicar(loc.startOffset, loc.endOffset, cambios);
    }

    function aplicar(ini, fin, cambios) {
        let salida = '';
        let pos = ini;
        for (const c of cambios.sort((a, b) => a.ini - b.ini || a.fin - b.fin)) {
            salida += html.slice(pos, c.ini) + c.por;
            pos = c.fin;
        }
        return salida + html.slice(pos, fin);
    }

    function ponerAtributo(n, nombre, nuevo, cambios) {
        const loc = n.sourceCodeLocation.startTag ?? n.sourceCodeLocation;
        const donde = loc.attrs?.[nombre] ?? n.sourceCodeLocation.attrs?.[nombre];
        const texto = `${nombre}="${escapar(nuevo)}"`;
        if (donde) cambios.push({ ini: donde.startOffset, fin: donde.endOffset, por: texto });
        else {
            const en = loc.startOffset + 1 + n.tagName.length;
            cambios.push({ ini: en, fin: en, por: ` ${texto}` });
        }
    }

    function ponerImagen(n, destino, img, cambios) {
        if (!img?.ruta) return;
        if (destino === 'fondo') {
            const estilo = atributo(n, 'style') ?? '';
            const actual = estilo.match(URL_FONDO)?.[2];
            if (actual && rutaLocal(actual) === img.ruta) return;
            const url = `url('${img.ruta}')`;
            ponerAtributo(
                n,
                'style',
                actual ? estilo.replace(URL_FONDO, () => url) : `background-image: ${url};`,
                cambios
            );
            return;
        }
        if (rutaLocal(atributo(n, destino) ?? '') === img.ruta) return;
        ponerAtributo(n, destino, img.ruta, cambios);
        if (n.tagName !== 'img' && n.tagName !== 'source') return;
        if (img.ancho && atributo(n, 'width')) ponerAtributo(n, 'width', img.ancho, cambios);
        if (img.alto && atributo(n, 'height')) ponerAtributo(n, 'height', img.alto, cambios);
    }

    function visitar(n, item, cambios, esRaiz = false) {
        const loc = n.sourceCodeLocation;
        if (n.attrs && loc) {
            const si = atributo(n, 'data-cms-si');
            if (contenido && si && !valor(si, item))
                return cambios.push({ ini: loc.startOffset, fin: loc.endOffset, por: '' });

            const hueco = atributo(n, 'data-cms-hueco');
            const lista = hueco && listaDe(hueco.split(':')[0]);
            if (lista && !esRaiz) {
                const suyo = lista[Number(hueco.split(':')[1]) - 1];
                return cambios.push({
                    ini: loc.startOffset,
                    fin: loc.endOffset,
                    por: suyo ? rango(n, suyo) : '',
                });
            }

            if (!conservarMarcas) {
                for (const [nombre, l] of Object.entries(loc.attrs ?? {})) {
                    if (nombre.startsWith('data-cms'))
                        cambios.push({ ini: l.startOffset - 1, fin: l.endOffset, por: '' });
                }
            } else if (item && atributo(n, 'data-cms-item') && item.id && atributo(n, 'data-cms-item') !== item.id) {
                ponerAtributo(n, 'data-cms-item', item.id, cambios);
            }

            if (contenido) {
                for (const { destino, clave } of leerMarcas(atributo(n, 'data-cms'))) {
                    if (destino.startsWith('@')) ponerImagen(n, destino.slice(1), imagen(clave, item), cambios);
                    else if (destino) {
                        const v = interpolar(clave, item);
                        if (v === undefined || v === null || limpio(String(v)) === limpio(atributo(n, destino) ?? ''))
                            continue;
                        ponerAtributo(n, destino, destino === 'href' ? enlaceSeguro(v) : v, cambios);
                    } else {
                        const claves = clave.split('|');
                        textosDe(n).forEach((t, i) => {
                            const v = claves[i] && valor(claves[i], item);
                            if (v === undefined || v === null || limpio(String(v)) === limpio(t.value)) return;
                            const { startOffset: a, endOffset: b } = t.sourceCodeLocation;
                            const crudo = html.slice(a, b);
                            const antes = crudo.match(/^\s*/)[0];
                            const despues = crudo.match(/\s*$/)[0];
                            cambios.push({ ini: a, fin: b, por: antes + escapar(limpio(String(v))) + despues });
                        });
                    }
                }
                const bloques = atributo(n, 'data-cms-bloques');
                if (bloques) {
                    const [clave, estilo] = bloques.split(':');
                    const v = valor(clave, item);
                    if (v && JSON.stringify(v) !== JSON.stringify(leerBloques(n, estilo))) {
                        const { startTag, endTag } = loc;
                        cambios.push({
                            ini: startTag.endOffset,
                            fin: endTag.startOffset,
                            por: `\n${BLOQUES[estilo].pintar(v)}\n`,
                        });
                    }
                    return;
                }
            }

            const nombre = atributo(n, 'data-cms-lista');
            const elementos = nombre && contenido && listaDe(nombre, item);
            if (elementos) {
                const actuales = hijos(n).filter((h) => atributo(h, 'data-cms-item') !== undefined);
                const largo = (h) => h.sourceCodeLocation.endOffset - h.sourceCodeLocation.startOffset;
                const completo = actuales.reduce((a, b) => (largo(b) > largo(a) ? b : a));
                const molde = (id) => actuales.find((h) => atributo(h, 'data-cms-item') === id) ?? completo;
                const ini = actuales[0].sourceCodeLocation.startOffset;
                const fin = actuales.at(-1).sourceCodeLocation.endOffset;
                const sangria = html.slice(0, ini).match(/\s*$/)[0] || '\n';
                cambios.push({
                    ini,
                    fin,
                    por: elementos
                        .map((e, i) => {
                            const suyo = typeof e === 'object' ? { ...e, n: i + 1 } : { valor: e, id: '' };
                            const nodo = typeof e === 'object' ? molde(e.id) : (actuales[i] ?? actuales[0]);
                            return (
                                contenido.pintores?.[nombre]?.(
                                    suyo,
                                    html.slice(nodo.sourceCodeLocation.startOffset, nodo.sourceCodeLocation.endOffset)
                                ) ?? rango(nodo, suyo)
                            );
                        })
                        .join(sangria),
                });
                for (const h of hijos(n)) {
                    const l = h.sourceCodeLocation;
                    if (l && (l.endOffset <= ini || l.startOffset >= fin)) visitar(h, item, cambios);
                }
                return;
            }
        }
        for (const h of hijos(n)) visitar(h, item, cambios);
    }

    const cambios = [];
    visitar(doc, null, cambios);
    return aplicar(0, html.length, cambios);
}

/* ---------- Leer ---------- */

/** Contenido que hoy tiene el HTML, con la misma forma que espera pintar(). `propio`: campos «.x» fuera de una lista. */
export function leer(html, lectores = {}) {
    const textos = {};
    const imagenes = {};
    const listas = {};

    const visitar = (n, item) => {
        if (n.attrs) {
            for (const { destino, clave: claves } of leerMarcas(atributo(n, 'data-cms'))) {
                // De una imagen con respaldo («clave|clave2») solo es suya la primera clave
                const clave = destino.startsWith('@') ? claves.split('|')[0] : claves;
                const poner = (c, v) => {
                    if (c.startsWith('.')) item[c.slice(1)] ??= v;
                    else if (destino.startsWith('@')) imagenes[c] ??= v;
                    else textos[c] ??= { valor: v, clase: destino || n.tagName };
                };
                if (destino === '@fondo')
                    poner(clave, { ruta: rutaLocal((atributo(n, 'style') ?? '').match(URL_FONDO)?.[2] ?? '') });
                else if (destino.startsWith('@'))
                    poner(clave, { ruta: rutaLocal(atributo(n, destino.slice(1)) ?? '') });
                else if (destino) {
                    const v = limpio(atributo(n, destino) ?? '');
                    if (!clave.includes('{') && v !== '#') poner(clave, v);
                } else clave.split('|').forEach((c, i) => c && poner(c, limpio(textosDe(n)[i]?.value ?? '')));
            }
            const si = atributo(n, 'data-cms-si');
            if (si && item[si.slice(1)] === undefined && !buscar(n, (h) => atributo(h, 'data-cms')).length)
                item[si.slice(1)] = true;
            const bloques = atributo(n, 'data-cms-bloques');
            if (bloques) {
                const [clave, estilo] = bloques.split(':');
                item[clave.slice(1)] = leerBloques(n, estilo);
                return;
            }
            const hueco = atributo(n, 'data-cms-hueco');
            if (hueco || atributo(n, 'data-cms-solo-pintar') !== undefined) return;
            const nombre = atributo(n, 'data-cms-lista');
            if (nombre) {
                const propios = hijos(n).filter((h) => atributo(h, 'data-cms-item') !== undefined);
                const leidos = propios.map((h) => {
                    const nuevo = lectores[nombre]?.(h) ?? { id: atributo(h, 'data-cms-item') };
                    if (!lectores[nombre]) visitar(h, nuevo);
                    return nuevo;
                });
                if (nombre.startsWith('.')) item[nombre.slice(1)] = leidos.map((l) => l.valor);
                else listas[nombre] = leidos;
                for (const h of hijos(n)) if (!propios.includes(h)) visitar(h, item);
                return;
            }
        }
        for (const h of hijos(n)) visitar(h, item);
    };
    const propio = {};
    visitar(analizar(html), propio);
    return { textos, imagenes, listas, propio };
}
