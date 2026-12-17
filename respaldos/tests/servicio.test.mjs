// Necesita un S3 de prueba (el de docker compose): S3_ENDPOINT, S3_BACKUPS_BUCKET, AWS_ACCESS_KEY_ID y AWS_SECRET_ACCESS_KEY.
// pg_dump y Dokploy se simulan: aquí se prueba el orden y la seguridad del flujo, no a Postgres.
import assert from 'node:assert/strict';
import { chmodSync, writeFileSync } from 'node:fs';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { crearServicio } from '../servicio.mjs';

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

let dokploy, llamadas, puertoDokploy, estadoDokploy;
before(async () => {
    dokploy = createServer((req, res) => {
        llamadas.push({ url: req.url, clave: req.headers['x-api-key'] });
        res.writeHead(estadoDokploy);
        res.end('{}');
    });
    await new Promise((ok) => dokploy.listen(0, '127.0.0.1', ok));
    puertoDokploy = dokploy.address().port;
});
after(() => {
    dokploy.closeAllConnections();
    dokploy.close();
});

const nuevo = (pgDump, clave = `prueba/${Date.now()}-${Math.random()}.dump`, extra = {}) => {
    llamadas = [];
    estadoDokploy = 200;
    const cfg = {
        secreto: 'secreto-de-prueba',
        puerto: 0,
        bucket: S3_BACKUPS_BUCKET,
        clave,
        region: 'us-east-1',
        endpoint: S3_ENDPOINT,
        dokployUrl: `http://127.0.0.1:${puertoDokploy}`,
        dokployToken: 'token-dokploy',
        dokployApp: 'app1',
        dokployRuta: 'application.deploy',
        versionUrl: '',
        pgDump,
        ...extra,
    };
    const s = crearServicio(cfg);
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

test('primero el respaldo en S3 y después el despliegue', async () => {
    const s = nuevo(dumpBueno);
    const base = await escuchar(s);
    const r = await llamar(base, '/publicar', { metodo: 'POST', cuerpo: { usuario: 'Ana Pérez' } });
    assert.equal(r.status, 202);
    await s.esperar();
    assert.equal(s.estado.ultimo.ok, true, s.estado.ultimo.mensaje);
    assert.equal(llamadas.length, 1);
    assert.equal(llamadas[0].url, '/api/application.deploy');
    assert.equal(llamadas[0].clave, 'token-dokploy');
    const cliente = new S3Client({ region: 'us-east-1', endpoint: S3_ENDPOINT, forcePathStyle: true });
    const objeto = await cliente.send(new GetObjectCommand({ Bucket: s.cfg.bucket, Key: s.cfg.clave }));
    // Se lee entero antes de cerrar el cliente: cortar la descarga a medias lanza un error suelto («aborted»)
    assert.equal((await objeto.Body.transformToByteArray()).length, 5000);
    cliente.destroy();
    assert.equal(decodeURIComponent(objeto.Metadata.usuario), 'Ana Pérez');
    assert.ok(objeto.Metadata.commit);
    s.servidor.close();
});

test('si el respaldo falla, no se despliega y el motivo queda a la vista', async () => {
    const s = nuevo(dumpMalo);
    const base = await escuchar(s);
    await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    assert.equal(llamadas.length, 0);
    assert.equal(s.estado.ultimo.ok, false);
    assert.match(s.estado.ultimo.mensaje, /el sitio no se publicó.*no se pudo conectar/);
    const estado = await (await llamar(base, '/estado')).json();
    assert.equal(estado.ultimo.paso, 'respaldo');
    s.servidor.close();
});

test('si S3 no contesta, la publicación falla con un aviso en vez de quedarse esperando', async () => {
    const mudo = createServer(() => {});
    await new Promise((ok) => mudo.listen(0, '127.0.0.1', ok));
    const s = nuevo(dumpBueno, undefined, { endpoint: `http://127.0.0.1:${mudo.address().port}`, esperaS3: 300 });
    const base = await escuchar(s);
    await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    assert.equal(llamadas.length, 0);
    assert.equal(s.estado.ultimo.paso, 'respaldo');
    assert.equal(s.estado.fase, 'libre');
    mudo.closeAllConnections();
    mudo.close();
    s.servidor.close();
});

test('un respaldo vacío tampoco despliega', async () => {
    const s = nuevo(dumpVacio);
    const base = await escuchar(s);
    await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    assert.equal(llamadas.length, 0);
    assert.match(s.estado.ultimo.mensaje, /vacío/);
    s.servidor.close();
});

test('si Dokploy rechaza el despliegue, el respaldo queda y se avisa', async () => {
    const s = nuevo(dumpBueno);
    const base = await escuchar(s);
    estadoDokploy = 500;
    await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    assert.equal(s.estado.ultimo.ok, false);
    assert.equal(s.estado.ultimo.paso, 'despliegue');
    assert.match(s.estado.ultimo.mensaje, /respaldo está guardado/);
    s.servidor.close();
});

test('pulsar dos veces: la segunda espera a la primera y no se hacen más de dos despliegues', async () => {
    const s = nuevo(dumpLento);
    const base = await escuchar(s);
    const a = await (await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} })).json();
    const b = await (await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} })).json();
    const c = await (await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} })).json();
    assert.deepEqual([a.resultado, b.resultado, c.resultado], ['iniciada', 'en-cola', 'en-cola']);
    await s.esperar();
    assert.equal(llamadas.length, 2);
    assert.equal(s.estado.fase, 'libre');
    s.servidor.close();
});

test('sin el secreto correcto no se puede publicar ni ver el estado', async () => {
    const s = nuevo(dumpBueno);
    const base = await escuchar(s);
    for (const secreto of [null, 'otro', 'secreto-de-pruebaX', 'Bearer']) {
        assert.equal((await llamar(base, '/publicar', { metodo: 'POST', secreto, cuerpo: {} })).status, 401);
        assert.equal((await llamar(base, '/estado', { secreto })).status, 401);
    }
    assert.equal((await llamar(base, '/salud', { secreto: null })).status, 200);
    assert.equal(llamadas.length, 0);
    assert.equal((await llamar(base, '/otra', {})).status, 404);
    s.servidor.close();
});

test('deja el contenido de Strapi para el build y, si llega incompleto, no despliega', async () => {
    let respuesta = { es: { paginas: [{ clave: 'index' }] }, en: { paginas: [{ clave: 'index' }] } };
    let autorizacion;
    const cms = createServer((req, res) => {
        autorizacion = req.headers.authorization;
        res.writeHead(200);
        res.end(JSON.stringify(respuesta));
    });
    await new Promise((ok) => cms.listen(0, '127.0.0.1', ok));
    const carpeta = mkdtempSync(join(tmpdir(), 'contenido-'));
    const s = nuevo(dumpBueno);
    Object.assign(s.cfg, {
        cmsUrl: `http://127.0.0.1:${cms.address().port}`,
        cmsToken: 'token-build',
        contenidoDir: carpeta,
    });
    const base = await escuchar(s);
    await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    assert.equal(s.estado.ultimo.ok, true, s.estado.ultimo.mensaje);
    assert.equal(autorizacion, 'Bearer token-build');
    assert.equal(JSON.parse(readFileSync(join(carpeta, 'sitio.json'), 'utf8')).es.paginas[0].clave, 'index');
    assert.equal(llamadas.length, 1);

    llamadas.length = 0;
    respuesta = { es: { paginas: [] }, en: { paginas: [] } };
    await llamar(base, '/publicar', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    assert.equal(llamadas.length, 0);
    assert.match(s.estado.ultimo.mensaje, /incompleto.*anterior del sitio sigue en línea/);
    assert.equal(
        JSON.parse(readFileSync(join(carpeta, 'sitio.json'), 'utf8')).es.paginas.length,
        1,
        'no pisa el contenido bueno'
    );
    assert.ok(!existsSync(join(carpeta, 'sitio.json.nuevo')));
    cms.closeAllConnections();
    cms.close();
    s.servidor.close();
});

test('la vista previa no hace respaldo ni toca el contenido publicado', async () => {
    const cms = createServer((req, res) => {
        res.writeHead(200);
        res.end(JSON.stringify({ es: { paginas: [{ clave: req.url }] }, en: { paginas: [{ clave: req.url }] } }));
    });
    await new Promise((ok) => cms.listen(0, '127.0.0.1', ok));
    const publicado = mkdtempSync(join(tmpdir(), 'publicado-'));
    const borrador = mkdtempSync(join(tmpdir(), 'borrador-'));
    const s = nuevo(dumpMalo); // si intentara un respaldo, fallaría
    Object.assign(s.cfg, {
        cmsUrl: `http://127.0.0.1:${cms.address().port}`,
        cmsToken: 't',
        contenidoDir: publicado,
        borradorDir: borrador,
    });
    const base = await escuchar(s);
    await llamar(base, '/previa', { metodo: 'POST', cuerpo: {} });
    await s.esperar();
    assert.equal(s.estado.ultimo.ok, true, s.estado.ultimo.mensaje);
    assert.equal(
        JSON.parse(readFileSync(join(borrador, 'sitio.json'), 'utf8')).es.paginas[0].clave,
        '/api/sitio?estado=borrador'
    );
    assert.ok(!existsSync(join(publicado, 'sitio.json')));
    assert.equal(llamadas.length, 1);
    cms.closeAllConnections();
    cms.close();
    s.servidor.close();
});
