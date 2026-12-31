import type { Core } from '@strapi/strapi';

/**
 * Cómo se ve el editor de páginas en Strapi: cada texto e imagen se identifica por su etiqueta («Valores corporativos ›
 * Título de la tarjeta 2») y no por su clave técnica, que queda oculta. Las etiquetas no se editan.
 */
type Configuracion = {
    settings: Record<string, unknown>;
    metadatas: Record<string, { edit?: Record<string, unknown>; list?: Record<string, unknown> }>;
    layouts: { edit: unknown[][]; list: string[] };
};

const campo = (name: string, size = 12) => ({ name, size });

/** Por campo: el nombre que ve quien edita y, debajo, dónde sale en el sitio. */
type Ayudas = Record<string, [etiqueta: string, ayuda?: string]>;
type Pantalla = { campos: Ayudas; principal?: string; columnas?: string[] };

const ORDEN: [string, string] = ['Orden', 'Menor número sale primero. Se usa de 10 en 10 para poder intercalar.'];
const DIRECCION: [string, string] = [
    'Dirección web',
    'El final del enlace. Solo minúsculas, números y guiones. Cambiarla rompe los enlaces ya compartidos.',
];
const PROYECTO: Ayudas = {
    titulo: ['Título del proyecto', 'En la tarjeta del carrusel de Inicio y en la ventana de detalle.'],
    ano: ['Año', 'En la ventana de detalle. Ejemplo: 2025.'],
    cliente: ['Cliente', 'En la ventana de detalle.'],
    resumen: ['Resumen corto', 'Una o dos frases para la tarjeta.'],
    descripcion: ['Descripción completa', 'El texto largo de la ventana de detalle.'],
    imagen: ['Imagen del detalle', 'La que se ve al abrir el proyecto. Recomendado: horizontal, 1600 px de ancho.'],
    portada: ['Portada de la tarjeta', 'Se usa en la tarjeta del carrusel. Si es un video, se muestra la «Imagen fija del video».'],
    poster: ['Imagen fija del video', 'Solo si la portada es un video: la foto que se muestra en su lugar.'],
};

/** Los tipos de contenido y sus partes, menos las páginas (que se ajustan aparte). */
const TIPOS: Record<string, Pantalla> = {
    articulo: {
        principal: 'titulo',
        columnas: ['titulo', 'fecha'],
        campos: {
            titulo: ['Título del artículo', 'El título grande de la página del artículo.'],
            tituloTarjeta: ['Título corto para el listado', 'En la tarjeta del blog. Si queda vacío, se usa el título del artículo.'],
            resumen: ['Resumen del listado', 'Las dos o tres líneas bajo el título, en la tarjeta del blog.'],
            slug: DIRECCION,
            portada: ['Imagen de portada', 'En la tarjeta del blog y arriba del artículo.'],
            fecha: ['Fecha', 'Los artículos más recientes salen primero.'],
            cuerpo: ['Contenido del artículo', 'Bloques en el orden en que se leen: texto, imagen o destacado.'],
            relacionados: ['Artículos relacionados'],
        },
    },
    integrante: {
        principal: 'nombre',
        columnas: ['nombre', 'cargo', 'orden'],
        campos: {
            nombre: ['Nombre y apellido'],
            cargo: ['Cargo'],
            foto: ['Foto', 'En la sección del equipo de Nosotros.'],
            linkedin: ['Enlace de LinkedIn', 'La dirección completa del perfil. Vacío: no sale el ícono.'],
            funciones: ['Funciones', 'Una por línea: cada línea sale como un punto de la lista.'],
            orden: ORDEN,
        },
    },
    pregunta: {
        principal: 'pregunta',
        columnas: ['pregunta', 'grupo', 'orden'],
        campos: { grupo: ['Tema'], pregunta: ['Pregunta'], respuesta: ['Respuesta'], orden: ORDEN },
    },
    proyecto: {
        principal: 'titulo',
        columnas: ['titulo', 'cliente', 'ano', 'grupo'],
        campos: {
            ...PROYECTO,
            slug: DIRECCION,
            grupo: ['Área', 'Ciudades o Industria: decide en qué filtro aparece.'],
            servicios: ['Servicios del proyecto', 'Con qué filtros de servicio aparece en el carrusel.'],
            variantes: ['Cambios según el servicio', 'Opcional: otro texto o imagen cuando se filtra por un servicio concreto.'],
            inicio: ['Destacado en el carrusel', 'Para ponerlo entre los primeros o cambiar lo que dice su tarjeta.'],
            orden: ORDEN,
        },
    },
    servicio: {
        principal: 'titulo',
        columnas: ['titulo', 'grupo', 'orden'],
        campos: {
            grupo: ['Área', 'En qué página sale: Servicios para ciudades o para industria.'],
            clave: ['Código interno', 'Une el servicio con los proyectos. En minúsculas y con guiones. No cambiarlo si ya se usa.'],
            etiqueta: ['Nombre corto', 'En los filtros y etiquetas de los proyectos.'],
            titulo: ['Título del servicio', 'En la página de servicios y en el panel de Inicio.'],
            descripcion: ['Descripción completa', 'En la página de Ciudades o de Industria.'],
            resumen: ['Frase para Inicio', 'Solo se usa si el servicio se muestra en Inicio.'],
            imagen: ['Imagen'],
            alternativo: ['Descripción de la imagen', 'Para quien no puede verla y para Google. Di qué muestra.'],
            enPagina: ['Mostrar en la página de servicios'],
            enlace: ['Mostrar el enlace «Ver proyectos»'],
            enInicio: ['Mostrar en Inicio'],
            ordenInicio: ['Orden en Inicio', 'Menor número sale primero.'],
            orden: ORDEN,
        },
    },
    vacante: {
        principal: 'titulo',
        columnas: ['titulo', 'cierre', 'orden'],
        campos: {
            titulo: ['Nombre de la convocatoria'],
            apertura: ['Apertura', 'Texto tal como se verá. Ejemplo: 18:00 del 12 de mayo de 2026. Vacío: no se muestra.'],
            cierre: ['Cierre', 'Texto tal como se verá. Ejemplo: 8:00 del 14 de mayo de 2026. No cierra la convocatoria sola.'],
            cuerpo: ['Texto de la convocatoria'],
            imagen: ['Imagen de la tarjeta'],
            orden: ORDEN,
        },
    },
};

const COMPONENTES: Record<string, Pantalla> = {
    'contenido.texto': {
        principal: 'titulo',
        campos: { titulo: ['Subtítulo', 'Opcional.'], texto: ['Texto'] },
    },
    'contenido.imagen': {
        principal: 'alternativo',
        campos: {
            imagen: ['Imagen'],
            alternativo: ['Descripción de la imagen', 'Para quien no puede verla y para Google.'],
            pie: ['Pie de foto', 'Opcional: el texto que se ve debajo.'],
        },
    },
    'contenido.destacado': {
        principal: 'texto',
        campos: {
            texto: ['Texto destacado'],
            estilo: ['Estilo', 'introduccion: entrada grande al comienzo. conclusion: recuadro de cierre.'],
        },
    },
    'proyecto.servicio-clave': {
        principal: 'servicio',
        campos: { servicio: ['Código del servicio', 'El «Código interno» del servicio. Ejemplo: mapas-ruido.'] },
    },
    'proyecto.variante': {
        principal: 'servicio',
        campos: {
            ...PROYECTO,
            servicio: ['Código del servicio', 'Cuándo se aplican estos cambios. Ejemplo: mapas-ruido.'],
            ampliable: ['Permitir ampliar la imagen'],
        },
    },
    'proyecto.inicio': {
        principal: 'titulo',
        campos: {
            mostrar: ['Ponerlo entre los primeros', 'El carrusel muestra todos los proyectos; los marcados van delante.'],
            orden: ['Orden entre los primeros', 'Menor número sale primero.'],
            titulo: ['Título en la tarjeta', 'Vacío: el título del proyecto.'],
            resumen: ['Texto en la tarjeta', 'Vacío: el resumen del proyecto.'],
            imagen: ['Imagen de la tarjeta', 'Vacío: la portada del proyecto.'],
        },
    },
};

export async function ajustarPantallas(strapi: Core.Strapi) {
    const gestor = strapi.plugin('content-manager');
    const componentes = gestor.service('components');
    const tipos = gestor.service('content-types');

    // Los servicios de Strapi no exponen tipos para estas funciones
    type Servicio = {
        findConfiguration: (m: unknown) => Promise<Configuracion>;
        updateConfiguration: (m: unknown, n: Configuracion) => Promise<unknown>;
    };
    const ajustar = async (servicio: unknown, modelo: unknown, cambiar: (c: Configuracion) => void) => {
        if (!modelo) return;
        const { findConfiguration, updateConfiguration } = servicio as Servicio;
        const { settings, metadatas, layouts } = await findConfiguration.call(servicio, modelo);
        const nueva: Configuracion = JSON.parse(JSON.stringify({ settings, metadatas, layouts }));
        cambiar(nueva);
        await updateConfiguration.call(servicio, modelo, nueva);
    };

    const soloLectura = (c: Configuracion, nombre: string) => {
        c.metadatas[nombre] ??= {};
        c.metadatas[nombre].edit = { ...c.metadatas[nombre].edit, editable: false };
    };
    const oculto = (c: Configuracion, nombre: string) => {
        c.metadatas[nombre] ??= {};
        c.metadatas[nombre].edit = { ...c.metadatas[nombre].edit, visible: false };
    };

    const describir = ({ campos, principal, columnas }: Pantalla) => (c: Configuracion) => {
        if (principal) c.settings.mainField = principal;
        for (const [nombre, [etiqueta, ayuda = '']] of Object.entries(campos)) {
            const meta = c.metadatas[nombre];
            if (!meta) continue;
            meta.edit = { ...meta.edit, label: etiqueta, description: ayuda };
            meta.list = { ...meta.list, label: etiqueta };
        }
        if (columnas) c.layouts.list = columnas;
    };
    for (const [nombre, pantalla] of Object.entries(TIPOS))
        await ajustar(tipos, tipos.findContentType(`api::${nombre}.${nombre}`), describir(pantalla));
    for (const [uid, pantalla] of Object.entries(COMPONENTES))
        await ajustar(componentes, componentes.findComponent(uid), describir(pantalla));

    for (const [uid, filas] of [
        ['pagina.texto', ['etiqueta', 'valor']],
        ['pagina.imagen', ['etiqueta', 'archivo', 'alternativo']],
    ] as const) {
        await ajustar(componentes, componentes.findComponent(uid), (c) => {
            c.settings.mainField = 'etiqueta';
            c.metadatas.etiqueta.edit = { ...c.metadatas.etiqueta.edit, label: 'Qué se cambia' };
            soloLectura(c, 'etiqueta');
            oculto(c, 'clave');
            c.layouts.edit = filas.map((f) => [campo(f)]);
        });
    }

    await ajustar(componentes, componentes.findComponent('pagina.grupo'), (c) => {
        c.settings.mainField = 'nombre';
        c.metadatas.nombre.edit = { ...c.metadatas.nombre.edit, label: 'Grupo' };
        soloLectura(c, 'nombre');
        c.layouts.edit = [[campo('nombre')], [campo('textos')], [campo('imagenes')]];
    });

    await ajustar(componentes, componentes.findComponent('pagina.seccion'), (c) => {
        c.settings.mainField = 'nombre';
        c.metadatas.nombre.edit = { ...c.metadatas.nombre.edit, label: 'Sección' };
        soloLectura(c, 'nombre');
        oculto(c, 'clave');
        c.layouts.edit = [[campo('nombre')], [campo('textos')], [campo('imagenes')], [campo('grupos')]];
    });

    await ajustar(tipos, tipos.findContentType('api::pagina.pagina'), (c) => {
        c.settings.mainField = 'nombre';
        c.metadatas.nombre.edit = { ...c.metadatas.nombre.edit, label: 'Página' };
        soloLectura(c, 'nombre');
        oculto(c, 'clave');
        c.layouts.edit = [[campo('nombre')], [campo('secciones')]];
        c.metadatas.nombre.list = { ...c.metadatas.nombre.list, label: 'Página' };
        c.layouts.list = ['nombre'];
    });
}
