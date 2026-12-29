import type { Core } from '@strapi/strapi';

type Dato = any;

/**
 * Roles del equipo. El administrador técnico usa Super Admin; el resto del equipo, uno de estos dos.
 *  - Redactor: crea y edita contenido y sube archivos. No publica ni borra.
 *  - Publicador: además publica, despublica y borra. Es el único que puede pulsar «Publicar sitio».
 * Parten de los permisos del rol Editor que trae Strapi, así incluyen todos los tipos de contenido y los idiomas.
 */
export const asegurarRoles = async (strapi: Core.Strapi) => {
  const roles: Dato = strapi.service('admin::role');
  const permisos: Dato = strapi.service('admin::permission');

  const base = await roles.findOne({ code: 'strapi-editor' });
  if (!base) return;
  const delEditor: Dato[] = await permisos.findMany({ where: { role: { id: base.id } } });
  const copiar = (filtro: (accion: string) => boolean) =>
    delEditor
      .filter((p) => filtro(p.action))
      .map(({ action, subject, conditions, properties }) => ({ action, subject, conditions, properties }));

  const crear = async (code: string, name: string, description: string, filtro: (accion: string) => boolean) => {
    if (await roles.findOne({ code })) return;
    const rol = await roles.create({ code, name, description });
    await roles.assignPermissions(rol.id, copiar(filtro));
    strapi.log.info(`Rol creado: ${name}`);
  };

  await crear('geotrends-publicador', 'Publicador', 'Edita, publica y borra contenido, y publica el sitio.', () => true);
  await crear(
    'geotrends-redactor',
    'Redactor',
    'Crea y edita contenido y sube archivos. No publica ni borra.',
    (accion) => !/\.(publish|delete)$/.test(accion)
  );
};
