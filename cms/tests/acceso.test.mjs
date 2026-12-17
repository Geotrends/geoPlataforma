// Comprueba que nadie llega al CMS sin contraseña y código de la app.
// Espera un usuario con TOTP ya registrado: ACCESO_USUARIO, ACCESO_CLAVE y ACCESO_TOTP (secreto base32).
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { request } from 'node:https';
import { test } from 'node:test';

const { ACCESO_USUARIO, ACCESO_CLAVE, ACCESO_TOTP, ACCESO_PORT = '8443' } = process.env;
assert.ok(ACCESO_USUARIO && ACCESO_CLAVE && ACCESO_TOTP, 'Faltan ACCESO_USUARIO, ACCESO_CLAVE y ACCESO_TOTP');
const CMS = `cms.geotrends.localhost:${ACCESO_PORT}`;
const ACCESO = `acceso.geotrends.localhost:${ACCESO_PORT}`;

/** El certificado local es autofirmado; por eso solo aquí no se verifica. */
const pedir = (host, path, { method = 'GET', cookie, cuerpo, accept = 'text/html', cabeceras = {} } = {}) =>
    new Promise((ok, mal) => {
        const datos = cuerpo && JSON.stringify(cuerpo);
        const r = request(
            {
                host: '127.0.0.1',
                port: ACCESO_PORT,
                servername: /^[\d.]+$/.test(host.split(':')[0]) ? undefined : host.split(':')[0],
                rejectUnauthorized: false,
                path,
                method,
                headers: {
                    Host: host,
                    Accept: accept,
                    ...cabeceras,
                    ...(cookie ? { Cookie: cookie } : {}),
                    ...(datos
                        ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(datos) }
                        : {}),
                },
            },
            (res) => {
                let texto = '';
                res.on('data', (d) => (texto += d));
                res.on('end', () => ok({ estado: res.statusCode, cabeceras: res.headers, texto }));
            }
        );
        r.on('error', mal);
        r.end(datos);
    });

const codigo = (secreto) => {
    const bits = [...secreto.replace(/=+$/, '')]
        .map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0'))
        .join('');
    const clave = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
    const paso = Buffer.alloc(8);
    paso.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
    const h = createHmac('sha1', clave).update(paso).digest();
    return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
};

test('sin sesión, el panel y todas las API llevan al login', async () => {
    for (const ruta of [
        '/admin',
        '/admin/init',
        '/content-manager/content-types',
        '/upload/files',
        '/api/articulos',
        '/historial/version/1',
    ]) {
        const r = await pedir(CMS, ruta);
        assert.equal(r.estado, 302, ruta);
        assert.ok(r.cabeceras.location.startsWith(`https://${ACCESO}/`), ruta);
    }
});

test('la contraseña sola no basta; con el código sí', async () => {
    const primero = await pedir(ACCESO, '/api/firstfactor', {
        method: 'POST',
        accept: 'application/json',
        cuerpo: { username: ACCESO_USUARIO, password: ACCESO_CLAVE, keepMeLoggedIn: false },
    });
    assert.equal(primero.estado, 200, primero.texto);
    const cookie = primero.cabeceras['set-cookie'][0];
    assert.match(cookie, /Secure/i);
    assert.match(cookie, /HttpOnly/i);
    let sesion = cookie.split(';')[0];
    assert.notEqual((await pedir(CMS, '/admin/init', { cookie: sesion })).estado, 200);

    const malo = await pedir(ACCESO, '/api/secondfactor/totp', {
        method: 'POST',
        cookie: sesion,
        cuerpo: { token: 'abcdef' },
    });
    assert.ok(malo.estado >= 400 || JSON.parse(malo.texto).status !== 'OK');

    const segundo = await pedir(ACCESO, '/api/secondfactor/totp', {
        method: 'POST',
        cookie: sesion,
        cuerpo: { token: codigo(ACCESO_TOTP) },
    });
    assert.equal(segundo.estado, 200, segundo.texto);
    sesion = segundo.cabeceras['set-cookie']?.[0].split(';')[0] ?? sesion;

    const panel = await pedir(CMS, '/admin/init', { cookie: sesion });
    assert.equal(panel.estado, 200, panel.texto.slice(0, 200));
    assert.ok(JSON.parse(panel.texto).data);
});

test('no hay atajos para saltarse el login: cabeceras falsas, rutas raras ni otro nombre de host', async () => {
    const falsas = [
        { 'Remote-User': ACCESO_USUARIO, 'Remote-Groups': 'admins' },
        { 'X-Forwarded-User': ACCESO_USUARIO },
        { 'X-Forwarded-For': '127.0.0.1', 'X-Real-IP': '127.0.0.1' },
        { 'X-Forwarded-Host': ACCESO, 'X-Forwarded-Uri': '/', 'X-Forwarded-Proto': 'https' },
        { 'X-Original-URL': `https://${ACCESO}/`, 'X-Rewrite-URL': '/' },
        { 'X-HTTP-Method-Override': 'OPTIONS' },
        { Authorization: 'Bearer cualquiera' },
        { Cookie: 'authelia_session=inventada' },
    ];
    for (const cabeceras of falsas) {
        const r = await pedir(CMS, '/admin/init', { cabeceras });
        assert.equal(r.estado, 302, JSON.stringify(cabeceras));
        assert.ok(r.cabeceras.location.startsWith(`https://${ACCESO}/`), JSON.stringify(cabeceras));
    }
    for (const ruta of [
        '//admin/init',
        '/admin/../admin/init',
        '/%2e%2e/admin/init',
        '/admin/init/',
        '/ADMIN/init',
        '/admin/init;x=1',
        '/api/../admin/init',
        '/admin/init%00',
    ]) {
        const r = await pedir(CMS, ruta);
        assert.ok([302, 400, 404].includes(r.estado), `${ruta} → ${r.estado}`);
        assert.ok(!/"data"/.test(r.texto), `${ruta} devolvió datos`);
    }
    const otroHost = await pedir('cms.geotrends.localhost.evil.test', '/admin/init');
    assert.equal(otroHost.estado, 404);
    const sinHost = await pedir('127.0.0.1', '/admin/init');
    assert.equal(sinHost.estado, 404);
    for (const metodo of ['OPTIONS', 'POST', 'PUT', 'DELETE', 'PATCH']) {
        const r = await pedir(CMS, '/admin/login', {
            method: metodo,
            accept: 'application/json',
            cuerpo: metodo === 'POST' ? { email: 'a@b.co', password: 'x' } : undefined,
        });
        assert.notEqual(r.estado, 200, metodo);
        assert.ok(!/"token"/.test(r.texto), metodo);
    }
});
