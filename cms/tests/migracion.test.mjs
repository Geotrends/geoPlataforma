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
const POBLAR = 'populate[secciones][populate][textos]=true&populate[secciones][populate][imagenes][populate]=archivo';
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
const textoDe = (p, seccion, clave) =>
    p.secciones.find((s) => s.clave === seccion)?.textos.find((t) => t.clave === clave)?.valor;
const claves = (p) => p.secciones.flatMap((s) => s.textos.map((t) => t.clave));
const reemplazar = (p, seccion, clave, valor) =>
    p.secciones.map((s) => ({
        clave: s.clave,
        nombre: s.nombre,
        textos: s.textos.map((t) => ({
            clave: t.clave,
            etiqueta: t.etiqueta,
            valor: s.clave === seccion && t.clave === clave ? valor : t.valor,
        })),
        imagenes: s.imagenes.map((i) => ({
            clave: i.clave,
            etiqueta: i.etiqueta,
            alternativo: i.alternativo,
            archivo: i.archivo?.id,
        })),
    }));
const lista = async (plural, idioma) =>
    (await pedir('GET', `/api/${plural}?locale=${idioma}&status=draft&pagination[pageSize]=100`)).data;

/** El sitio tal como estaba antes de agregar WhatsApp: sin la tarjeta de contacto ni el texto del botón. */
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
    assert.match(salida, /páginas es: 13/);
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
    const seccion = nosotros.secciones.find((s) => s.imagenes.length);
    const secciones = nosotros.secciones.map((s) => ({
        clave: s.clave,
        nombre: s.nombre,
        textos: s.textos.map((t) => ({ clave: t.clave, etiqueta: t.etiqueta, valor: t.valor })),
        imagenes: s.imagenes.map((i) => ({
            clave: i.clave,
            etiqueta: i.etiqueta,
            alternativo: s === seccion && i === s.imagenes[0] ? 'Alternativo editado' : i.alternativo,
            archivo: i.archivo?.id,
        })),
    }));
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
            s.textos.some((t) => t.clave.endsWith('whatsappFlotante'))
        ),
        true
    );
    // ...y lo editado sigue igual
    assert.equal(textoDe(es, 'contacto-hero', 'contacto-hero/titulo'), 'Título editado en el CMS');
    const nosotros = await pagina('nosotros', 'es');
    assert.equal(
        nosotros.secciones.flatMap((s) => s.imagenes).some((i) => i.alternativo === 'Alternativo editado'),
        true
    );
    assert.equal((await lista('servicios', 'es')).filter((s) => s.titulo === 'Servicio editado').length, 1);

    // Lo que ya existía no se pisa: el enlace de WhatsApp del pie sigue siendo el que tenía el CMS
    const pie = await pagina('global', 'es');
    assert.match(textoDe(pie, 'global-pie', 'global-pie/destino-3'), /wa\.link|wa\.me/);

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
