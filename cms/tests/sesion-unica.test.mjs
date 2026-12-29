// Un solo inicio de sesión: quien pasa Authelia entra a Strapi con su rol, y nadie puede hacerse pasar por otro.
// Se corre con cms/tests/acceso.sh, que crea las personas de prueba.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { before, test } from 'node:test';
import { ACCESO, CMS, entrar, pedir } from './acceso-comun.mjs';

const { ACCESO_CLAVE, ACCESO_TOTPS, CMS_DIRECTO, ACCESO_CMS_SECRETO, AUTHELIA } = process.env;
assert.ok(ACCESO_CLAVE && ACCESO_TOTPS && CMS_DIRECTO && ACCESO_CMS_SECRETO && AUTHELIA, 'Usa cms/tests/acceso.sh');
const totps = JSON.parse(ACCESO_TOTPS);
const personas = {};

/** Como el navegador: abre la página del panel y guarda las cookies que recibe. */
const abrirPanel = async (sesion, extra = '') => {
    const r = await pedir(CMS, '/admin', { cookie: sesion + extra });
    const cookies = Object.fromEntries(
        (r.cabeceras['set-cookie'] ?? []).map((c) => {
            const par = c.split(';')[0];
            return [par.slice(0, par.indexOf('=')), { valor: par.slice(par.indexOf('=') + 1), texto: c }];
        })
    );
    return { ...r, cookies };
};
const api = (p, ruta, { method = 'GET', cuerpo, cabeceras = {}, token = p.token } = {}) =>
    pedir(CMS, ruta, {
        method,
        cuerpo,
        cookie: p.sesion,
        accept: 'application/json',
        cabeceras: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...cabeceras },
    });
const authelia = (...orden) => execFileSync('docker', ['exec', AUTHELIA, ...orden], { encoding: 'utf8' });
const personasDe = async (p) => JSON.parse((await api(p, '/personas')).texto).personas;
/** Sigue el enlace del último correo (en pruebas es un archivo) y pone la contraseña. */
const ponerClave = async (correo, clave) => {
    const aviso = authelia('cat', '/data/notificaciones.txt');
    assert.ok(aviso.includes(correo), 'el correo no salió para esa persona');
    const token = aviso.match(/token=([\w.-]+)/)[1];
    const inicio = await pedir(ACCESO, '/api/reset-password/identity/finish', { method: 'POST', cuerpo: { token } });
    assert.equal(inicio.estado, 200, inicio.texto);
    const cookie = inicio.cabeceras['set-cookie'][0].split(';')[0];
    const r = await pedir(ACCESO, '/api/reset-password', { method: 'POST', cookie, cuerpo: { password: clave } });
    assert.equal(r.estado, 200, r.texto);
    return r.texto ? JSON.parse(r.texto).status : 'OK';
};
const yo = async (p, opciones) => {
    const r = await api(p, '/admin/users/me', opciones);
    assert.equal(r.estado, 200, r.texto);
    return JSON.parse(r.texto).data;
};

before(async () => {
    for (const nombre of ['ana', 'pablo', 'rosa', 'nadie']) {
        const sesion = await entrar(nombre, ACCESO_CLAVE, totps[nombre]);
        const panel = await abrirPanel(sesion);
        personas[nombre] = { sesion, panel, token: panel.cookies.jwtToken?.valor, refresco: panel.cookies };
    }
});

test('con Authelia basta: la cuenta se crea sola, con su nombre y su rol', async () => {
    for (const [nombre, rol, completo] of [
        ['ana', 'strapi-super-admin', 'Ana Núñez Peña'],
        ['pablo', 'geotrends-publicador', 'Pablo Prueba'],
        ['rosa', 'geotrends-redactor', 'Rosa Prueba'],
    ]) {
        const u = await yo(personas[nombre]);
        assert.equal(u.email, `${nombre}@example.com`);
        assert.equal(`${u.firstname} ${u.lastname}`, completo);
        assert.deepEqual(
            u.roles.map((r) => r.code),
            [rol]
        );
    }
});

test('las cookies de la sesión son seguras y volver a abrir el panel no crea otra sesión', async () => {
    const { strapi_admin_refresh: refresco, jwtToken } = personas.ana.panel.cookies;
    for (const c of [refresco, jwtToken]) {
        assert.match(c.texto, /secure/i);
        assert.match(c.texto, /samesite=lax/i);
    }
    assert.match(refresco.texto, /httponly/i);
    const todas = Object.entries(personas.ana.panel.cookies)
        .map(([k, v]) => `; ${k}=${v.valor}`)
        .join('');
    const otra = await abrirPanel(personas.ana.sesion, todas);
    assert.equal(otra.estado, 200);
    assert.ok(otra.cookies.jwtToken);
    assert.equal(otra.cookies.strapi_admin_refresh, undefined);
});

test('sin grupo no hay acceso, aunque la contraseña y el código sean buenos', async () => {
    const { panel, sesion } = personas.nadie;
    assert.equal(panel.estado, 403);
    assert.match(panel.texto, /no tiene un rol/);
    assert.equal(panel.cookies.jwtToken, undefined);
    const renovar = await api({ sesion }, '/admin/access-token', { method: 'POST', cuerpo: {} });
    assert.equal(renovar.estado, 403);
});

test('nadie se hace pasar por otro con cabeceras falsas', async () => {
    const falsas = { 'Remote-Email': 'ana@example.com', 'Remote-Groups': 'administrador', 'Remote-User': 'ana' };
    const u = await yo(personas.rosa, { cabeceras: falsas });
    assert.equal(u.email, 'rosa@example.com');
    assert.deepEqual(
        u.roles.map((r) => r.code),
        ['geotrends-redactor']
    );
    const r = await api(personas.rosa, '/admin/access-token', {
        method: 'POST',
        cuerpo: {},
        cabeceras: falsas,
        token: '',
    });
    assert.equal(r.estado, 200);
    assert.equal((await yo({ ...personas.rosa, token: JSON.parse(r.texto).data.token })).email, 'rosa@example.com');
});

test('el token o la cookie de otra persona no sirven', async () => {
    const robado = await api(personas.rosa, '/admin/users/me', { token: personas.ana.token });
    assert.equal(robado.estado, 401);
    const { strapi_admin_refresh: a, 'strapi_admin_refresh.sig': b } = personas.ana.panel.cookies;
    const cookies = `; strapi_admin_refresh=${a.valor}; strapi_admin_refresh.sig=${b.valor}`;
    const panel = await abrirPanel(personas.rosa.sesion, cookies);
    assert.equal((await yo({ ...personas.rosa, token: panel.cookies.jwtToken.valor })).email, 'rosa@example.com');
    const renovado = await api({ sesion: personas.rosa.sesion + cookies }, '/admin/access-token', {
        method: 'POST',
        cuerpo: {},
    });
    assert.equal(
        (await yo({ ...personas.rosa, token: JSON.parse(renovado.texto).data.token })).email,
        'rosa@example.com'
    );
});

test('desde la red interna, sin pasar por Traefik, no se entra', async () => {
    const identidad = { 'Remote-Email': 'ana@example.com', 'Remote-Groups': 'administrador' };
    for (const headers of [
        {},
        identidad,
        { ...identidad, 'X-Acceso-Secreto': '' },
        { ...identidad, 'X-Acceso-Secreto': 'x'.repeat(ACCESO_CMS_SECRETO.length) },
        { ...identidad, 'X-Acceso-Secreto': `${ACCESO_CMS_SECRETO}, otro` },
        { Authorization: `Bearer ${personas.ana.token}` },
    ])
        for (const ruta of [
            '/admin',
            '/ADMIN/init',
            '/admin/users/me',
            '/content-manager/content-types',
            '/upload/files',
            '/publicar/estado',
            '/api/../admin/users/me',
            '/%61dmin/users/me',
            '/API/../admin/init',
        ]) {
            const r = await fetch(CMS_DIRECTO + ruta, { headers: { Accept: 'text/html', ...headers } });
            assert.ok([403, 404].includes(r.status), `${ruta} ${JSON.stringify(Object.keys(headers))} → ${r.status}`);
            assert.equal(r.headers.get('set-cookie'), null);
        }
    assert.equal((await fetch(`${CMS_DIRECTO}/_health`)).status, 204);
    assert.ok([401, 403].includes((await fetch(`${CMS_DIRECTO}/api/sitio`)).status));
});

test('las puertas propias de Strapi están cerradas', async () => {
    for (const ruta of [
        '/admin/login',
        '/admin/Login/',
        '/admin/register',
        '/admin/register-admin',
        '/admin/forgot-password',
        '/admin/reset-password',
        '/admin/users',
        '/admin/users/batch-delete',
    ]) {
        const r = await api(personas.ana, ruta, {
            method: 'POST',
            cuerpo: { email: 'x@example.com', password: 'Aa1-xxxxx' },
        });
        assert.equal(r.estado, 403, `${ruta} → ${r.estado}`);
    }
});

test('nadie se sube el rol ni cambia su correo desde el panel', async () => {
    for (const cuerpo of [{ email: 'jefe@example.com' }, { password: 'Aa1-otra-clave', currentPassword: 'x' }])
        assert.equal((await api(personas.rosa, '/admin/users/me', { method: 'PUT', cuerpo })).estado, 403);
    await api(personas.rosa, '/admin/users/me', { method: 'PUT', cuerpo: { roles: [1], firstname: 'Rosa' } });
    const u = await yo(personas.rosa);
    assert.equal(u.email, 'rosa@example.com');
    assert.deepEqual(
        u.roles.map((r) => r.code),
        ['geotrends-redactor']
    );
    assert.equal((await api(personas.rosa, '/admin/users')).estado, 403);
});

test('salir cierra la sesión de Strapi y lleva a la salida de Authelia', async () => {
    const panel = await abrirPanel(personas.pablo.sesion);
    const token = panel.cookies.jwtToken.valor;
    const cookie = `${personas.pablo.sesion}; ${['strapi_admin_refresh', 'strapi_admin_refresh.sig']
        .map((c) => `${c}=${panel.cookies[c].valor}`)
        .join('; ')}`;
    await yo({ ...personas.pablo, token });
    const r = await pedir(CMS, '/admin/acceso/salir', { cookie });
    assert.equal(r.estado, 302);
    assert.equal(r.cabeceras.location, `https://${ACCESO}/logout?rd=https://${CMS}/admin`);
    assert.equal((await api(personas.pablo, '/admin/users/me', { token })).estado, 401);
});

test('solo quien administra ve y cambia la lista de personas', async () => {
    const lista = await personasDe(personas.ana);
    assert.ok(lista.length >= 5);
    assert.ok(!JSON.stringify(lista).includes('$'), 'la lista no debe llevar contraseñas cifradas');
    const ana = lista.find((p) => p.correo === 'ana@example.com').usuario;
    const cuerpo = { nombre: 'Intruso', correo: 'intruso@example.com', rol: 'administrador' };
    for (const p of [personas.rosa, personas.pablo]) {
        assert.deepEqual(await personasDe(p), []);
        assert.equal((await api(p, '/personas', { method: 'POST', cuerpo })).estado, 403);
        assert.equal((await api(p, `/personas/${ana}`, { method: 'PUT', cuerpo: { rol: 'redactor' } })).estado, 403);
        assert.equal((await api(p, `/personas/${ana}`, { method: 'DELETE' })).estado, 403);
        assert.equal((await api(p, `/personas/${ana}/enlace`, { method: 'POST', cuerpo: {} })).estado, 403);
    }
    assert.equal((await api(personas.ana, '/personas', { method: 'POST', cuerpo, token: '' })).estado, 401);
});

test('los datos malos se rechazan y nadie se quita ni se cambia el rol a sí mismo', async () => {
    const buena = { nombre: 'Otra Persona', correo: 'otra@example.com', rol: 'redactor' };
    for (const malo of [
        { nombre: '' },
        { nombre: 'x\n  intruso:' },
        { nombre: '<b>x</b>' },
        { correo: 'sin-arroba' },
        { correo: 'a@b.co\nBcc: x@y.co' },
        { correo: 'ANA@example.com' },
        { rol: 'dios' },
        { rol: ['administrador'] },
    ]) {
        const r = await api(personas.ana, '/personas', { method: 'POST', cuerpo: { ...buena, ...malo } });
        assert.equal(r.estado, 400, `${JSON.stringify(malo)} → ${r.estado}`);
    }
    const ana = (await personasDe(personas.ana)).find((p) => p.soyYo).usuario;
    assert.equal((await api(personas.ana, `/personas/${ana}`, { method: 'DELETE' })).estado, 400);
    assert.equal(
        (await api(personas.ana, `/personas/${ana}`, { method: 'PUT', cuerpo: { rol: 'redactor' } })).estado,
        400
    );
    for (const usuario of ['no-existe', '__proto__', 'constructor'])
        assert.equal((await api(personas.ana, `/personas/${usuario}`, { method: 'DELETE' })).estado, 400);
});

test('invitar a alguien: recibe el correo, pone su contraseña, registra el teléfono y entra con su rol', async () => {
    const correo = 'nueva.persona@example.com';
    const r = await api(personas.ana, '/personas', {
        method: 'POST',
        cuerpo: { nombre: 'Nueva Persona', correo, rol: 'publicador' },
    });
    assert.equal(r.estado, 200, r.texto);
    assert.equal(JSON.parse(r.texto).correoEnviado, true);
    assert.equal(await ponerClave(correo, '12345678'), 'KO', 'acepta una contraseña débil');
    await api(
        personas.ana,
        `/personas/${(await personasDe(personas.ana)).find((p) => p.correo === correo).usuario}/enlace`,
        {
            method: 'POST',
            cuerpo: {},
        }
    );
    const clave = 'caballo-grapa-bateria-correcto-93';
    assert.equal(await ponerClave(correo, clave), 'OK');
    const { usuario } = (await personasDe(personas.ana)).find((p) => p.correo === correo);
    const salida = authelia(
        ...'authelia storage user totp generate'.split(' '),
        usuario,
        ...'--config /config/configuration.yml --config /config/notificador.yml'.split(' ')
    );
    const sesion = await entrar(correo, clave, salida.match(/secret=([A-Z2-7]+)/)[1]);
    const panel = await abrirPanel(sesion);
    const u = await yo({ sesion, token: panel.cookies.jwtToken.valor });
    assert.equal(u.email, correo);
    assert.equal(u.roles[0].code, 'geotrends-publicador');
    // El cambio de contraseña lo escribió Authelia: la lista sigue completa
    assert.ok((await personasDe(personas.ana)).length >= 6);
});

test('cambiar el rol y quitar a alguien hace efecto enseguida, también en Authelia', async () => {
    const lista = await personasDe(personas.ana);
    const de = (correo) => lista.find((p) => p.correo === correo).usuario;
    const rol = await api(personas.ana, `/personas/${de('pablo@example.com')}`, {
        method: 'PUT',
        cuerpo: { rol: 'redactor' },
    });
    assert.equal(rol.estado, 200, rol.texto);
    assert.equal((await api(personas.ana, `/personas/${de('rosa@example.com')}`, { method: 'DELETE' })).estado, 200);
    // En Strapi, en el acto
    const rosa = await api(personas.rosa, '/admin/users/me');
    assert.equal(rosa.estado, 403);
    assert.equal((await abrirPanel(personas.rosa.sesion)).estado, 403);
    const { valor: token } = (await abrirPanel(personas.pablo.sesion)).cookies.jwtToken;
    assert.equal((await yo({ ...personas.pablo, token })).roles[0].code, 'geotrends-redactor');
    // Y en Authelia, que relee la lista cada minuto
    const limite = Date.now() + 150_000;
    let estado;
    do {
        await new Promise((ok) => setTimeout(ok, 5000));
        estado = (await abrirPanel(personas.rosa.sesion)).estado;
    } while (estado !== 302 && Date.now() < limite);
    assert.equal(estado, 302);
});
