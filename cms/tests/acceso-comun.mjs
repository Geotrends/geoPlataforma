// Peticiones a través de Traefik y Authelia, para las pruebas de acceso.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { request } from 'node:https';

const { ACCESO_PORT = '8443' } = process.env;
export const CMS = `cms.geotrends.localhost:${ACCESO_PORT}`;
export const ACCESO = `acceso.geotrends.localhost:${ACCESO_PORT}`;

/** El certificado local es autofirmado; por eso solo aquí no se verifica. */
export const pedir = (host, path, { method = 'GET', cookie, cuerpo, accept = 'text/html', cabeceras = {} } = {}) =>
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

export const codigo = (secreto) => {
    const bits = [...secreto.replace(/=+$/, '')]
        .map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0'))
        .join('');
    const clave = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
    const paso = Buffer.alloc(8);
    paso.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
    const h = createHmac('sha1', clave).update(paso).digest();
    return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
};

/** Entra en Authelia con contraseña y código. Devuelve la cookie de la sesión. */
export const entrar = async (usuario, clave, secreto) => {
    const primero = await pedir(ACCESO, '/api/firstfactor', {
        method: 'POST',
        accept: 'application/json',
        cuerpo: { username: usuario, password: clave, keepMeLoggedIn: false },
    });
    assert.equal(primero.estado, 200, primero.texto);
    const sesion = primero.cabeceras['set-cookie'][0].split(';')[0];
    const segundo = await pedir(ACCESO, '/api/secondfactor/totp', {
        method: 'POST',
        cookie: sesion,
        cuerpo: { token: codigo(secreto) },
    });
    assert.equal(segundo.estado, 200, segundo.texto);
    return segundo.cabeceras['set-cookie']?.[0].split(';')[0] ?? sesion;
};
