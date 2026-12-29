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
        c.layouts.list = ['nombre', 'clave'];
    });
}
