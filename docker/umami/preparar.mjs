// Deja Umami listo tras arrancar: cambia la clave de fábrica (admin/umami) y registra el sitio.
// Se puede repetir sin efecto: si ya está listo, no cambia nada.
const CLAVE_DE_FABRICA = 'umami';
const { UMAMI_URL, UMAMI_CLAVE, UMAMI_SITIO_ID, SITIO_HOST } = process.env;

const pedir = async (ruta, { token, cuerpo } = {}) => {
    const r = await fetch(`${UMAMI_URL}${ruta}`, {
        method: cuerpo ? 'POST' : 'GET',
        headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: cuerpo && JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(10000),
    });
    return { ok: r.ok, estado: r.status, datos: await r.json().catch(() => null) };
};

const exigir = async (accion, peticion) => {
    const r = await peticion;
    if (!r.ok) throw new Error(`${accion}: Umami respondió ${r.estado}`);
    return r.datos;
};

const entrar = (password) => pedir('/api/auth/login', { cuerpo: { username: 'admin', password } });

const cambiarClaveDeFabrica = async () => {
    const { token } = await exigir('La clave no es UMAMI_CLAVE ni la de fábrica', entrar(CLAVE_DE_FABRICA));
    const cuerpo = { currentPassword: CLAVE_DE_FABRICA, newPassword: UMAMI_CLAVE };
    await exigir('Cambiar la clave', pedir('/api/me/password', { token, cuerpo }));
    console.log('Clave de fábrica cambiada');
};

const registrarSitio = async (token) => {
    const { data: sitios } = await exigir('Listar los sitios', pedir('/api/websites', { token }));
    if (sitios.some((s) => s.id === UMAMI_SITIO_ID)) return;
    const cuerpo = { id: UMAMI_SITIO_ID, name: 'Geotrends', domain: SITIO_HOST };
    await exigir('Registrar el sitio', pedir('/api/websites', { token, cuerpo }));
    console.log('Sitio registrado');
};

if (!UMAMI_CLAVE || UMAMI_CLAVE.length < 16) throw new Error('UMAMI_CLAVE debe tener al menos 16 caracteres');
if (!(await entrar(UMAMI_CLAVE)).ok) await cambiarClaveDeFabrica();
const { token } = await exigir('Entrar', entrar(UMAMI_CLAVE));
await registrarSitio(token);
console.log('Analítica lista');
