import type { Core } from '@strapi/strapi';
import { cambiar, leer, nombreInterno, registro, ROLES } from './archivo';

type Dato = any;

const CORREO = /^[^\s@<>"',;:()[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Lo que la persona puede corregir; se muestra tal cual en el panel. */
class Invalido extends Error {}

/** «Personas»: quién entra al CMS y con qué rol. Solo para administradores; escribe en la lista de Authelia. */
export const rutasPersonas = (strapi: Core.Strapi) => {
  const activo = () => Boolean(process.env.ACCESO_CMS_SECRETO);
  const administra = (ctx: Dato) => ctx.state.user.roles.some((r: Dato) => r.code === 'strapi-super-admin');
  const mismo = (ctx: Dato, email: string) => email.toLowerCase() === ctx.state.user.email.toLowerCase();

  const validarRol = (rol: unknown) => {
    if (!ROLES.some((r) => r.grupo === rol)) throw new Invalido('Elige un rol');
    return rol as string;
  };
  const buscar = (users: Dato, usuario: string) => {
    if (!Object.hasOwn(users, usuario)) throw new Invalido('Esa persona ya no está en la lista');
    return users[usuario];
  };

  /** Authelia manda el correo con el enlace para poner la contraseña. */
  const enviarEnlace = async (usuario: string) => {
    const publica = new URL(process.env.ACCESO_URL!);
    const r = await fetch(`${process.env.ACCESO_INTERNO || 'http://authelia:9091'}/api/reset-password/identity/start`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'x-forwarded-proto': 'https',
        'x-forwarded-host': publica.host,
      },
      body: JSON.stringify({ username: usuario }),
      signal: AbortSignal.timeout(20000),
    });
    const cuerpo: Dato = await r.json().catch(() => null);
    if (!r.ok || cuerpo?.status !== 'OK') throw new Error(`Authelia respondió ${r.status}`);
  };
  const intentarEnlace = async (usuario: string) => {
    try {
      await enviarEnlace(usuario);
      return true;
    } catch (e) {
      strapi.log.error(`Personas: no se pudo enviar el correo de acceso (${(e as Error).message})`);
      return false;
    }
  };

  const listar = async (ctx: Dato) => {
    const puede = administra(ctx);
    ctx.body = { activo: activo(), administra: puede, cuenta: `${process.env.ACCESO_URL ?? ''}/settings/security`, personas: [] };
    if (!activo() || !puede) return;
    ctx.body.personas = Object.entries(await leer())
      .map(([usuario, p]) => ({
        usuario,
        nombre: p.displayname,
        correo: p.email,
        rol: ROLES.find((r) => p.groups?.includes(r.grupo))?.grupo ?? null,
        soyYo: mismo(ctx, p.email),
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  };

  const invitar = async (ctx: Dato) => {
    const cuerpo = ctx.request.body ?? {};
    const nombre = String(cuerpo.nombre ?? '').trim();
    const correo = String(cuerpo.correo ?? '').trim().toLowerCase();
    if (!nombre || nombre.length > 80 || /[\p{C}<>]/u.test(nombre)) throw new Invalido('Escribe el nombre y el apellido');
    if (correo.length > 120 || !CORREO.test(correo)) throw new Invalido('Escribe un correo válido');
    const nuevo = await registro(nombre, correo, validarRol(cuerpo.rol));
    const usuario = nombreInterno(correo);
    await cambiar((users) => {
      if (Object.values(users).some((p) => p.email.toLowerCase() === correo))
        throw new Invalido('Ya hay una persona con ese correo');
      users[usuario] = nuevo;
    });
    // Authelia tarda un momento en ver el cambio del archivo
    await esperar(3000);
    ctx.body = { correoEnviado: await intentarEnlace(usuario) };
  };

  const cambiarRol = async (ctx: Dato) => {
    const rol = validarRol(ctx.request.body?.rol);
    await cambiar((users) => {
      const p = buscar(users, ctx.params.usuario);
      if (mismo(ctx, p.email)) throw new Invalido('No puedes cambiar tu propio rol: pídeselo a otra persona que administre');
      p.groups = [rol];
    });
    ctx.body = { ok: true };
  };

  const quitar = async (ctx: Dato) => {
    const correo = await cambiar((users) => {
      const p = buscar(users, ctx.params.usuario);
      if (mismo(ctx, p.email)) throw new Invalido('No puedes quitarte a ti: pídeselo a otra persona que administre');
      delete users[ctx.params.usuario];
      return p.email.toLowerCase();
    });
    const cuenta: Dato = await strapi.db.query('admin::user').findOne({ where: { email: correo } });
    if (cuenta) await strapi.db.query('admin::session').deleteMany({ where: { userId: String(cuenta.id) } });
    ctx.body = { ok: true };
  };

  const reenviar = async (ctx: Dato) => {
    buscar(await leer(), ctx.params.usuario);
    ctx.body = { correoEnviado: await intentarEnlace(ctx.params.usuario) };
  };

  const protegido = (handler: (ctx: Dato) => Promise<unknown>) => async (ctx: Dato) => {
    if (!administra(ctx)) return ctx.forbidden();
    if (!activo()) return ctx.badRequest('En este entorno no está activo el acceso con Authelia');
    try {
      await handler(ctx);
    } catch (e) {
      if (e instanceof Invalido) return ctx.badRequest(e.message);
      throw e;
    }
  };
  const ruta = (method: string, path: string, handler: (ctx: Dato) => Promise<unknown>) => ({
    method,
    path,
    handler,
    config: { policies: ['admin::isAuthenticatedAdmin'] },
    info: { pluginName: 'admin' },
  });

  strapi.server.routes({
    type: 'admin',
    prefix: '/personas',
    routes: [
      ruta('GET', '/', listar),
      ruta('POST', '/', protegido(invitar)),
      ruta('PUT', '/:usuario', protegido(cambiarRol)),
      ruta('DELETE', '/:usuario', protegido(quitar)),
      ruta('POST', '/:usuario/enlace', protegido(reenviar)),
    ],
  } as Dato);
};
