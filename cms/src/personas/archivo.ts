import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { dump, load } from 'js-yaml';
import { hash } from 'bcryptjs';

/** Rol en el CMS: grupo en Authelia, código del rol en Strapi. Si alguien tiene varios, gana el primero. */
export const ROLES = [
  { grupo: 'administrador', codigo: 'strapi-super-admin' },
  { grupo: 'publicador', codigo: 'geotrends-publicador' },
  { grupo: 'redactor', codigo: 'geotrends-redactor' },
];

interface Registro {
  displayname: string;
  password: string;
  email: string;
  groups?: string[] | null;
}
type Registros = Record<string, Registro>;

/** users.yml de Authelia: la única lista de personas. Strapi y Authelia montan la misma carpeta. */
const ARCHIVO = () => process.env.ACCESO_USUARIOS || '/acceso/users.yml';

export const leer = async (): Promise<Registros> => {
  const datos = load(await readFile(ARCHIVO(), 'utf8')) as { users?: Registros } | null;
  if (!datos?.users) throw new Error('users.yml no tiene la lista de personas');
  return datos.users;
};

const escribir = async (users: Registros) => {
  // Se escribe aparte y se renombra: Authelia nunca lee un archivo a medias
  const temporal = `${ARCHIVO()}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(temporal, dump({ users }, { lineWidth: -1 }), { mode: 0o600 });
  await rename(temporal, ARCHIVO());
};

let cola: Promise<unknown> = Promise.resolve();
let version = 0;
let repaso: NodeJS.Timeout | undefined;
/** Sube con cada cambio hecho desde «Personas»: invalida lo que el acceso recuerda de cada persona. */
export const versionLista = () => version;

const tomarTurno = <T>(tarea: () => Promise<T>): Promise<T> => {
  const turno = cola.then(tarea);
  cola = turno.catch(() => {});
  return turno;
};

/** Cambia la lista de a una operación por vez. */
export const cambiar = <T>(cambio: (users: Registros) => T | Promise<T>): Promise<T> => {
  return tomarTurno(async () => {
    const users = await leer();
    const resultado = await cambio(users);
    await escribir(users);
    version += 1;
    // Authelia pasa por alto un cambio que llega pegado a otro: se escribe de nuevo cuando ya está atenta
    clearTimeout(repaso);
    repaso = setTimeout(() => tomarTurno(async () => escribir(await leer())).catch(() => {}), 5000);
    return resultado;
  });
};

/**
 * Nombre interno de la persona (para entrar usa su correo). Lleva un sufijo al azar porque Authelia guarda el teléfono
 * registrado por nombre: quien se quita y se vuelve a invitar empieza de cero, con un teléfono nuevo.
 */
export const nombreInterno = (email: string) =>
  `${email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}-${randomBytes(3).toString('hex')}`;

/** La contraseña inicial es al azar y no la conoce nadie: cada quien pone la suya desde el enlace del correo. */
export const registro = async (displayname: string, email: string, grupo: string): Promise<Registro> => ({
  displayname,
  email,
  password: await hash(randomBytes(32).toString('hex'), 12),
  groups: [grupo],
});

/** Primera instalación: crea la lista con quien administra. Después, todo se hace desde la pantalla «Personas». */
export const crearPrimera = async (): Promise<boolean> => {
  const email = process.env.ACCESO_PRIMER_CORREO?.trim().toLowerCase();
  if (existsSync(ARCHIVO())) return false;
  if (!email) throw new Error('No existe users.yml: define ACCESO_PRIMER_CORREO con el correo de quien administra');
  const nombre = process.env.ACCESO_PRIMER_NOMBRE?.trim() || email;
  await escribir({ [nombreInterno(email)]: await registro(nombre, email, 'administrador') });
  return true;
};
