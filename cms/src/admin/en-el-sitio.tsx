import { Flex, LinkButton, Typography } from '@strapi/design-system';
import { Link } from 'react-router-dom';
import type { PanelComponent } from '@strapi/content-manager/strapi-admin';

/** En cada entrada: «Publicar» no cambia la web; falta el segundo paso. */
export const PanelEnElSitio: PanelComponent = () => ({
  title: 'En el sitio web',
  content: (
    <Flex direction="column" alignItems="stretch" gap={3} width="100%">
      <Typography variant="pi" textColor="neutral600">
        «Publicar» guarda el cambio en el CMS. La web cambia cuando además se pulsa «Publicar sitio».
      </Typography>
      <LinkButton variant="secondary" tag={Link} to="/publicar-sitio">
        Ir a Publicar sitio
      </LinkButton>
    </Flex>
  ),
});
