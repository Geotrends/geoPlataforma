/**
 * Tarjeta de proyecto del carrusel del inicio. Lo que se ve es el texto y la imagen «En la página de inicio»; los datos
 * del detalle, y lo que cambia según el servicio filtrado (sufijo «-servicio»), van en atributos data-proyecto-*.
 */
import { atributo, buscar, escapar, rutaLocal, textoDe } from './plantilla.mjs';

const CAMPOS = { titulo: 'titulo', ano: 'ano', cliente: 'cliente', resumen: 'desc', descripcion: 'desc-full' };
const MEDIOS = { imagen: 'img', portada: 'portada', poster: 'poster' };
const limpio = (t) => t?.replace(/\s+/g, ' ').trim();
const conRuta = (r) => (r ? { ruta: rutaLocal(r) } : undefined);
const esVideo = (m) => /\.(mp4|webm)$/i.test(m?.ruta ?? '');

export function leerProyecto(card) {
    const a = (nombre) => limpio(atributo(card, `data-proyecto-${nombre}`));
    const lista = (nombre) => (atributo(card, nombre) ?? '').split(/\s+/).filter(Boolean);
    const conClase = (clase) => buscar(card, (n) => (atributo(n, 'class') ?? '').split(/\s+/).includes(clase))[0];
    const campos = (sufijo) => ({
        ...Object.fromEntries(Object.entries(CAMPOS).map(([campo, nombre]) => [campo, a(nombre + sufijo)])),
        ...Object.fromEntries(Object.entries(MEDIOS).map(([campo, nombre]) => [campo, conRuta(a(nombre + sufijo))])),
    });
    const servicios = lista('data-servicios');
    const ampliables = lista('data-ampliable');
    return {
        id: atributo(card, 'data-proyecto'),
        grupo: a('categoria'),
        servicios,
        ...campos(''),
        variantes: servicios
            .map((servicio) => ({ servicio, ampliable: ampliables.includes(servicio), ...campos(`-${servicio}`) }))
            .filter((v) => Object.entries(v).some(([campo, valor]) => campo !== 'servicio' && valor)),
        inicio: {
            titulo: limpio(textoDe(conClase('proyecto-card-title'))),
            resumen: limpio(textoDe(conClase('proyecto-card-desc'))),
            imagen: conRuta(atributo(conClase('proyecto-card-img'), 'src')),
        },
    };
}

export function pintarProyecto(p, idioma) {
    const e = escapar;
    const variantes = p.variantes ?? [];
    const datos = [];
    const agregar = (nombre, v) => v && datos.push(`data-proyecto-${nombre}="${e(v)}"`);
    for (const v of [p, ...variantes]) {
        const sufijo = v === p ? '' : `-${v.servicio}`;
        for (const [campo, nombre] of Object.entries(CAMPOS)) agregar(nombre + sufijo, v[campo]);
        for (const [campo, nombre] of Object.entries(MEDIOS)) agregar(nombre + sufijo, v[campo]?.ruta);
    }
    const titulo = p.inicio?.titulo || p.titulo;
    // Las portadas en video se muestran con su imagen fija: el carrusel ya tiene un video de fondo
    const imagen = [
        p.inicio?.imagen,
        p.portada,
        p.poster,
        p.imagen,
        ...variantes.flatMap((v) => [v.portada, v.poster]),
    ].find((m) => m?.ruta && !esVideo(m));
    const medidas = imagen?.ancho && imagen?.alto ? ` width="${imagen.ancho}" height="${imagen.alto}"` : '';
    const ampliables = variantes.filter((v) => v.ampliable).map((v) => v.servicio);
    const sangria = '\n                        ';

    return `<article class="proyecto-card" data-cms-item="${e(p.id)}" data-proyecto="${e(p.id)}" data-proyecto-categoria="${e(p.grupo)}" data-servicios="${e(p.servicios.join(' '))}" data-etiquetas="${e(p.etiquetas.join('|'))}"${ampliables.length ? ` data-ampliable="${e(ampliables.join(' '))}"` : ''}${sangria}${datos.join(sangria)}>
                        <a href="?proyecto=${e(p.id)}#proyectos" class="proyecto-card-link" aria-haspopup="dialog" aria-label="${idioma === 'en' ? 'View details' : 'Ver detalle'}: ${e(titulo)}">
                            <img class="proyecto-card-img" src="${e(imagen?.ruta ?? '')}" alt="" loading="lazy" decoding="async"${medidas}>
                            <div class="proyecto-card-content">
                                <h3 class="proyecto-card-title">${e(titulo)}</h3>
                                <p class="proyecto-card-desc">${e(p.inicio?.resumen || p.resumen)}</p>
                            </div>
                        </a>
                    </article>`;
}
