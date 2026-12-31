// Necesita un S3 de prueba (el de docker compose): S3_ENDPOINT, S3_BACKUPS_BUCKET, AWS_ACCESS_KEY_ID y AWS_SECRET_ACCESS_KEY.
// pg_dump y el build se simulan: aquí se prueba el orden y la seguridad del flujo, no a Postgres ni a esbuild.
import assert from 'node:assert/strict';
import { chmodSync, writeFileSync } from 'node:fs';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { construirConNode, crearServicio } from '../servicio.mjs';

const { S3_ENDPOINT, S3_BACKUPS_BUCKET } = process.env;
assert.ok(S3_ENDPOINT && S3_BACKUPS_BUCKET, 'Faltan S3_ENDPOINT y S3_BACKUPS_BUCKET');

const guion = (nombre, cuerpo) => {
    const ruta = join(tmpdir(), `${nombre}-${process.pid}.sh`);
    writeFileSync(ruta, `#!/bin/sh\n${cuerpo}\n`);
    chmodSync(ruta, 0o755);
    return ruta;
};
// Escribe 5 KB en el archivo que recibe como --file
const dumpBueno = guion(
    'bueno',
    'f=""; while [ $# -gt 0 ]; do [ "$1" = --file ] && f=$2; shift; done; head -c 5000 /dev/zero > "$f"'
);
const dumpMalo = guion('malo', 'echo "no se pudo conectar" >&2; exit 1');
const dumpVacio = guion(
    'vacio',
    'for a in "$@"; do :; done; f=""; while [ $# -gt 0 ]; do [ "$1" = --file ] && f=$2; shift; done; : > "$f"'
);
const dumpLento = guion(
    'lento',
    'sleep 1; f=""; while [ $# -gt 0 ]; do [ "$1" = --file ] && f=$2; shift; done; head -c 5000 /dev/zero > "$f"'
);

let construcciones;
// Build simulado: guarda lo que recibió y deja una carpeta con version.json, como hace scripts/build.mjs
const construirFalso =
    (fallar = false) =>
    async ({ archivo, destino }) => {
        construcciones.push({ archivo, destino, contenido: archivo ? readFileSync(archivo, 'utf8') : null });
        mkdirSync(destino, { recursive: true });
        writeFileSync(join(destino, 'index.html'), 'a medias');
        if (fallar) throw new Error('el build se rompió');
        writeFileSync(join(destino, 'version.json'), JSON.stringify({ codigo: 'c1' }));
    };

const nuevo = (
    pgDump,
    clave = `prueba/${Date.now()}-${Math.random()}.dump`,
    extra = {},
    construir = construirFalso()
) => {
    construcciones = [];
    const cfg = {
        secreto: 'secreto-de-prueba',
        puerto: 0,
        bucket: S3_BACKUPS_BUCKET,
        clave,
        region: 'us-east-1',
        endpoint: S3_ENDPOINT,
        versionUrl: '',
        pgDump,
        sitioDir: mkdtempSync(join(tmpdir(), 'sitio-')),
        previaDir: '',
        guardadas: 3,
        codigo: 'c1',
        ...extra,
    };
    const s = crearServicio(cfg, { construir });
    return { ...s, cfg };
};
const escuchar = (s) =>
    new Promise((ok) => s.servidor.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.servidor.address().port}`)));
// Lee la respuesta entera: si queda sin leer, la conexión sigue abierta y el servidor no cierra limpio
const llamar = async (base, ruta, { metodo = 'GET', secreto = 'secreto-de-prueba', cuerpo } = {}) => {
    const r = await fetch(base + ruta, {
        method: metodo,
        headers: { ...(secreto ? { authorization: `Bearer ${secreto}` } : {}), 'content-type': 'application/json' },
        body: cuerpo && JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    return { status: r.status, json: async () => JSON.parse(texto) };
};
const cmsFalso = async (responder) => {
    const cms = createServer((req, res) => {
        res.writeHead(200);
        res.end(JSON.stringify(responder(req)));
    });
    await new Promise((ok) => cms.listen(0, '127.0.0.1', ok));
    return cms;
};
const completo = (clave = 'index') => ({ es: { paginas: [{ clave }] }, en: { paginas: [{ clave }] } });
const versiones = (carpeta) => readdirSync(carpeta).filter((n) => n.startsWith('v-'));
const apuntaA = (carpeta) => readlinkSync(join(carpeta, 'actual'));

test('primero el respaldo en S3 y después se construye y se publica el sitio', async () => {
    const cms = await cmsFalso(() => completo());
    const s = nuevo(dumpBueno, undefined, { cmsUrl: `http://127.0.0.1:${cms.address().port}`, cmsToken: 't' });
    const base = await escuchar(s);
    const r = await llamar(base, '/publicar', { metodo: 'POST', cuerpo: { usuario: 'Ana Pérez' } });
    assert.equal(r.status, 202);
    await s.esperar();
    assert.equal(s.estado.ultimo.ok, true, s.estado.ultimo.mensaje);
    assert.equal(construcciones.length, 1);
    assert.equal(apuntaA(s.cfg.sitioDir), basename(construcciones[0].destino));
    const cliente = new S3Client({ region: 'us-east-1', endpoint: S3_ENDPOINT, forcePathStyle: true });
    const objeto = await cliente.send(new GetObjectCommand({ Bucket: s.cfg.bucket, Key: s.cfg.clave }));
    // Se lee entero antes de cerrar el cliente: cortar la descarga a medias lanza un error suelto («aborted»)
    assert.equal((await objeto.Body.transformToByteArray()).length, 5000);
    cliente.destroy();
    assert.equal(decodeURIComponent(objeto.Metadata.usuario), 'Ana Pérez');
    assert.ok(objeto.Metadata.commit);
    cms.closeAllConnections();
    cms.close();
    s.servidor.close();
});

test('si el respaldo falla, no se construye nada y el motivo queda a la vista', async () => {
    const s = nuevo(dumpMalo);
    const base = await escuchar(s);
    await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    assert.equal(construcciones.length, 0);
    assert.equal(s.estado.ultimo.ok, false);
    assert.match(s.estado.ultimo.mensaje, /el sitio no se publicó.*no se pudo conectar/);
    const estado = await (await llamar(base, '/estado')).json();
    assert.equal(estado.ultimo.paso, 'respaldo');
    assert.ok('sitio' in estado, 'el CMS necesita la versión en línea para saber qué falta por salir');
    s.servidor.close();
});

test('si S3 no contesta, la publicación falla con un aviso en vez de quedarse esperando', async () => {
    const mudo = createServer(() => {});
    await new Promise((ok) => mudo.listen(0, '127.0.0.1', ok));
    const s = nuevo(dumpBueno, undefined, { endpoint: `http://127.0.0.1:${mudo.address().port}`, esperaS3: 300 });
    const base = await escuchar(s);
    await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    assert.equal(construcciones.length, 0);
    assert.equal(s.estado.ultimo.paso, 'respaldo');
    assert.equal(s.estado.fase, 'libre');
    mudo.closeAllConnections();
    mudo.close();
    s.servidor.close();
});

test('un respaldo vacío tampoco publica', async () => {
    const s = nuevo(dumpVacio);
    const base = await escuchar(s);
    await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    assert.equal(construcciones.length, 0);
    assert.match(s.estado.ultimo.mensaje, /vacío/);
    s.servidor.close();
});

test('si el build falla, el respaldo queda y el sitio anterior sigue en línea sin restos', async () => {
    const cms = await cmsFalso(() => completo());
    const cfgCms = { cmsUrl: `http://127.0.0.1:${cms.address().port}`, cmsToken: 't' };
    const s = nuevo(dumpBueno, undefined, cfgCms);
    const base = await escuchar(s);
    await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    const bueno = apuntaA(s.cfg.sitioDir);

    // Mismo servicio, ahora con un build que se rompe
    const roto = nuevo(dumpBueno, undefined, { ...cfgCms, sitioDir: s.cfg.sitioDir }, construirFalso(true));
    const baseRoto = await escuchar(roto);
    await llamar(baseRoto, '/publicar', { metodo: 'POST', cuerpo: {} });
    await roto.esperar();
    assert.equal(roto.estado.ultimo.ok, false);
    assert.equal(roto.estado.ultimo.paso, 'construcción');
    assert.match(
        roto.estado.ultimo.mensaje,
        /respaldo está guardado.*el build se rompió.*anterior del sitio sigue en línea/
    );
    assert.equal(apuntaA(s.cfg.sitioDir), bueno, 'el sitio publicado no cambia');
    assert.deepEqual(versiones(s.cfg.sitioDir), [bueno], 'la carpeta a medias se borra');
    cms.closeAllConnections();
    cms.close();
    s.servidor.close();
    roto.servidor.close();
});

test('pulsar tres veces: la primera corre, las otras se juntan en una y no se hacen más de dos builds', async () => {
    const cms = await cmsFalso(() => completo());
    const s = nuevo(dumpLento, undefined, { cmsUrl: `http://127.0.0.1:${cms.address().port}`, cmsToken: 't' });
    const base = await escuchar(s);
    const a = await (await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} })).json();
    const b = await (await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} })).json();
    const c = await (await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} })).json();
    assert.deepEqual([a.resultado, b.resultado, c.resultado], ['iniciada', 'en-cola', 'en-cola']);
    await s.esperar();
    assert.equal(construcciones.length, 2);
    assert.equal(s.estado.fase, 'libre');
    cms.closeAllConnections();
    cms.close();
    s.servidor.close();
});

test('sin el secreto correcto no se puede publicar ni ver el estado', async () => {
    const s = nuevo(dumpBueno);
    const base = await escuchar(s);
    for (const secreto of [null, 'otro', 'secreto-de-pruebaX', 'Bearer']) {
        assert.equal((await llamar(base, '/publicar', { metodo: 'POST', secreto, cuerpo: {} })).status, 401);
        assert.equal((await llamar(base, '/previa', { metodo: 'POST', secreto, cuerpo: {} })).status, 401);
        assert.equal((await llamar(base, '/estado', { secreto })).status, 401);
    }
    assert.equal((await llamar(base, '/salud', { secreto: null })).status, 200);
    assert.equal(construcciones.length, 0);
    assert.equal((await llamar(base, '/otra', {})).status, 404);
    s.servidor.close();
});

test('el build recibe el contenido de Strapi y, si llega incompleto, no publica ni toca el sitio', async () => {
    let respuesta = completo('index');
    let autorizacion;
    const cms = createServer((req, res) => {
        autorizacion = req.headers.authorization;
        res.writeHead(200);
        res.end(JSON.stringify(respuesta));
    });
    await new Promise((ok) => cms.listen(0, '127.0.0.1', ok));
    const s = nuevo(dumpBueno, undefined, {
        cmsUrl: `http://127.0.0.1:${cms.address().port}`,
        cmsToken: 'token-build',
    });
    const base = await escuchar(s);
    await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    assert.equal(s.estado.ultimo.ok, true, s.estado.ultimo.mensaje);
    assert.equal(autorizacion, 'Bearer token-build');
    assert.equal(JSON.parse(construcciones[0].contenido).es.paginas[0].clave, 'index');
    assert.ok(!existsSync(construcciones[0].archivo), 'el archivo temporal con el contenido se borra');
    const bueno = apuntaA(s.cfg.sitioDir);

    respuesta = { es: { paginas: [] }, en: { paginas: [] } };
    await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    assert.equal(construcciones.length, 1);
    assert.match(s.estado.ultimo.mensaje, /incompleto.*anterior del sitio sigue en línea/);
    assert.equal(apuntaA(s.cfg.sitioDir), bueno);
    cms.closeAllConnections();
    cms.close();
    s.servidor.close();
});

test('la vista previa no hace respaldo ni toca el sitio público', async () => {
    const cms = await cmsFalso((req) => completo(req.url));
    const previa = mkdtempSync(join(tmpdir(), 'previa-'));
    const s = nuevo(dumpMalo, undefined, {
        cmsUrl: `http://127.0.0.1:${cms.address().port}`,
        cmsToken: 't',
        previaDir: previa,
    }); // si intentara un respaldo, fallaría
    const base = await escuchar(s);
    await llamar(base, '/previa', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    assert.equal(s.estado.ultimo.ok, true, s.estado.ultimo.mensaje);
    assert.equal(JSON.parse(construcciones[0].contenido).es.paginas[0].clave, '/api/sitio?estado=borrador');
    assert.equal(apuntaA(previa), basename(construcciones[0].destino));
    assert.equal(versiones(s.cfg.sitioDir).length, 0, 'el sitio público queda igual');
    cms.closeAllConnections();
    cms.close();
    s.servidor.close();
});

test('sin vista previa activada, pedirla da un aviso claro', async () => {
    const s = nuevo(dumpMalo);
    const base = await escuchar(s);
    await llamar(base, '/previa', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    assert.equal(s.estado.ultimo.ok, false);
    assert.match(s.estado.ultimo.mensaje, /no está activada/);
    s.servidor.close();
});

test('se conservan solo las últimas versiones y el enlace nunca apunta a una borrada', async () => {
    const cms = await cmsFalso(() => completo());
    const s = nuevo(dumpBueno, undefined, { cmsUrl: `http://127.0.0.1:${cms.address().port}`, cmsToken: 't' });
    const base = await escuchar(s);
    for (let i = 0; i < 5; i++) {
        await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} });
        await s.esperar();
    }
    const quedan = versiones(s.cfg.sitioDir);
    assert.equal(quedan.length, 3);
    assert.equal(apuntaA(s.cfg.sitioDir), quedan.at(-1));
    assert.ok(existsSync(join(s.cfg.sitioDir, 'actual', 'version.json')));
    cms.closeAllConnections();
    cms.close();
    s.servidor.close();
});

test('al arrancar construye lo que falta o es de otro código, y deja en paz lo que ya está al día', async () => {
    const cms = await cmsFalso(() => completo());
    const s = nuevo(dumpBueno, undefined, { cmsUrl: `http://127.0.0.1:${cms.address().port}`, cmsToken: 't' });
    await s.iniciar();
    assert.equal(construcciones.length, 1, 'no había sitio: se construye');
    await s.iniciar();
    assert.equal(construcciones.length, 1, 'mismo código: no se repite');
    s.cfg.codigo = 'c2';
    await s.iniciar();
    assert.equal(construcciones.length, 2, 'código nuevo: se reconstruye');
    cms.closeAllConnections();
    cms.close();
});

test('primera instalación, sin contenido en Strapi: se publica la copia del repositorio; con sitio previo, no se pisa', async () => {
    const vacio = await cmsFalso(() => ({ es: { paginas: [] }, en: { paginas: [] } }));
    const s = nuevo(dumpBueno, undefined, { cmsUrl: `http://127.0.0.1:${vacio.address().port}`, cmsToken: 't' });
    await s.iniciar();
    assert.equal(construcciones.length, 1);
    assert.equal(construcciones[0].archivo, null);
    const antes = apuntaA(s.cfg.sitioDir);
    s.cfg.codigo = 'c2';
    await s.iniciar();
    assert.equal(construcciones.length, 1, 'ya hay un sitio: sin contenido no se cambia');
    assert.equal(apuntaA(s.cfg.sitioDir), antes);
    vacio.closeAllConnections();
    vacio.close();
});

test('el build real corre sin las claves del servicio (Postgres, AWS, Strapi)', async () => {
    const codigoDir = mkdtempSync(join(tmpdir(), 'codigo-'));
    mkdirSync(join(codigoDir, 'scripts'));
    // Un build de mentira que escribe qué variables vio
    writeFileSync(
        join(codigoDir, 'scripts', 'build.mjs'),
        `import fs from 'node:fs'; fs.mkdirSync(process.env.BUILD_SALIDA, { recursive: true });
         fs.writeFileSync(process.env.BUILD_SALIDA + '/version.json', JSON.stringify({ env: process.env }));`
    );
    const guardado = { ...process.env };
    Object.assign(process.env, {
        PGPASSWORD: 'p',
        AWS_SECRET_ACCESS_KEY: 'a',
        AWS_ACCESS_KEY_ID: 'a',
        CMS_TOKEN: 't',
        RESPALDOS_SECRETO: 'r',
    });
    const destino = join(mkdtempSync(join(tmpdir(), 'real-')), 'v-1');
    await construirConNode({ codigoDir, commit: 'abc', codigo: 'c1' })({ archivo: '/tmp/x.json', destino });
    const { env } = JSON.parse(readFileSync(join(destino, 'version.json'), 'utf8'));
    for (const secreta of [
        'PGPASSWORD',
        'AWS_SECRET_ACCESS_KEY',
        'AWS_ACCESS_KEY_ID',
        'CMS_TOKEN',
        'RESPALDOS_SECRETO',
    ])
        assert.equal(env[secreta], undefined, `${secreta} no debe llegar al build`);
    assert.deepEqual(
        [env.BUILD_SALIDA, env.CMS_ARCHIVO, env.SOURCE_COMMIT, env.CODIGO],
        [destino, '/tmp/x.json', 'abc', 'c1']
    );
    assert.ok(env.BUILD_TRABAJO && !existsSync(env.BUILD_TRABAJO), 'la carpeta de trabajo se borra al terminar');
    Object.keys(process.env).forEach((k) => k in guardado || delete process.env[k]);
    Object.assign(process.env, guardado);
    await assert.rejects(
        construirConNode({ codigoDir: mkdtempSync(join(tmpdir(), 'sin-')), commit: 'x', codigo: '' })({
            archivo: null,
            destino,
        }),
        /terminó con código/
    );
});

test('la analítica se copia una vez al día, desde su propia base y sin tocar el respaldo del contenido', async () => {
    const argumentos = join(tmpdir(), `argumentos-${process.pid}.txt`);
    const dump = guion(
        'analitica',
        `echo "$@" >> ${argumentos}; while [ $# -gt 0 ]; do [ "$1" = --file ] && f=$2; shift; done; head -c 5000 /dev/zero > "$f"`
    );
    const analiticaClave = `prueba/analitica-${Date.now()}-${Math.random()}.dump`;
    const s = nuevo(dump, undefined, { analiticaBd: 'umami', analiticaClave });
    assert.equal(await s.respaldarAnalitica(), true);
    assert.equal(await s.respaldarAnalitica(), false, 'la segunda del mismo día no se repite');
    const corridas = readFileSync(argumentos, 'utf8').trim().split('\n');
    assert.equal(corridas.length, 1);
    assert.match(corridas[0], /--dbname umami$/);
    assert.equal(s.estado.ultimo, null, 'no aparece como una publicación');
    const cliente = new S3Client({ region: 'us-east-1', endpoint: S3_ENDPOINT, forcePathStyle: true });
    await assert.rejects(cliente.send(new GetObjectCommand({ Bucket: s.cfg.bucket, Key: s.cfg.clave })));
    cliente.destroy();
});

test('si la copia de la analítica falla, el servicio sigue y lo intenta de nuevo', async () => {
    const analiticaClave = `prueba/analitica-${Date.now()}-${Math.random()}.dump`;
    const s = nuevo(dumpMalo, undefined, { analiticaBd: 'umami', analiticaClave });
    assert.equal(await s.respaldarAnalitica(), false);
    s.cfg.pgDump = dumpBueno;
    assert.equal(await s.respaldarAnalitica(), true);
});

test('renovar la caché: se enciende y se apaga con un archivo que nginx consulta, sin construir nada', async () => {
    const s = nuevo(dumpBueno);
    const base = await escuchar(s);
    const archivo = join(s.cfg.sitioDir, 'renovar-cache');
    const cache = async () => (await (await llamar(base, '/estado')).json()).cache;
    const cambiar = (cuerpo, opciones) => llamar(base, '/cache', { metodo: 'POST', cuerpo, ...opciones });

    assert.equal((await cache()).activa, false);
    assert.equal((await cambiar({ activa: true }, { secreto: null })).status, 401);
    assert.equal((await cambiar({ activa: 'no' })).status, 400);
    assert.equal(existsSync(archivo), false);

    assert.equal((await cambiar({ activa: true, usuario: 'Ana Pérez' })).status, 200);
    assert.ok(existsSync(archivo));
    const encendida = await cache();
    assert.equal(encendida.activa, true);
    assert.equal(encendida.usuario, 'Ana Pérez');
    assert.ok(encendida.desde);

    assert.equal((await cambiar({ activa: false })).status, 200);
    assert.equal(existsSync(archivo), false);
    assert.equal((await cambiar({ activa: false })).status, 200); // apagar dos veces no falla
    assert.equal(construcciones.length, 0);
    s.servidor.close();
});
