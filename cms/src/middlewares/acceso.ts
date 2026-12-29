import type { Core } from '@strapi/strapi';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { leer, ROLES, versionLista } from '../personas/archivo';

type Dato = any;

/**
 * Un solo inicio de sesión: la persona entra por Authelia (contraseña y código) y Strapi le abre la sesión.
 * Las personas y su rol están solo en la lista de Authelia (users.yml), que se edita en la pantalla «Personas».
 *
 * Se activa con ACCESO_CMS_SECRETO. Traefik agrega ese secreto a cada petición, después de que Authelia la aprueba:
 * así Strapi sabe que las cabeceras Remote-* no las escribió el navegador ni otro contenedor de la misma red.
 * Sin la variable (desarrollo en localhost), Strapi conserva su propio login.
 */

/** Puertas propias de Strapi que dejan de usarse: entrar con contraseña y gestionar cuentas. */
const CERRADAS = /^\/admin\/(login|register|register-admin|forgot-password|reset-password|users(\/(?!me(\/|$)).*)?)$/;

const COOKIE_SESION = 'strapi_admin_refresh';
const COOKIE_TOKEN = 'jwtToken';
/** Le avisa al panel que no muestre el login de Strapi (cms/src/admin/app.tsx). */
const COOKIE_AVISO = 'acceso_unico';
const VIGENCIA_MS = 60_000;

class SinPermiso extends Error {}

const resumen = (texto: string) => createHash('sha256').update(texto).digest();
const escapar = (texto: string) => texto.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export default (_config: unknown, { strapi }: { strapi: Core.Strapi }) => {
  const secreto = process.env.ACCESO_CMS_SECRETO;
  if (!secreto) return (_ctx: Dato, next: () => Promise<void>) => next();
  if (secreto.length < 32) throw new Error('ACCESO_CMS_SECRETO debe tener al menos 32 caracteres');
  const { ACCESO_URL, ACCESO_CMS_URL } = process.env;
  if (!ACCESO_URL || !ACCESO_CMS_URL) throw new Error('Faltan ACCESO_URL y ACCESO_CMS_URL');
  const salida = `${ACCESO_URL}/logout?rd=${ACCESO_CMS_URL}/admin`;
  const esperado = resumen(secreto);

  const usuarios = () => strapi.db.query('admin::user');
  const sesiones = (): Dato => (strapi as Dato).sessionManager('admin');

  /**
   * Authelia dice quién es; el nombre y el rol se leen de la lista, así un cambio en «Personas» hace efecto en el acto.
   * Crea la cuenta de Strapi la primera vez.
   */
  const sincronizar = async (email: string): Promise<string> => {
    const persona = Object.values(await leer()).find((p) => p.email.toLowerCase() === email);
    if (!persona) throw new SinPermiso('Ya no tienes acceso al CMS.');
    const nombre = persona.displayname.trim();
    const grupos = persona.groups ?? [];
    const codigo = ROLES.find(({ grupo }) => grupos.includes(grupo))?.codigo;
    if (!codigo) throw new SinPermiso('Tu usuario no tiene un rol asignado en el CMS. Pídeselo a quien administra.');
    const rol: Dato = await strapi.db.query('admin::role').findOne({ where: { code: codigo } });
    if (!rol) throw new Error(`No existe el rol ${codigo}`);

    const [firstname, ...resto] = (nombre || email).split(/\s+/);
    const lastname = resto.join(' ');
    const actual: Dato = await usuarios().findOne({ where: { email }, populate: ['roles'] });
    if (!actual) {
      const nuevo: Dato = await (strapi.service('admin::user') as Dato).create({
        email,
        firstname,
        lastname,
        registrationToken: null,
        isActive: true,
        roles: [rol.id],
      });
      strapi.log.info(`Acceso: se creó una cuenta con el rol ${rol.name}`);
      return String(nuevo.id);
    }
    // Desactivar a alguien en Strapi también le cierra el paso. Una invitación sin terminar no cuenta como desactivada.
    if (actual.blocked || (!actual.isActive && !actual.registrationToken))
      throw new SinPermiso('Tu cuenta está desactivada en el CMS.');
    const alDia =
      actual.isActive &&
      actual.firstname === firstname &&
      (actual.lastname ?? '') === lastname &&
      actual.roles.length === 1 &&
      actual.roles[0].id === rol.id;
    if (!alDia)
      await usuarios().update({
        where: { id: actual.id },
        data: { firstname, lastname, isActive: true, registrationToken: null, roles: [rol.id] },
      });
    return String(actual.id);
  };

  // Una sola consulta por persona y minuto; también evita crear dos veces a quien entra con varias peticiones a la vez.
  const recientes = new Map<string, { version: number; hasta: number; id: Promise<string> }>();
  const identificar = (ctx: Dato): Promise<string> => {
    const email = ctx.get('remote-email').trim().toLowerCase();
    if (!email) throw new SinPermiso('Authelia no informó tu correo.');
    const version = versionLista();
    const previo = recientes.get(email);
    if (previo && previo.version === version && previo.hasta > Date.now()) return previo.id;
    const id = (previo?.id.catch(() => '') ?? Promise.resolve('')).then(() => sincronizar(email));
    recientes.set(email, { version, hasta: Date.now() + VIGENCIA_MS, id });
    id.catch(() => recientes.delete(email));
    return id;
  };

  const opcionesCookie = (ctx: Dato) => ({
    path: '/admin',
    sameSite: 'lax',
    secure: ctx.request.secure,
    overwrite: true,
  });

  /** Reutiliza la sesión del navegador si es de la misma persona; si no, abre una nueva. Devuelve el token de acceso. */
  const abrirSesion = async (ctx: Dato, id: string): Promise<string> => {
    const previa = ctx.cookies.get(COOKIE_SESION);
    if (previa) {
      const valida = await sesiones().validateRefreshToken(previa);
      if (valida.isValid && String(valida.userId) === id) {
        const r = await sesiones().generateAccessToken(previa);
        if (r.token) return r.token;
      }
    }
    const { token } = await sesiones().generateRefreshToken(id, randomUUID(), { type: 'session' });
    const r = await sesiones().generateAccessToken(token);
    if (!r.token) throw new Error('Strapi no entregó el token de acceso');
    ctx.cookies.set(COOKIE_SESION, token, { ...opcionesCookie(ctx), httpOnly: true });
    return r.token;
  };

  const rechazar = (ctx: Dato, status: number, mensaje: string) => {
    ctx.status = status;
    ctx.set('Cache-Control', 'no-store');
    if (ctx.method === 'GET' && ctx.get('accept').includes('text/html')) {
      ctx.type = 'html';
      ctx.body = `<!doctype html><html lang="es"><meta charset="utf-8"><title>Sin acceso</title><body style="font:16px system-ui;max-width:32rem;margin:20vh auto;padding:0 1rem"><h1>Sin acceso al CMS</h1><p>${escapar(mensaje)}</p><p><a href="/admin/acceso/salir">Entrar con otro usuario</a></p></body></html>`;
      return;
    }
    ctx.body = {
      data: null,
      error: { status, name: status === 401 ? 'UnauthorizedError' : 'ForbiddenError', message: mensaje, details: {} },
    };
  };

  return async (ctx: Dato, next: () => Promise<void>) => {
    // La API de contenido usa sus propios tokens (la leen los respaldos por la red interna)
    if (ctx.path.startsWith('/api/') || ctx.path === '/_health') return next();

    if (!timingSafeEqual(resumen(ctx.get('x-acceso-secreto')), esperado))
      return rechazar(ctx, 403, 'Al CMS se entra por la dirección pública, con doble factor.');

    const ruta = ctx.path.toLowerCase().replace(/\/+$/, '');

    if (ruta === '/admin/acceso/salir') {
      const previa = ctx.cookies.get(COOKIE_SESION);
      const valida = previa && (await sesiones().validateRefreshToken(previa));
      if (valida?.isValid) await strapi.db.query('admin::session').deleteMany({ where: { sessionId: valida.sessionId } });
      ctx.cookies.set(COOKIE_SESION, '', { ...opcionesCookie(ctx), httpOnly: true, expires: new Date(0) });
      ctx.cookies.set(COOKIE_TOKEN, '', { ...opcionesCookie(ctx), httpOnly: false, signed: false, expires: new Date(0) });
      ctx.set('Cache-Control', 'no-store');
      return ctx.redirect(salida);
    }

    let id: string;
    try {
      id = await identificar(ctx);
    } catch (error) {
      if (error instanceof SinPermiso) return rechazar(ctx, 403, error.message);
      throw error;
    }

    if (ctx.method !== 'GET' && ctx.method !== 'HEAD' && CERRADAS.test(ruta))
      return rechazar(ctx, 403, 'Las personas y sus roles se gestionan en la pantalla «Personas».');

    // Un token de otra cuenta no sirve, aunque sea válido
    const [, token] = ctx.get('authorization').match(/^bearer\s+(\S+)$/i) ?? [];
    if (token) {
      const r = sesiones().validateAccessToken(token);
      if (r.isValid && String(r.payload.userId) !== id) return rechazar(ctx, 401, 'La sesión es de otra persona.');
    }

    if (ruta === '/admin/access-token' && ctx.method === 'POST') {
      ctx.set('Cache-Control', 'no-store');
      ctx.body = { data: { token: await abrirSesion(ctx, id) } };
      return;
    }

    // La contraseña y el correo son los de Authelia: no se cambian en el perfil de Strapi
    if (ruta === '/admin/users/me' && ctx.method === 'PUT') {
      const { email, password } = ctx.request.body ?? {};
      if (password) return rechazar(ctx, 403, 'Tu contraseña se cambia en la pantalla «Personas», en «Mi acceso».');
      if (email !== undefined && String(email).toLowerCase() !== ctx.get('remote-email').trim().toLowerCase())
        return rechazar(ctx, 403, 'El correo no se cambia aquí: pídeselo a quien administra.');
    }

    const esPagina = ctx.method === 'GET' && /^\/admin(\/|$)/.test(ruta) && ctx.get('accept').includes('text/html');
    if (esPagina) {
      ctx.cookies.set(COOKIE_AVISO, '1', { ...opcionesCookie(ctx), httpOnly: false, signed: false });
      // La lee el panel (por eso no es HttpOnly), igual que cuando Strapi guarda su propio token
      ctx.cookies.set(COOKIE_TOKEN, await abrirSesion(ctx, id), {
        ...opcionesCookie(ctx),
        httpOnly: false,
        signed: false,
      });
    }
    return next();
  };
};
