import { Box, Flex, Typography } from '@strapi/design-system';
import { numero } from './datos';

export interface Renglon {
  clave: string;
  nombre: string;
  detalle?: string;
  valor: number;
}

/** Tarjeta con título, usada por la gráfica y las listas. */
export const Tarjeta = ({ titulo, nota, children }: { titulo: string; nota: string; children: React.ReactNode }) => (
  <Box background="neutral0" padding={6} hasRadius shadow="filterShadow" height="100%" tag="section" aria-label={titulo}>
    <Box paddingBottom={4}>
      <Typography variant="delta" tag="h2">
        {titulo}
      </Typography>
      <Typography variant="pi" textColor="neutral600">
        {nota}
      </Typography>
    </Box>
    {children}
  </Box>
);

/** Lista de mayor a menor: cada renglón con su barra, proporcional al primero. */
export const Lista = ({ titulo, nota, renglones }: { titulo: string; nota: string; renglones: Renglon[] }) => {
  const mayor = Math.max(...renglones.map((r) => r.valor), 1);
  return (
    <Tarjeta titulo={titulo} nota={nota}>
      {!renglones.length && <Typography textColor="neutral600">Todavía no hay datos en este periodo.</Typography>}
      <Flex tag="ol" direction="column" alignItems="stretch" gap={3}>
        {renglones.map((r) => (
          <li key={r.clave}>
            <Flex justifyContent="space-between" alignItems="baseline" gap={4}>
              <Box style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                <Typography>{r.nombre}</Typography>
                {r.detalle && (
                  <Typography variant="pi" textColor="neutral600" tag="p">
                    {r.detalle}
                  </Typography>
                )}
              </Box>
              <Typography fontWeight="bold" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {numero(r.valor)}
              </Typography>
            </Flex>
            <Box
              background="primary600"
              marginTop={1}
              height="6px"
              aria-hidden
              style={{ width: `${(r.valor / mayor) * 100}%`, minWidth: 4, borderRadius: '0 4px 4px 0' }}
            />
          </li>
        ))}
      </Flex>
    </Tarjeta>
  );
};
