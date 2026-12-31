import type { Core } from '@strapi/strapi';

type Dato = any;

/**
 * Roles del equipo. El administrador técnico usa Administrador (el Super Admin de Strapi); el resto del equipo, uno de estos dos.
 *  - Redactor: crea y edita contenido y sube archivos. No publica ni borra.
 *  - Publicador: además publica, despublica y borra. Es el único que puede pulsar «Publicar sitio».
 * Parten de los permisos del rol Editor que trae Strapi, así incluyen todos los tipos de contenido y los idiomas.
 */
export const asegurarRoles = async (strapi: Core.Strapi) => {
  const roles: Dato = strapi.service('admin::role');
  const permisos: Dato = strapi.service('admin::permission');

  // El mismo nombre que en la pantalla «Personas»
  const total = await roles.findOne({ code: 'strapi-super-admin' });
  if (total && total.name !== 'Administrador')
    await strapi.db.query('admin::role').update({
      where: { id: total.id },
      data: { name: 'Administrador', description: 'Todo, incluidas las personas y la configuración.' },
    });
  for (const code of ['strapi-editor', 'strapi-author']) {
    const deFabrica = await roles.findOne({ code });
    const description = 'Rol de fábrica de Strapi: no se usa. Asigna Redactor o Publicador.';
    if (deFabrica && deFabrica.description !== description)
      await strapi.db.query('admin::role').update({ where: { id: deFabrica.id }, data: { description } });
  }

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
