// Ataques simulados contra el CMS ya en marcha. Necesita un administrador existente:
// CMS_URL, ADMIN_EMAIL y ADMIN_PASSWORD (el de la prueba, nunca el de producción).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

const { CMS_URL, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
assert.ok(CMS_URL && ADMIN_EMAIL && ADMIN_PASSWORD, 'Faltan CMS_URL, ADMIN_EMAIL y ADMIN_PASSWORD');

let admin;
const pedir = async (metodo, ruta, { token, cuerpo, cabeceras = {} } = {}) => {
    const formulario = cuerpo instanceof FormData;
    const r = await fetch(CMS_URL + ruta, {
        method: metodo,
        redirect: 'manual',
        headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(cuerpo && !formulario ? { 'Content-Type': 'application/json' } : {}),
            ...cabeceras,
        },
        body: formulario ? cuerpo : cuerpo && JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    let datos = texto;
    try {
        datos = JSON.parse(texto);
    } catch {}
    return { estado: r.status, datos, cabeceras: r.headers, texto };
};
const bien = async (...a) => {
    const r = await pedir(...a);
    assert.ok(r.estado < 300, `${a[0]} ${a[1]} → ${r.estado} ${r.texto.slice(0, 200)}`);
    return r.datos;
};
const token = async (name, type, actions = []) => {
    const cuerpo = { name: `${name} ${Date.now()}`, description: '', type, lifespan: null };
    if (type === 'custom') cuerpo.permissions = actions;
    return (await bien('POST', '/admin/api-tokens', { token: admin, cuerpo })).data.accessKey;
};

before(async () => {
    admin = (await bien('POST', '/admin/login', { cuerpo: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } })).data
        .token;
});

test('sin credenciales no se lee ni se escribe nada', async () => {
    for (const ruta of [
        '/api/sitio',
        '/api/servicios',
        '/api/articulos',
        '/api/paginas',
        '/api/versiones',
        '/api/users',
        '/api/upload/files',
    ]) {
        const r = await pedir('GET', ruta);
        assert.ok([401, 403, 404].includes(r.estado), `${ruta} → ${r.estado}`);
    }
    assert.ok(
        [401, 403, 404].includes((await pedir('POST', '/api/servicios', { cuerpo: { data: { titulo: 'x' } } })).estado)
    );
    assert.equal((await pedir('GET', '/admin/users')).estado, 401);
    assert.equal((await pedir('GET', '/content-manager/collection-types/api::servicio.servicio')).estado, 401);
    assert.equal((await pedir('GET', '/historial/version/1')).estado, 401);
    assert.equal((await pedir('POST', '/publicar')).estado, 401);
    assert.equal((await pedir('GET', '/publicar/estado')).estado, 401);
    assert.equal((await pedir('POST', '/publicar/cache')).estado, 401);
    assert.equal((await pedir('POST', '/historial/version/1/restaurar')).estado, 401);
});

test('el token del build solo lee /api/sitio', async () => {
    const t = await token('build', 'custom', ['api::sitio.sitio.find']);
    assert.equal((await pedir('GET', '/api/sitio', { token: t })).estado, 200);
    for (const [m, ruta] of [
        ['GET', '/api/servicios'],
        ['GET', '/api/versiones'],
        ['POST', '/api/servicios'],
        ['PUT', '/api/servicios/x'],
        ['DELETE', '/api/servicios/x'],
        ['GET', '/api/upload/files'],
        ['GET', '/admin/api-tokens'],
        ['GET', '/admin/users'],
        ['GET', '/historial/version/1'],
    ]) {
        const r = await pedir(m, ruta, { token: t, cuerpo: m === 'GET' || m === 'DELETE' ? undefined : { data: {} } });
        assert.ok([401, 403, 404].includes(r.estado), `${m} ${ruta} → ${r.estado}`);
    }
});

test('un token de solo lectura no escribe ni sube archivos', async () => {
    const t = await token('lectura', 'read-only');
    const w = await pedir('POST', '/api/servicios', { token: t, cuerpo: { data: { titulo: 'x' } } });
    assert.ok([401, 403].includes(w.estado), `escritura → ${w.estado}`);
    const f = new FormData();
    f.append('files', new Blob(['x'], { type: 'image/png' }), 'x.png');
    assert.ok([401, 403].includes((await pedir('POST', '/api/upload', { token: t, cuerpo: f })).estado));
});

test('no se puede crear otro administrador por la puerta pública', async () => {
    const r = await pedir('POST', '/admin/register-admin', {
        cuerpo: { firstname: 'x', email: 'intruso@example.com', password: 'Aa1xxxxxxxxxx' },
    });
    assert.ok(r.estado >= 400, `register-admin → ${r.estado}`);
    const reg = await pedir('POST', '/admin/register', {
        cuerpo: { registrationToken: 'a'.repeat(40), userInfo: { firstname: 'x', password: 'Aa1xxxxxxxxxx' } },
    });
    assert.ok(reg.estado >= 400);
    assert.ok(
        (
            await pedir('POST', '/api/auth/local/register', {
                cuerpo: { username: 'a', email: 'a@b.co', password: 'Aa1xxxxxxxxx' },
            })
        ).estado >= 400
    );
});

test('el constructor de tipos de contenido no puede modificar el esquema en producción', async () => {
    const cuerpo = {
        contentType: {
            displayName: 'Intruso',
            singularName: 'intruso',
            pluralName: 'intrusos',
            kind: 'collectionType',
            attributes: {},
        },
    };
    const r = await pedir('POST', '/content-type-builder/content-types', { token: admin, cuerpo });
    assert.ok(r.estado >= 400, `crear tipo → ${r.estado}`);
    assert.equal((await pedir('GET', '/api/intrusos', { token: admin })).estado, 404);
});

test('no se suben archivos que ejecuten código en el navegador', async () => {
    const intentos = [
        ['a.svg', 'image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'],
        ['a.html', 'text/html', '<script>alert(1)</script>'],
        ['a.js', 'application/javascript', 'alert(1)'],
        ['a.png', 'text/html', '<script>alert(1)</script>'],
    ];
    for (const [nombre, tipo, contenido] of intentos) {
        const f = new FormData();
        f.append('files', new Blob([contenido], { type: tipo }), nombre);
        const r = await pedir('POST', '/upload', { token: admin, cuerpo: f });
        const subido = r.estado < 300 ? r.datos?.[0] : null;
        assert.ok(
            !subido || !/html|javascript|svg/.test(subido.mime),
            `${nombre} (${tipo}) → ${r.estado} ${subido?.mime}`
        );
    }
});

test('las cabeceras de seguridad están puestas', async () => {
    const r = await pedir('GET', '/admin');
    const h = r.cabeceras;
    assert.ok(h.get('content-security-policy'), 'falta CSP');
    assert.match(h.get('x-content-type-options') ?? '', /nosniff/);
    assert.ok(
        h.get('x-frame-options') || /frame-ancestors/.test(h.get('content-security-policy') ?? ''),
        'falta anti-iframe'
    );
    assert.ok(!/express|koa/i.test(h.get('x-powered-by') ?? ''), 'x-powered-by revela la tecnología');
});

// Lo que las pruebas crean en el CMS se borra al terminar
const creados = { usuarios: [], roles: [] };
after(async () => {
    if (creados.usuarios.length)
        await pedir('POST', '/admin/users/batch-delete', { token: admin, cuerpo: { ids: creados.usuarios } });
    if (creados.roles.length)
        await pedir('POST', '/admin/roles/batch-delete', { token: admin, cuerpo: { ids: creados.roles } });
});

test('los permisos de rol funcionan: un rol sin acceso no ve el contenido', async () => {
    const rol = (
        await bien('POST', '/admin/roles', { token: admin, cuerpo: { name: `Nada ${Date.now()}`, description: '' } })
    ).data;
    creados.roles.push(rol.id);
    const email = `nada${Date.now()}@example.com`;
    const password = `Aa1${Date.now()}xyz`;
    const { data } = await bien('POST', '/admin/users', {
        token: admin,
        cuerpo: { firstname: 'Nada', email, roles: [rol.id] },
    });
    creados.usuarios.push(data.id);
    await bien('PUT', `/admin/users/${data.id}`, { token: admin, cuerpo: { password, isActive: true } });
    const t = (await bien('POST', '/admin/login', { cuerpo: { email, password } })).data.token;
    for (const ruta of [
        '/content-manager/collection-types/api::servicio.servicio',
        '/admin/users',
        '/admin/roles',
        '/admin/api-tokens',
    ])
        assert.equal((await pedir('GET', ruta, { token: t })).estado, 403, ruta);
    assert.equal((await pedir('POST', '/historial/version/1/restaurar', { token: t })).estado, 403);
    assert.equal((await pedir('POST', '/publicar', { token: t })).estado, 403);
    assert.equal((await pedir('GET', '/publicar/estado', { token: t })).estado, 403);
    assert.equal((await pedir('POST', '/publicar/cache', { token: t })).estado, 403);
});

test('el login limita los intentos y no revela si el correo existe (va al final: bloquea la IP unos minutos)', async () => {
    const mala = (email) => pedir('POST', '/admin/login', { cuerpo: { email, password: 'mala' } });
    const a = await mala('noexiste@example.com');
    const b = await mala(ADMIN_EMAIL);
    if (a.estado !== 429 && b.estado !== 429) {
        assert.equal(a.estado, b.estado);
        assert.equal(a.datos?.error?.message, b.datos?.error?.message);
    }
    let limitado = false;
    for (let i = 0; i < 40 && !limitado; i++) limitado = (await mala('noexiste@example.com')).estado === 429;
    assert.ok(limitado, 'el login no se bloquea tras muchos intentos fallidos');
});

test('Redactor edita pero no publica ni borra; Publicador sí publica', async () => {
  const roles = (await bien('GET', '/admin/roles', { token: admin })).data;
  const rolDe = (code) => roles.find((r) => r.code === code);
  const redactor = rolDe('geotrends-redactor');
  const publicador = rolDe('geotrends-publicador');
  assert.ok(redactor && publicador, 'faltan los roles Redactor y Publicador');

  const sesion = async (rol, nombre) => {
    const email = `${nombre}${Date.now()}@example.com`;
    const password = `Aa1${Date.now()}xyz`;
    const { data } = await bien('POST', '/admin/users', { token: admin, cuerpo: { firstname: nombre, email, roles: [rol.id] } });
    creados.usuarios.push(data.id);
    await bien('PUT', `/admin/users/${data.id}`, { token: admin, cuerpo: { password, isActive: true } });
    return (await bien('POST', '/admin/login', { cuerpo: { email, password } })).data.token;
  };
  const tipo = 'api::pregunta.pregunta';
  const ruta = `/content-manager/collection-types/${tipo}`;
  const dato = { grupo: 'general', pregunta: 'Prueba de rol', respuesta: 'Respuesta', orden: 999 };

  const r = await sesion(redactor, 'redactor');
  const creado = await pedir('POST', `${ruta}?locale=es`, { token: r, cuerpo: dato });
  assert.ok(creado.estado < 300, `redactor crea → ${creado.estado} ${creado.texto.slice(0, 200)}`);
  const id = creado.datos.data.documentId;
  assert.ok((await pedir('PUT', `${ruta}/${id}?locale=es`, { token: r, cuerpo: { ...dato, respuesta: 'Otra' } })).estado < 300);
  assert.equal((await pedir('POST', `${ruta}/${id}/actions/publish?locale=es`, { token: r, cuerpo: {} })).estado, 403);
  assert.equal((await pedir('DELETE', `${ruta}/${id}?locale=es`, { token: r })).estado, 403);
  assert.equal((await pedir('POST', '/publicar', { token: r })).estado, 403);
  assert.equal((await pedir('POST', '/publicar/cache', { token: r })).estado, 403);
  assert.equal((await pedir('GET', '/admin/users', { token: r })).estado, 403);

  const p = await sesion(publicador, 'publicador');
  assert.ok((await pedir('POST', `${ruta}/${id}/actions/publish?locale=es`, { token: p, cuerpo: {} })).estado < 300);
  assert.notEqual((await pedir('POST', '/publicar', { token: p })).estado, 403);
  assert.equal((await pedir('GET', '/admin/users', { token: p })).estado, 403);
  assert.ok((await pedir('DELETE', `${ruta}/${id}?locale=es`, { token: p })).estado < 300);
});
