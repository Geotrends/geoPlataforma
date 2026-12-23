// Prueba la carga de contenido contra un Strapi real: --solo-nuevo agrega lo que falta y no toca lo que se editó.
// Uso y entorno desechable: cms/tests/migracion.sh
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const { CMS_URL } = process.env;
assert.ok(CMS_URL, 'Faltan CMS_URL');
const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PUBLIC = path.join(RAIZ_REPO, 'public');
const CLAVE = 'Aa1-Clave-Solo-Para-Pruebas';
const POBLAR =
    'populate[secciones][populate][textos]=true&populate[secciones][populate][imagenes][populate]=archivo' +
    '&populate[secciones][populate][grupos][populate][textos]=true' +
    '&populate[secciones][populate][grupos][populate][imagenes][populate]=archivo';
let token;
let sitioAntiguo;

const pedir = async (metodo, ruta, { auth = token, cuerpo } = {}) => {
    const enviar = () =>
        fetch(CMS_URL + ruta, {
            method: metodo,
            headers: {
                ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
                ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
            },
            body: cuerpo && JSON.stringify(cuerpo),
        });
    // Strapi cierra las conexiones que llevan unos segundos quietas (mientras corre la carga): se reintenta una vez
    const r = await enviar().catch(() => enviar());
    const texto = await r.text();
    assert.ok(r.ok, `${metodo} ${ruta} → ${r.status} ${texto.slice(0, 300)}`);
    return texto ? JSON.parse(texto) : {};
};

/** Corre la carga como lo haría quien instala: con el token y, si se indica, otro sitio como origen. */
const migrar = async (args = [], raiz) =>
    (
        await promisify(execFile)('node', ['scripts/cms/migrar.mjs', ...args], {
            cwd: RAIZ_REPO,
            encoding: 'utf8',
            env: { ...process.env, CMS_TOKEN: token, ...(raiz ? { MIGRAR_RAIZ: raiz } : {}) },
        })
    ).stdout;

const pagina = async (clave, idioma, estado = 'published') =>
    (await pedir('GET', `/api/paginas?locale=${idioma}&status=${estado}&filters[clave][$eq]=${clave}&${POBLAR}`))
        .data[0];
/** Las partes de una sección: lo suelto y cada grupo (tarjeta 1, tarjeta 2…). */
const partes = (s) => [s, ...(s.grupos ?? [])];
const textosDe = (s) => partes(s).flatMap((x) => x.textos);
const imagenesDe = (s) => partes(s).flatMap((x) => x.imagenes);
const textoDe = (p, seccion, clave) =>
    textosDe(p.secciones.find((s) => s.clave === seccion) ?? { textos: [] }).find((t) => t.clave === clave)?.valor;
const claves = (p) => p.secciones.flatMap((s) => textosDe(s).map((t) => t.clave));
const texto = (t, valor = t.valor) => ({ clave: t.clave, etiqueta: t.etiqueta, valor });
const imagen = (i, alternativo = i.alternativo) => ({
    clave: i.clave,
    etiqueta: i.etiqueta,
    alternativo,
    archivo: i.archivo?.id,
});
/** Las secciones como se vuelven a enviar a Strapi, con los grupos, cambiando lo que indique `cambiar`. */
const enviar = (p, cambiar = {}) =>
    p.secciones.map((s) => ({
        clave: s.clave,
        nombre: s.nombre,
        textos: s.textos.map((t) => texto(t, cambiar.texto?.(s, t))),
        imagenes: s.imagenes.map((i) => imagen(i, cambiar.imagen?.(s, i))),
        grupos: (s.grupos ?? []).map((g) => ({
            nombre: g.nombre,
            textos: g.textos.map((t) => texto(t, cambiar.texto?.(s, t))),
            imagenes: g.imagenes.map((i) => imagen(i, cambiar.imagen?.(s, i))),
        })),
    }));
const reemplazar = (p, seccion, clave, valor) =>
    enviar(p, { texto: (s, t) => (s.clave === seccion && t.clave === clave ? valor : t.valor) });
const lista = async (plural, idioma) =>
    (await pedir('GET', `/api/${plural}?locale=${idioma}&status=draft&pagination[pageSize]=100`)).data;

/**
 * Un sitio anterior: sin la tarjeta de WhatsApp ni su botón, y con un solo logo (otra imagen) en la portada y los
 * del menú y el pie sin campo en el CMS. */
const crearSitioAntiguo = () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'sitio-'));
    for (const nombre of readdirSync(PUBLIC)) {
        const origen = path.join(PUBLIC, nombre);
        if (nombre === 'html' || nombre === 'js') cpSync(origen, path.join(dir, nombre), { recursive: true });
        else symlinkSync(origen, path.join(dir, nombre));
    }
    for (const f of ['html/contacto.html', 'html/en/contacto.html']) {
        const a = path.join(dir, f);
        const antes = readFileSync(a, 'utf8');
        const despues = antes.replace(/ *<div class="contacto-whatsapp">[\s\S]*?\n {20}<\/div>\n/, '');
        assert.notEqual(
            despues,
            antes,
            `${f} no tiene la tarjeta de WhatsApp: la prueba ya no representa un sitio antiguo`
        );
        writeFileSync(a, despues);
    }
    for (const f of ['html/index.html', 'html/en/index.html']) {
        const a = path.join(dir, f);
        const antes = readFileSync(a, 'utf8');
        const despues = antes
            .replace(/ *<img [^>]*hero-logo-img solo-claro[^>]*>\n/, '')
            .replace(/(@src=hero\/imagen" src="[^"]*)isotipo-blanco/, '$1isotipo-lime');
        assert.ok(!despues.includes('hero/imagen-claro') && despues.includes('isotipo-lime.webp" alt="Geotrends -'));
        writeFileSync(a, despues);
    }
    for (const f of readdirSync(path.join(dir, 'html'), { recursive: true }).filter((x) => x.endsWith('.html'))) {
        const a = path.join(dir, 'html', f);
        writeFileSync(
            a,
            readFileSync(a, 'utf8')
                .replace(/ data-cms="@srcset=global-menu\/[^"]*"/g, '')
                .replace(/; @src=global-(menu|pie)\/logo[\w-]*/g, '')
        );
    }
    for (const idioma of ['es', 'en']) {
        const a = path.join(dir, 'js/textos', `${idioma}.js`);
        writeFileSync(a, readFileSync(a, 'utf8').replace(/ *"whatsappFlotante": "[^"]*",\n/, ''));
    }
    return dir;
};

before(async () => {
    const cuerpo = { firstname: 'Prueba', lastname: 'Admin', email: 'admin@example.com', password: CLAVE };
    let sesion;
    try {
        sesion = (await pedir('POST', '/admin/register-admin', { auth: null, cuerpo })).data.token;
    } catch {
        sesion = (await pedir('POST', '/admin/login', { auth: null, cuerpo: { email: cuerpo.email, password: CLAVE } }))
            .data.token;
    }
    const nombre = `migracion-${Date.now()}`;
    token = (
        await pedir('POST', '/admin/api-tokens', {
            auth: sesion,
            cuerpo: { name: nombre, description: 'prueba', type: 'full-access', lifespan: null },
        })
    ).data.accessKey;
    sitioAntiguo = crearSitioAntiguo();
});

after(() => sitioAntiguo && rmSync(sitioAntiguo, { recursive: true, force: true }));

test('carga completa del sitio antiguo y ediciones hechas en el CMS', async () => {
    const salida = await migrar([], sitioAntiguo);
    assert.match(salida, /páginas es: 12/);
    const base = await pagina('contacto', 'es');
    assert.ok(
        !claves(base).some((c) => c.startsWith('contacto-whatsapp/')),
        'el sitio antiguo no debe traer la tarjeta'
    );

    // Cambio publicado en la página de contacto (español)
    await pedir('PUT', `/api/paginas/${base.documentId}?locale=es`, {
        cuerpo: {
            data: { secciones: reemplazar(base, 'contacto-hero', 'contacto-hero/titulo', 'Título editado en el CMS') },
        },
    });
    // Cambio SIN publicar en la de inglés: solo borrador
    const en = await pagina('contacto', 'en', 'draft');
    await pedir('PUT', `/api/paginas/${en.documentId}?locale=en&status=draft`, {
        cuerpo: {
            data: { secciones: reemplazar(en, 'contacto-hero', 'contacto-hero/titulo', 'Draft title not published') },
        },
    });
    // Texto alternativo de una imagen
    const nosotros = await pagina('nosotros', 'es');
    const primera = imagenesDe(nosotros.secciones.find((s) => imagenesDe(s).length))[0].clave;
    const secciones = enviar(nosotros, {
        imagen: (_, i) => (i.clave === primera ? 'Alternativo editado' : i.alternativo),
    });
    await pedir('PUT', `/api/paginas/${nosotros.documentId}?locale=es`, { cuerpo: { data: { secciones } } });
    // Un servicio con otro título y un integrante movido de lugar
    const [servicio] = await lista('servicios', 'es');
    await pedir('PUT', `/api/servicios/${servicio.documentId}?locale=es`, {
        cuerpo: { data: { titulo: 'Servicio editado' } },
    });
    const [integrante] = await lista('integrantes', 'es');
    await pedir('PUT', `/api/integrantes/${integrante.documentId}?locale=es`, { cuerpo: { data: { orden: 99 } } });
});

test('--solo-nuevo agrega lo que falta y no toca lo editado', async () => {
    const antes = {
        servicios: (await lista('servicios', 'es')).length,
        integrantes: (await lista('integrantes', 'es')).length,
    };
    const salida = await migrar(['--solo-nuevo']);

    assert.match(salida, /agregado: 0 documentos nuevos y [1-9]\d* textos/);
    assert.match(salida, /sin publicar.*contacto \(en\)/);

    // Lo nuevo apareció, en español y publicado
    const es = await pagina('contacto', 'es');
    assert.ok(claves(es).includes('contacto-whatsapp/titulo') && claves(es).includes('contacto-whatsapp/destino'));
    assert.equal(
        (await pagina('mensajes', 'es')).secciones.some((s) =>
            textosDe(s).some((t) => t.clave.endsWith('whatsappFlotante'))
        ),
        true
    );
    // ...y lo editado sigue igual
    assert.equal(textoDe(es, 'contacto-hero', 'contacto-hero/titulo'), 'Título editado en el CMS');
    const nosotros = await pagina('nosotros', 'es');
    assert.equal(
        nosotros.secciones.flatMap(imagenesDe).some((i) => i.alternativo === 'Alternativo editado'),
        true
    );
    assert.equal((await lista('servicios', 'es')).filter((s) => s.titulo === 'Servicio editado').length, 1);

    // Lo que ya existía no se pisa: el enlace de WhatsApp del pie sigue siendo el que tenía el CMS
    const pie = await pagina('global', 'es');
    assert.match(textoDe(pie, 'global-pie', 'global-pie/destino-3'), /wa\.link|wa\.me/);

    // El logo del modo claro empieza con la imagen que tenía el logo de la portada en el CMS, no con la del repositorio
    const portada = (await pagina('index', 'es')).secciones.find((s) => s.clave === 'hero');
    const logo = (clave) => imagenesDe(portada).find((i) => i.clave === clave);
    assert.equal(logo('hero/imagen-claro').etiqueta, 'Logo en modo claro');
    assert.match(logo('hero/imagen').archivo.name, /isotipo-lime/);
    assert.equal(logo('hero/imagen-claro').archivo.id, logo('hero/imagen').archivo.id);

    // Los demás logos aparecen con los del sitio: seis en «Menú y pie»
    const globales = pie.secciones.flatMap(imagenesDe).map((i) => [i.clave, i.etiqueta, i.archivo.name]);
    assert.equal(globales.length, 6, JSON.stringify(globales));
    assert.ok(globales.some(([c, , n]) => c === 'global-menu/logo-claro' && /logo-positivo/.test(n)));

    // Sin duplicados, aunque alguien haya cambiado el orden de un integrante
    assert.equal((await lista('servicios', 'es')).length, antes.servicios);
    assert.equal((await lista('integrantes', 'es')).length, antes.integrantes);

    // La página con cambios sin publicar: lo nuevo está en el borrador, y lo publicado no cambió
    const enBorrador = await pagina('contacto', 'en', 'draft');
    assert.ok(claves(enBorrador).includes('contacto-whatsapp/titulo'));
    assert.equal(textoDe(enBorrador, 'contacto-hero', 'contacto-hero/titulo'), 'Draft title not published');
    const enPublicada = await pagina('contacto', 'en');
    assert.ok(!claves(enPublicada).includes('contacto-whatsapp/titulo'));
    assert.notEqual(textoDe(enPublicada, 'contacto-hero', 'contacto-hero/titulo'), 'Draft title not published');
});

test('repetirlo no cambia nada', async () => {
    const salida = await migrar(['--solo-nuevo']);
    assert.match(salida, /agregado: 0 documentos nuevos y 0 textos/);
});

test('la carga completa, en cambio, sí pisa lo editado (por eso no se usa en un CMS en marcha)', async () => {
    await migrar();
    const es = await pagina('contacto', 'es');
    assert.notEqual(textoDe(es, 'contacto-hero', 'contacto-hero/titulo'), 'Título editado en el CMS');
});

test('--agrupar ordena en tarjetas lo que estaba suelto y conserva lo editado', async () => {
    // La carga ya trae las tarjetas en su grupo. Se deja la página como antes: todo suelto, con ediciones
    const inicio = await pagina('index', 'es');
    const servicios = inicio.secciones.find((s) => s.clave === 'servicios');
    assert.deepEqual(servicios.grupos.map((g) => g.nombre).sort(), [
        'Compartido por todas las tarjetas',
        'Tarjeta 1',
        'Tarjeta 2',
    ]);
    const tituloTarjeta2 = servicios.grupos.find((g) => g.nombre === 'Tarjeta 2').textos[0];
    const imagenTarjeta1 = servicios.grupos.find((g) => g.nombre === 'Tarjeta 1').imagenes[0];
    const suelta = enviar(inicio, {
        texto: (_, t) => (t.clave === tituloTarjeta2.clave ? 'Industria editada' : t.valor),
        imagen: (_, i) => (i.clave === imagenTarjeta1.clave ? 'Alternativo de la tarjeta' : i.alternativo),
    }).map((s) => ({
        ...s,
        textos: [...s.textos, ...s.grupos.flatMap((g) => g.textos)].map((t) => ({ ...t, etiqueta: 'Etiqueta vieja' })),
        imagenes: [...s.imagenes, ...s.grupos.flatMap((g) => g.imagenes)],
        grupos: [],
    }));
    await pedir('PUT', `/api/paginas/${inicio.documentId}?locale=es`, { cuerpo: { data: { secciones: suelta } } });
    assert.equal((await pagina('index', 'es')).secciones.find((s) => s.clave === 'servicios').grupos.length, 0);

    // Sin --agrupar, la carga de lo nuevo no reordena nada
    assert.match(await migrar(['--solo-nuevo']), /agregado: 0 documentos nuevos y 0 textos/);
    assert.equal((await pagina('index', 'es')).secciones.find((s) => s.clave === 'servicios').grupos.length, 0);

    const salida = await migrar(['--agrupar']);
    assert.match(salida, /reorganizado: [1-9]\d* textos/);
    const despues = (await pagina('index', 'es')).secciones.find((s) => s.clave === 'servicios');
    assert.deepEqual(despues.grupos.map((g) => g.nombre).sort(), [
        'Compartido por todas las tarjetas',
        'Tarjeta 1',
        'Tarjeta 2',
    ]);
    const t2 = despues.grupos.find((g) => g.nombre === 'Tarjeta 2');
    assert.ok(t2.textos.length >= 2 && t2.imagenes.length === 1, 'la tarjeta 2 tiene su título, texto e imagen');
    // Lo editado sigue y las etiquetas se renovaron
    assert.equal(t2.textos.find((t) => t.clave === tituloTarjeta2.clave).valor, 'Industria editada');
    assert.ok(
        despues.grupos
            .flatMap((g) => g.imagenes)
            .some((i) => i.clave === imagenTarjeta1.clave && i.alternativo === 'Alternativo de la tarjeta')
    );
    assert.ok(!textosDe(despues).some((t) => t.etiqueta === 'Etiqueta vieja'));
    assert.equal(despues.textos.length + despues.imagenes.length, 4, 'lo general de la sección queda suelto');
    // Las secciones sin tarjetas no tienen grupos
    assert.equal((await pagina('index', 'es')).secciones.find((s) => s.clave === 'seo')?.grupos.length ?? 0, 0);

    // Repetirlo no cambia nada
    assert.match(await migrar(['--agrupar']), /reorganizado: 0 textos/);
});
