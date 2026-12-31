// Prueba el historial contra un Strapi real con la base VACÍA: crea el primer administrador.
// Uso y entorno desechable: docs/v2/DOCKER.md
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';

const { CMS_URL, COMPOSE_PROJECT } = process.env;
assert.ok(CMS_URL && COMPOSE_PROJECT, 'Faltan CMS_URL y COMPOSE_PROJECT');

const TIPO = 'api::articulo.articulo';
const COLECCION = `/content-manager/collection-types/${TIPO}`;
const clave = () => `Aa1${randomBytes(12).toString('hex')}`;
let admin;

const pedir = async (metodo, ruta, { token = admin, cuerpo } = {}) => {
  const esFormulario = cuerpo instanceof FormData;
  const r = await fetch(CMS_URL + ruta, {
    method: metodo,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cuerpo && !esFormulario ? { 'Content-Type': 'application/json' } : {}),
    },
    body: esFormulario ? cuerpo : cuerpo && JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  let datos = texto;
  try {
    datos = JSON.parse(texto);
  } catch {}
  return { estado: r.status, datos };
};

const bien = async (...args) => {
  const r = await pedir(...args);
  assert.ok(r.estado < 300, `${args[0]} ${args[1]} → ${r.estado} ${JSON.stringify(r.datos)}`);
  return r.datos;
};

const sql = (consulta) =>
  execFileSync(
    'docker',
    ['compose', '-p', COMPOSE_PROJECT, 'exec', '-T', 'postgres', 'sh', '-c', 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "$1"', 'sh', consulta],
    { encoding: 'utf8' }
  ).trim();

const subir = async (nombre) => {
  const cuerpo = new FormData();
  const ruta = new URL('../../public/img_video/blog/tendencia.webp', import.meta.url);
  cuerpo.append('files', new Blob([readFileSync(ruta)], { type: 'image/webp' }), nombre);
  return (await bien('POST', '/upload', { cuerpo }))[0];
};

const parrafo = (text) => [{ type: 'paragraph', children: [{ type: 'text', text }] }];
let n = 0;
const articulo = (portada, titulo = 'Uno') => ({
  titulo,
  slug: `articulo-${++n}`,
  resumen: 'Resumen',
  fecha: '2026-01-15',
  portada: portada.id,
  cuerpo: [
    { __component: 'contenido.texto', titulo: 'Sección', texto: parrafo('Hola') },
    { __component: 'contenido.imagen', imagen: portada.id, alternativo: 'Mapa' },
  ],
});

const crear = async (datos, idioma = 'es') => (await bien('POST', `${COLECCION}?locale=${idioma}`, { cuerpo: datos })).data;
const leer = async (id, idioma = 'es') => (await bien('GET', `${COLECCION}/${id}?locale=${idioma}`)).data;
const guardar = (id, datos, idioma = 'es') => bien('PUT', `${COLECCION}/${id}?locale=${idioma}`, { cuerpo: datos });
const historial = async (id, idioma = 'es') =>
  (await bien('GET', `/historial/contenido/${TIPO}/${id}?idioma=${idioma}`)).versiones;
const acciones = async (id, idioma) => (await historial(id, idioma)).map((v) => v.accion);
const restaurar = (id) => bien('POST', `/historial/version/${id}/restaurar`);

before(async () => {
  // Con la base vacía crea el primer administrador; si ya existe (ADMIN_EMAIL y ADMIN_PASSWORD), inicia sesión con él.
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  const cuerpo = { firstname: 'Prueba', lastname: 'Admin', email: ADMIN_EMAIL || 'admin@example.com', password: ADMIN_PASSWORD || clave() };
  const registro = await pedir('POST', '/admin/register-admin', { token: null, cuerpo });
  if (registro.estado < 300) return void (admin = registro.datos.data.token);
  assert.ok(ADMIN_EMAIL && ADMIN_PASSWORD, 'La base no está vacía: indica ADMIN_EMAIL y ADMIN_PASSWORD');
  admin = (await bien('POST', '/admin/login', { token: null, cuerpo: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } })).data.token;
});

test('la imagen subida se ve sin credenciales', async () => {
  const foto = await subir('publica.webp');
  assert.equal((await fetch(foto.url)).status, 200);
});

test('guarda autor y versión en cada cambio, sin repetir si nada cambió', async () => {
  const doc = await crear(articulo(await subir('a.webp')));
  await guardar(doc.documentId, { titulo: 'Dos' });
  await guardar(doc.documentId, { titulo: 'Dos' });
  const versiones = await historial(doc.documentId);
  assert.deepEqual(versiones.map((v) => v.accion), ['guardado', 'guardado']);
  assert.equal(versiones[0].autor, 'Prueba Admin');
});

test('publicar con cambios deja una sola versión, y restaurar no publica', async () => {
  const doc = await crear(articulo(await subir('b.webp')));
  const id = doc.documentId;
  await bien('POST', `${COLECCION}/${id}/actions/publish?locale=es`, { cuerpo: { titulo: 'Publicado' } });
  assert.deepEqual(await acciones(id), ['publicado', 'guardado']);

  await restaurar((await historial(id))[1].id);
  assert.equal((await leer(id)).titulo, 'Uno');
  assert.equal((await bien('GET', `${COLECCION}/${id}?locale=es&status=published`)).data.titulo, 'Publicado');
  assert.deepEqual(await acciones(id), ['restaurado', 'publicado', 'guardado']);

  await bien('POST', `${COLECCION}/${id}/actions/discard?locale=es`, { cuerpo: {} });
  assert.equal((await leer(id)).titulo, 'Publicado');
  await bien('POST', `${COLECCION}/${id}/actions/unpublish?locale=es`, { cuerpo: {} });
  assert.deepEqual((await acciones(id)).slice(0, 2), ['despublicado', 'descartado']);
});

test('restaura secciones, imágenes y relaciones', async () => {
  const foto = await subir('c.webp');
  const otro = await crear(articulo(foto, 'Relacionado'));
  const doc = await crear({ ...articulo(foto), relacionados: { connect: [{ documentId: otro.documentId, locale: 'es' }] } });
  const id = doc.documentId;
  const [original] = await historial(id);
  const nueva = await subir('d.webp');
  await guardar(id, {
    portada: nueva.id,
    cuerpo: [{ __component: 'contenido.destacado', texto: 'Solo esto' }],
    relacionados: { disconnect: [{ documentId: otro.documentId, locale: 'es' }] },
  });

  const { cambios } = await bien('GET', `/historial/version/${original.id}`);
  // Los campos se nombran como en el editor
  assert.deepEqual(cambios.map((c) => c.campo).sort(), ['Artículos relacionados', 'Contenido del artículo', 'Imagen de portada']);
  assert.match(cambios.find((c) => c.campo === 'Contenido del artículo').version, /Hola/);

  assert.deepEqual((await restaurar(original.id)).omitidos, []);
  const ahora = await leer(id);
  assert.equal(ahora.portada.id, foto.id);
  assert.deepEqual(ahora.cuerpo.map((c) => c.__component), ['contenido.texto', 'contenido.imagen']);
  assert.equal(ahora.cuerpo[1].imagen.id, foto.id);
  assert.deepEqual((await bien('GET', `/historial/version/${original.id}`)).cambios, []);
});

test('cada idioma tiene su historial', async () => {
  const foto = await subir('e.webp');
  const { documentId: id } = await crear(articulo(foto));
  await guardar(id, articulo(foto, 'One'), 'en');
  await guardar(id, { titulo: 'Two' }, 'en');
  const ingles = await historial(id, 'en');
  await restaurar(ingles.at(-1).id);
  assert.equal((await leer(id, 'en')).titulo, 'One');
  assert.equal((await leer(id)).titulo, 'Uno');
});

test('una versión con campos viejos o imágenes borradas se restaura sin romper nada', async () => {
  const foto = await subir('f.webp');
  const { documentId: id } = await crear(articulo(foto));
  const [vieja] = await historial(id);
  const contenido = {
    titulo: 'Antiguo',
    resumen: 123,
    subtitulo: 'ya no existe',
    portada: { id: 999999, nombre: 'borrada.webp', url: '/x' },
    cuerpo: [{ __component: 'contenido.eliminado', a: 1 }, { __component: 'contenido.destacado', texto: 'Queda' }],
  };
  sql(`update historial_versiones set contenido = '${JSON.stringify(contenido)}' where id = ${Number(vieja.id)}`);

  const { cambios } = await bien('GET', `/historial/version/${vieja.id}`);
  assert.ok(cambios.find((c) => c.campo === 'subtitulo').retirado);
  const { omitidos } = await restaurar(vieja.id);
  assert.equal(omitidos.length, 4, omitidos.join(', '));
  const ahora = await leer(id);
  assert.equal(ahora.titulo, 'Antiguo');
  assert.equal(ahora.resumen, 'Resumen');
  assert.deepEqual(ahora.cuerpo.map((c) => c.texto), ['Queda']);
});

test('borrar conserva la última versión', async () => {
  const { documentId: id } = await crear(articulo(await subir('g.webp')));
  await bien('DELETE', `${COLECCION}/${id}?locale=es`);
  assert.equal(sql(`select accion from historial_versiones where documento = '${id}' order by id desc limit 1`), 'borrado');
});

test('el historial está cerrado a quien no tiene permiso', async () => {
  const { documentId: id } = await crear(articulo(await subir('h.webp')));
  const ruta = `/historial/contenido/${TIPO}/${id}?idioma=es`;
  const [version] = await historial(id);
  assert.equal((await pedir('GET', ruta, { token: null })).estado, 401);
  assert.ok([403, 404].includes((await pedir('GET', '/api/versiones', { token: null })).estado));

  const rol = (await bien('POST', '/admin/roles', { cuerpo: { name: `Lector ${Date.now()}`, description: '' } })).data;
  const permiso = (action) => ({
    action,
    subject: TIPO,
    conditions: [],
    properties: { fields: ['titulo', 'slug'], locales: ['es'] },
  });
  const sesion = async () => {
    const email = `lector${Date.now()}@example.com`;
    const password = clave();
    const { data } = await bien('POST', '/admin/users', { cuerpo: { firstname: 'Lector', email, roles: [rol.id] } });
    await bien('PUT', `/admin/users/${data.id}`, { cuerpo: { password, isActive: true } });
    return (await bien('POST', '/admin/login', { token: null, cuerpo: { email, password } })).data.token;
  };

  const token = await sesion();
  assert.equal((await pedir('GET', ruta, { token })).estado, 403);

  await bien('PUT', `/admin/roles/${rol.id}/permissions`, {
    cuerpo: { permissions: [permiso('plugin::content-manager.explorer.read')] },
  });
  assert.equal((await pedir('GET', ruta, { token })).estado, 200);
  assert.equal((await pedir('POST', `/historial/version/${version.id}/restaurar`, { token })).estado, 403);

  // Ni siquiera el administrador edita las versiones desde el gestor de contenido.
  const directo = await pedir('DELETE', `/content-manager/collection-types/api::historial.version/${version.id}`);
  assert.ok(directo.estado >= 400, `borrar una versión respondió ${directo.estado}`);
});
