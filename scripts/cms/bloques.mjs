/** Texto enriquecido de Strapi (formato «blocks») ↔ HTML con las clases de cada diseño. */
import { atributo, enlaceSeguro, escapar, hijos, textoDe } from './plantilla.mjs';

const FORMATOS = { bold: 'strong', italic: 'em', underline: 'u', strikethrough: 's', code: 'code' };

const enLinea = (nodos) =>
    nodos
        .map((n) => {
            if (n.type === 'link') {
                const externo = /^https?:/i.test(n.url) ? ' target="_blank" rel="noopener noreferrer"' : '';
                return `<a href="${escapar(enlaceSeguro(n.url))}" class="texto-enlace"${externo}>${enLinea(n.children)}</a>`;
            }
            const texto = escapar(n.text ?? '').replace(/\n/g, '<br>');
            return Object.entries(FORMATOS).reduce((t, [f, e]) => (n[f] && t ? `<${e}>${t}</${e}>` : t), texto);
        })
        .join('');

const conClase = (clase) => (clase ? ` class="${clase}"` : '');

const pintor =
    ({ p = '', lista = '', titulo = ['h3', ''] } = {}) =>
    (bloques) =>
        bloques
            .map((b) => {
                const dentro = enLinea(b.type === 'list' ? [] : (b.children ?? []));
                if (b.type === 'heading') return `<${titulo[0]}${conClase(titulo[1])}>${dentro}</${titulo[0]}>`;
                if (b.type === 'list') {
                    const e = b.format === 'ordered' ? 'ol' : 'ul';
                    const items = b.children.map((i) => `    <li>${enLinea(i.children)}</li>`).join('\n');
                    return `<${e}${conClase(lista)}>\n${items}\n</${e}>`;
                }
                if (b.type === 'quote') return `<blockquote>${dentro}</blockquote>`;
                return dentro.trim() ? `<p${conClase(p)}>${dentro}</p>` : '';
            })
            .filter(Boolean)
            .join('\n');

const parrafos = pintor();

/** Cuerpo de un artículo: secciones de Strapi (zona dinámica) con el diseño del blog. */
const pintarCuerpo = (secciones) =>
    secciones
        .map((s) => {
            if (s.__component === 'contenido.destacado') {
                return s.estilo === 'conclusion'
                    ? `<div class="blog-detail-conclusion">\n    <p>${escapar(s.texto)}</p>\n</div>`
                    : `<p class="blog-detail-intro">${escapar(s.texto)}</p>`;
            }
            if (s.__component === 'contenido.imagen') {
                const medidas = s.imagen.ancho ? ` width="${s.imagen.ancho}" height="${s.imagen.alto}"` : '';
                const pie = s.pie ? `\n    <figcaption>${escapar(s.pie)}</figcaption>` : '';
                return `<figure class="blog-detail-figure">\n    <img src="${escapar(s.imagen.ruta)}" alt="${escapar(s.alternativo)}" loading="lazy" decoding="async"${medidas}>${pie}\n</figure>`;
            }
            const texto = parrafos(s.texto);
            if (!s.titulo) return texto;
            return `<section class="blog-detail-section">\n    <h2 class="blog-detail-section-title">${escapar(s.titulo)}</h2>\n    ${texto}\n</section>`;
        })
        .join('\n\n');

const leerCuerpo = (contenedor) => {
    const limpio = (n) => textoDe(n).replace(/\s+/g, ' ').trim();
    const partes = [];
    for (const n of hijos(contenedor).filter((h) => h.tagName)) {
        const clase = atributo(n, 'class') ?? '';
        if (/blog-detail-(intro|conclusion)/.test(clase)) {
            const estilo = /intro/.test(clase) ? 'introduccion' : 'conclusion';
            partes.push({ __component: 'contenido.destacado', estilo, texto: limpio(n) });
        } else if (n.tagName === 'section') {
            const [titulo] = hijos(n).filter((h) => h.tagName === 'h2');
            const resto = { childNodes: hijos(n).filter((h) => h !== titulo) };
            partes.push({
                __component: 'contenido.texto',
                titulo: limpio(titulo),
                texto: leerBloques(resto, 'articulo'),
            });
        } else {
            const texto = leerBloques({ childNodes: [n] }, 'articulo');
            const previa = partes.at(-1);
            if (previa?.__component === 'contenido.texto' && !previa.titulo) previa.texto.push(...texto);
            else partes.push({ __component: 'contenido.texto', titulo: null, texto });
        }
    }
    return partes;
};

export const BLOQUES = {
    articulo: { pintar: parrafos },
    cuerpo: { pintar: pintarCuerpo, leer: leerCuerpo },
    vacante: {
        pintar: pintor({
            p: 'trabaja-vacancy-conv-p',
            lista: 'trabaja-vacancy-conv-list',
            titulo: ['p', 'trabaja-vacancy-conv-sub'],
        }),
        esTitulo: (n) => /conv-sub/.test(atributo(n, 'class') ?? ''),
    },
};

/** HTML → bloques. Solo se usa para migrar el contenido que ya existía. */
export function leerBloques(contenedor, estilo) {
    if (BLOQUES[estilo]?.leer) return BLOQUES[estilo].leer(contenedor);
    const { esTitulo = (n) => /^h[1-6]$/.test(n.tagName) } = BLOQUES[estilo] ?? {};
    const linea = (n, formato = {}) => {
        if (n.nodeName === '#text') {
            const text = n.value.replace(/\s+/g, ' ');
            return text ? [{ type: 'text', text, ...formato }] : [];
        }
        if (n.tagName === 'br') return [{ type: 'text', text: '\n', ...formato }];
        const dentro = hijos(n).flatMap((h) =>
            linea(
                h,
                n.tagName === 'strong'
                    ? { ...formato, bold: true }
                    : n.tagName === 'em'
                      ? { ...formato, italic: true }
                      : formato
            )
        );
        return n.tagName === 'a' ? [{ type: 'link', url: atributo(n, 'href'), children: dentro }] : dentro;
    };
    const recortar = (l) => {
        const r = l.length ? l : [{ type: 'text', text: '' }];
        if (r[0].text) r[0].text = r[0].text.trimStart();
        if (r.at(-1).text) r.at(-1).text = r.at(-1).text.trimEnd();
        return r;
    };
    return hijos(contenedor)
        .filter((n) => n.tagName)
        .map((n) => {
            if (n.tagName === 'ul' || n.tagName === 'ol') {
                const children = hijos(n)
                    .filter((h) => h.tagName === 'li')
                    .map((li) => ({ type: 'list-item', children: recortar(hijos(li).flatMap((h) => linea(h))) }));
                return { type: 'list', format: n.tagName === 'ol' ? 'ordered' : 'unordered', children };
            }
            const children = recortar(hijos(n).flatMap((h) => linea(h)));
            return esTitulo(n) ? { type: 'heading', level: 3, children } : { type: 'paragraph', children };
        });
}
