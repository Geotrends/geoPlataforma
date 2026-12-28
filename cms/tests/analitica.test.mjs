// La pantalla «Analítica» contra Strapi y Umami reales. Se corre con cms/tests/analitica.sh (base vacía).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { before, test } from 'node:test';

const { CMS_URL, UMAMI_URL, CONTENEDOR_UMAMI } = process.env;
assert.ok(CMS_URL && UMAMI_URL && CONTENEDOR_UMAMI, 'Usa cms/tests/analitica.sh');

const SITIO_ID = '8f0b6c1e-5d5a-4c2b-9a53-6b1f3d7e2c90';
const NAVEGADOR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0';
const DIA = 24 * 60 * 60;
const clave = () => `Aa1${randomBytes(12).toString('hex')}`;
const tokens = {};

const pedir = async (ruta, { token, cuerpo } = {}) => {
    const r = await fetch(CMS_URL + ruta, {
        method: cuerpo ? 'POST' : 'GET',
        headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: cuerpo && JSON.stringify(cuerpo),
    });
    return { estado: r.status, texto: await r.text() };
};
const datos = async (...args) => {
    const r = await pedir(...args);
    assert.ok(r.estado < 300, `${args[0]} → ${r.estado} ${r.texto}`);
    return JSON.parse(r.texto);
};
const visitar = async (ip, haceDias, extra = {}) => {
    const timestamp = Math.floor(Date.now() / 1000) - haceDias * DIA;
    const payload = { website: SITIO_ID, hostname: 'geotrends.co', url: '/', language: 'es', screen: '1x1', timestamp };
    const r = await fetch(`${UMAMI_URL}/api/send`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': NAVEGADOR, 'x-real-ip': ip },
        body: JSON.stringify({ type: 'event', payload: { ...payload, ...extra } }),
    });
    assert.equal(r.status, 200);
};
const clic = (tipo, elemento) => ({ name: tipo, data: { elemento } });

before(async () => {
    const registro = { firstname: 'Ana', lastname: 'Prueba', email: 'admin@example.com', password: clave() };
    tokens.administrador = (await datos('/admin/register-admin', { cuerpo: registro })).data.token;
    const token = tokens.administrador;
    const { data: roles } = await datos('/admin/roles', { token });
    for (const nombre of ['redactor', 'publicador']) {
        const rol = roles.find((r) => r.code === `geotrends-${nombre}`);
        const persona = { firstname: nombre, lastname: 'Prueba', email: `${nombre}@example.com`, roles: [rol.id] };
        const { data } = await datos('/admin/users', { token, cuerpo: persona });
        const userInfo = { firstname: nombre, lastname: 'Prueba', password: clave() };
        const alta = { registrationToken: data.registrationToken, userInfo };
        tokens[nombre] = (await datos('/admin/register', { cuerpo: alta })).data.token;
    }
    // Una persona en Bogotá con dos páginas y tres clics, otra en España, y una del periodo anterior
    await visitar('181.49.176.1', 2, { referrer: 'https://www.google.com/' });
    await visitar('181.49.176.1', 2, { url: '/contacto' });
    await visitar('181.49.176.1', 2, clic('WhatsApp', 'Escríbenos · Pie de página · /contacto'));
    for (let i = 0; i < 2; i++) await visitar('181.49.176.1', 2, clic('Imagen', 'Mapa · Ciudades · /ciudades'));
    await visitar('80.58.61.250', 3);
    await visitar('181.49.176.9', 10);
});

test('sin sesión no se ven los datos, y un periodo inventado se rechaza', async () => {
    assert.equal((await pedir('/analitica?periodo=7d')).estado, 401);
    for (const malo of ['', '1d', 'constructor'])
        assert.equal((await pedir(`/analitica?periodo=${malo}`, { token: tokens.redactor })).estado, 400);
});

test('todos los roles ven lo mismo, y las claves de Umami no salen del servidor', async () => {
    const vistas = [];
    for (const rol of ['administrador', 'publicador', 'redactor']) {
        const { estado, texto } = await pedir('/analitica?periodo=7d', { token: tokens[rol] });
        assert.equal(estado, 200, `${rol}: ${texto}`);
        assert.doesNotMatch(texto, /token|password|solo-para-desarrollo/);
        vistas.push(texto);
    }
    assert.equal(new Set(vistas).size, 1);
});

test('las cifras corresponden a lo que pasó en el periodo y se comparan con el anterior', async () => {
    const r = await datos('/analitica?periodo=7d', { token: tokens.redactor });
    assert.equal(r.estado, 'lista');
    assert.deepEqual(r.cifras.visitantes, { actual: 2, anterior: 1 });
    assert.deepEqual(r.cifras.paginasVistas, { actual: 3, anterior: 1 });
    assert.deepEqual(r.cifras.contactos, { actual: 1, anterior: 0 });
    assert.deepEqual(r.clics, [
        { tipo: 'Imagen', nombre: 'Mapa', seccion: 'Ciudades', pagina: '/ciudades', valor: 2 },
        { tipo: 'WhatsApp', nombre: 'Escríbenos', seccion: 'Pie de página', pagina: '/contacto', valor: 1 },
    ]);
    assert.deepEqual(r.paises.map((p) => p.nombre).sort(), ['CO', 'ES']);
    assert.ok(r.ciudades.some((c) => c.nombre === 'Bogotá' && c.pais === 'CO'));
    assert.ok(r.procedencia.some((p) => p.nombre === 'google.com' && p.valor === 1));
});

test('la gráfica trae todas las fechas, también las que no tuvieron visitas', async () => {
    for (const [periodo, cuantas] of [
        ['7d', 7],
        ['30d', 30],
        ['12m', 12],
    ]) {
        const { serie } = await datos(`/analitica?periodo=${periodo}`, { token: tokens.redactor });
        assert.equal(serie.length, cuantas);
        assert.equal(
            serie.reduce((suma, p) => suma + p.valor, 0),
            periodo === '7d' ? 2 : 3
        );
    }
});

// Va al final: apaga Umami
test('con Umami apagado el CMS avisa y sigue funcionando', async () => {
    execFileSync('docker', ['restart', CONTENEDOR_UMAMI.replace('analitica-1', 'cms-1')]); // sin datos guardados
    execFileSync('docker', ['stop', '-t', '1', CONTENEDOR_UMAMI]);
    for (let i = 0; i < 60; i++) {
        if (await fetch(`${CMS_URL}/_health`).then((r) => r.ok, () => false)) break;
        await new Promise((ok) => setTimeout(ok, 500));
    }
    assert.deepEqual(await datos('/analitica?periodo=7d', { token: tokens.redactor }), { estado: 'sin-servicio' });
    assert.equal((await pedir('/admin/users/me', { token: tokens.redactor })).estado, 200);
});
