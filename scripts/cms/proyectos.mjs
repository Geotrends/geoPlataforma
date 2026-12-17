/** Tarjeta de proyecto: el mismo proyecto cambia de portada, título y descripción según el servicio filtrado. */
import { atributo, buscar, escapar, rutaLocal, textoDe } from './plantilla.mjs';

const CAMPOS = { titulo: 'titulo', ano: 'ano', cliente: 'cliente', resumen: 'desc', descripcion: 'desc-full' };
const limpio = (t) => t?.replace(/\s+/g, ' ').trim();
const conRuta = (r) => (r ? { ruta: rutaLocal(r) } : undefined);

export function leerProyecto(card) {
    const a = (nombre) => limpio(atributo(card, `data-proyecto-${nombre}`));
    const grupo = a('categoria');
    const esCiudad = grupo === 'ciudades';
    const servicios = (atributo(card, 'data-servicios') ?? atributo(card, 'data-servicio'))
        .split(/\s+/)
        .filter(Boolean);
    const ampliables = (atributo(card, 'data-ampliable') ?? '').split(/\s+/);

    const portadaDe = (sufijo) => {
        const n = buscar(card, (x) => new RegExp(`\\bproyecto-card-${sufijo}\\b`).test(atributo(x, 'class') ?? ''))[0];
        if (!n) return {};
        if (n.tagName === 'img') {
            const [ancho, alto] = ['width', 'height'].map((m) => Number(atributo(n, m)));
            return { portada: { ...conRuta(atributo(n, 'src')), ancho, alto } };
        }
        const [fuente] = buscar(n, (x) => x.tagName === 'source');
        return { portada: conRuta(atributo(fuente, 'src')), poster: conRuta(atributo(n, 'data-poster')) };
    };
    const campos = (s) => {
        const c = Object.fromEntries(Object.entries(CAMPOS).map(([campo, nombre]) => [campo, a(nombre + s)]));
        // En ciudades, la descripción por servicio se escribió en «desc» y la general en «desc-long»
        if (esCiudad && s) c.descripcion = c.resumen;
        if (esCiudad && s) c.resumen = undefined;
        if (esCiudad && !s) c.descripcion = a('desc-long');
        c.imagen = conRuta(a((esCiudad ? 'img' : 'img-interna') + s));
        return Object.assign(c, s ? (esCiudad ? portadaDe(`portada${s}`) : { portada: conRuta(a('img' + s)) }) : {});
    };

    const base = campos('');
    if (!esCiudad) Object.assign(base, a('img') ? { portada: conRuta(a('img')) } : portadaDe('video'));
    const [resumenVisible] = buscar(card, (x) => /proyecto-card-desc/.test(atributo(x, 'class') ?? ''));
    return {
        id: atributo(card, 'data-proyecto'),
        grupo,
        servicios,
        ...base,
        resumen: base.resumen ?? limpio(textoDe(resumenVisible)),
        variantes: servicios
            .map((servicio) => ({ servicio, ampliable: ampliables.includes(servicio), ...campos(`-${servicio}`) }))
            .filter((v) => Object.entries(v).some(([c, x]) => c !== 'servicio' && x)),
    };
}

const media = (m, poster, clase, visible, alt) => {
    if (!m?.ruta) return '';
    const oculto = visible ? '' : ' style="display: none;"';
    if (/\.(mp4|webm)$/i.test(m.ruta)) {
        return `<video class="proyecto-card-video ${clase}" muted loop playsinline webkit-playsinline="true" preload="none" aria-hidden="true"${oculto}${poster?.ruta ? ` data-poster="${escapar(poster.ruta)}"` : ''}>
                                            <source src="${escapar(m.ruta)}" type="video/${m.ruta.endsWith('webm') ? 'webm' : 'mp4'}">
                                        </video>`;
    }
    const medidas = m.ancho && m.alto ? ` width="${m.ancho}" height="${m.alto}"` : '';
    return `<img decoding="async" loading="lazy" class="proyecto-card-img-static ${clase}" src="${escapar(m.ruta)}" alt="${escapar(alt)}" aria-hidden="true"${oculto}${medidas}>`;
};

export function pintarProyecto(p, idioma) {
    const e = escapar;
    const esCiudad = p.grupo === 'ciudades';
    const datos = [];
    const agregar = (nombre, v) => v && datos.push(`data-proyecto-${nombre}="${e(v)}"`);
    for (const v of [p, ...(p.variantes ?? [])]) {
        const s = v === p ? '' : `-${v.servicio}`;
        for (const [campo, nombre] of Object.entries(CAMPOS)) agregar(nombre + s, v[campo]);
        agregar((esCiudad ? 'img' : 'img-interna') + s, v.imagen?.ruta);
        const portadaFija = v.portada?.ruta && !/\.(mp4|webm)$/i.test(v.portada.ruta);
        if (!esCiudad && portadaFija) agregar('img' + s, v.portada.ruta);
    }

    let portadas;
    if (esCiudad) {
        const con = p.variantes.filter((v) => v.portada);
        const primera = con.find((v) => v.servicio === 'iot') ?? con[0];
        portadas = con.length
            ? con.map((v) => media(v.portada, v.poster, `proyecto-card-portada-${v.servicio}`, v === primera, p.titulo))
            : [media(p.portada, p.poster, 'proyecto-card-portada-base', true, p.titulo)];
    } else {
        if (!p.portada) agregar('img', p.variantes.find((v) => v.portada)?.portada.ruta);
        portadas = [
            /\.(mp4|webm)$/i.test(p.portada?.ruta ?? '')
                ? media(p.portada, p.poster, '', true, '').replace('card-video "', 'card-video"')
                : '',
        ];
    }
    const ampliables = p.variantes.filter((v) => v.ampliable).map((v) => v.servicio);
    const sangria = '\n                                ';
    const dentro = portadas
        .filter(Boolean)
        .map((m) => `\n                                        ${m}`)
        .join('');

    return `<article class="proyecto-card proyecto-card-${e(p.id)}" data-cms-item="${e(p.id)}" data-servicios="${e(p.servicios.join(' '))}" data-etiquetas="${e(p.etiquetas.join('|'))}" data-proyecto="${e(p.id)}"${ampliables.length ? ` data-ampliable="${e(ampliables.join(' '))}"` : ''} data-proyecto-categoria="${e(p.grupo)}"${sangria}${datos.join(sangria)}>
                                <a href="proyectos.html?proyecto=${e(p.id)}" class="proyecto-card-link-wrap" aria-label="${idioma === 'en' ? 'View details' : 'Ver detalle'} ${e(p.titulo)}">
                                    <div class="proyecto-card-img">${dentro}${dentro ? '\n                                    ' : ''}</div>
                                    <div class="proyecto-card-content">
                                        <h2 class="proyecto-card-title">${e(p.titulo)}</h2>
                                        <p class="proyecto-card-desc">${e(p.resumen)}</p>
                                    </div>
                                </a>
                            </article>`;
}
