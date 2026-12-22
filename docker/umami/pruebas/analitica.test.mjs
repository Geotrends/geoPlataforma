// Corre dentro de la red de prueba, como un visitante con IP pública: todo pasa por Traefik con las etiquetas de producción.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:https';

const SITIO = process.env.SITIO_HOST;
const ID = '8f0b6c1e-5d5a-4c2b-9a53-6b1f3d7e2c90';
const NAVEGADOR =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

const pedir = (path, { method = 'GET', cuerpo, cabeceras = {} } = {}) =>
    new Promise((ok, mal) => {
        const headers = { host: SITIO, 'user-agent': NAVEGADOR, 'content-type': 'application/json', ...cabeceras };
        const r = request(
            { host: 'traefik', servername: SITIO, path, method, headers, rejectUnauthorized: false, timeout: 5000 },
            (res) => {
                let texto = '';
                res.on('data', (d) => (texto += d));
                res.on('end', () => ok({ estado: res.statusCode, texto }));
            }
        );
        r.on('timeout', () => r.destroy(new Error(`${method} ${path}: sin respuesta`)));
        r.on('error', mal);
        r.end(cuerpo && JSON.stringify(cuerpo));
    });

const enviar = (datos, cabeceras) =>
    pedir('/m/api/send', {
        method: 'POST',
        cabeceras,
        cuerpo: {
            type: 'event',
            payload: { website: ID, hostname: SITIO, url: '/', language: 'es', screen: '1x1', ...datos },
        },
    });

const interno = async (ruta, opciones = {}) =>
    fetch(`http://analitica:3000${ruta}`, {
        signal: AbortSignal.timeout(5000),
        ...opciones,
        headers: { 'content-type': 'application/json', ...opciones.headers },
    });
const entrar = (password) =>
    interno('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password }) });

const metrica = async (tipo) => {
    const { token } = await (await entrar(process.env.UMAMI_CLAVE)).json();
    const rango = `startAt=${Date.now() - 3600e3}&endAt=${Date.now() + 60e3}`;
    const r = await interno(`/api/websites/${ID}/metrics?type=${tipo}&${rango}`, {
        headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(r.status, 200);
    return Object.fromEntries((await r.json()).map((f) => [f.x, f.y]));
};

test('el script se entrega en el dominio del sitio', async () => {
    const r = await pedir('/m/script.js');
    assert.equal(r.estado, 200);
    assert.match(r.texto, /\/api\/send/);
});

test('el panel y el resto de la API no se alcanzan desde fuera', async () => {
    const rutas = [
        ['GET', '/m/'],
        ['GET', '/m/login'],
        ['GET', '/m/api/heartbeat'],
        ['GET', '/m/api/websites'],
        ['GET', '/m/api/send'],
        ['GET', '/m/script.js/../api/heartbeat'],
        ['GET', '/m/script.js/%2e%2e/api/heartbeat'],
        ['GET', '/m/script.js%2f..%2fapi%2fheartbeat'],
        ['POST', '/m/api/auth/login'],
        ['POST', '/m/api/send/../auth/login'],
        ['POST', '/m/api/batch'],
        ['GET', '/api/heartbeat'],
    ];
    for (const [method, ruta] of rutas) {
        const cuerpo = method === 'POST' ? { username: 'admin', password: process.env.UMAMI_CLAVE } : undefined;
        const { estado } = await pedir(ruta, { method, cuerpo });
        assert.ok([400, 404].includes(estado), `${method} ${ruta} respondió ${estado}`);
    }
});

test('la clave de fábrica ya no sirve y la nueva sí', async () => {
    assert.equal((await entrar('umami')).status, 401);
    assert.equal((await entrar(process.env.UMAMI_CLAVE)).status, 200);
});

test('la visita queda con la ubicación de la IP real, aunque se manden cabeceras falsas', async () => {
    const falsas = {
        'x-forwarded-for': '8.8.8.8',
        'x-real-ip': '8.8.8.8',
        'cf-connecting-ip': '8.8.8.8',
        'cf-ipcountry': 'JP',
    };
    assert.equal((await enviar({}, falsas)).estado, 200);
    assert.deepEqual(await metrica('country'), { CO: 1 });
});

test('un clic queda con su nombre', async () => {
    assert.equal((await enviar({ name: 'Contactar', data: { seccion: 'Encabezado' } })).estado, 200);
    assert.deepEqual(await metrica('event'), { Contactar: 1 });
});

test('un cuerpo demasiado grande se rechaza', async () => {
    assert.equal((await enviar({ title: 'x'.repeat(70000) })).estado, 413);
});

// Va al final: agota el cupo de este visitante
test('una ráfaga de envíos se corta', async () => {
    const estados = await Promise.all(Array.from({ length: 150 }, () => pedir('/m/script.js').then((r) => r.estado)));
    assert.ok(estados.includes(429));
});
