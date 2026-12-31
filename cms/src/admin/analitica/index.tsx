import { useEffect, useState } from 'react';
import { Alert, Box, Flex, Grid, Loader, Main, SingleSelect, SingleSelectOption, Typography } from '@strapi/design-system';
import { Layouts, useFetchClient } from '@strapi/strapi/admin';
import {
  nombreDeFecha,
  nombreDePagina,
  nombreDePais,
  numero,
  PERIODOS,
  type Cifra,
  type Periodo,
  type Respuesta,
  type Resumen,
} from './datos';
import { Grafica } from './grafica';
import { Lista, Tarjeta } from './lista';

const CIFRAS = [
  { clave: 'visitantes', nombre: 'Visitantes', detalle: 'Personas distintas' },
  { clave: 'visitas', nombre: 'Visitas', detalle: 'Veces que entraron' },
  { clave: 'paginasVistas', nombre: 'Páginas vistas', detalle: 'En todas las visitas' },
  { clave: 'contactos', nombre: 'Contactos', detalle: 'WhatsApp, llamada, correo y formulario' },
] as const;

const AVISOS = {
  apagada: 'La analítica no está activada en este entorno.',
  'sin-servicio': 'No se pudieron consultar los datos. El sitio sigue funcionando; intenta de nuevo en unos minutos.',
};

/** «+25 %» frente al periodo anterior. Sin datos previos no hay con qué comparar. */
const cambio = ({ actual, anterior }: Cifra) => {
  if (!anterior) return 'Sin datos del periodo anterior';
  const porcentaje = Math.round(((actual - anterior) / anterior) * 100);
  if (!porcentaje) return 'Igual que antes';
  return `${porcentaje > 0 ? '▲ +' : '▼ −'}${numero(Math.abs(porcentaje))} %`;
};

const colorDelCambio = ({ actual, anterior }: Cifra) => {
  if (!anterior || actual === anterior) return 'neutral600';
  return actual > anterior ? 'success600' : 'danger600';
};

const Tablero = ({ datos, periodo }: { datos: Resumen; periodo: Periodo }) => {
  const { anterior } = PERIODOS.find((p) => p.id === periodo)!;
  const enTabla = [...datos.serie].reverse();
  return (
    <Flex direction="column" alignItems="stretch" gap={5}>
      {CIFRAS.some(({ clave }) => datos.cifras[clave].anterior > 0) && (
        <Typography variant="pi" textColor="neutral600">
          Los porcentajes comparan con {anterior}.
        </Typography>
      )}
      <Grid.Root gap={5}>
        {CIFRAS.map(({ clave, nombre, detalle }) => (
          <Grid.Item key={clave} col={3} s={6} xs={12} alignItems="stretch" direction="column">
            <Box background="neutral0" padding={6} hasRadius shadow="filterShadow" height="100%">
              <Typography fontWeight="bold" tag="h2">
                {nombre}
              </Typography>
              <Typography variant="pi" textColor="neutral600" tag="p">
                {detalle}
              </Typography>
              <Typography variant="alpha" tag="p">
                {numero(datos.cifras[clave].actual)}
              </Typography>
              <Typography variant="pi" textColor={colorDelCambio(datos.cifras[clave])}>
                {cambio(datos.cifras[clave])}
              </Typography>
            </Box>
          </Grid.Item>
        ))}
      </Grid.Root>
      <Tarjeta titulo={periodo === '12m' ? 'Visitantes por mes' : 'Visitantes por día'} nota="Personas distintas en cada fecha">
        <Grafica serie={datos.serie} periodo={periodo} />
        <details style={{ marginTop: 12 }}>
          <Typography tag="summary" variant="pi" textColor="neutral600" style={{ cursor: 'pointer' }}>
            Ver como tabla
          </Typography>
          <Box tag="table" marginTop={3}>
            <thead>
              <tr>
                {['Fecha', 'Visitantes'].map((t) => (
                  <Typography key={t} tag="th" variant="pi" fontWeight="bold" style={{ textAlign: 'left', paddingRight: 24 }}>
                    {t}
                  </Typography>
                ))}
              </tr>
            </thead>
            <tbody>
              {enTabla.map((p) => (
                <tr key={p.fecha}>
                  <Typography tag="td" variant="pi" style={{ paddingRight: 24 }}>
                    {nombreDeFecha(p.fecha, periodo, true)}
                  </Typography>
                  <Typography tag="td" variant="pi">
                    {numero(p.valor)}
                  </Typography>
                </tr>
              ))}
            </tbody>
          </Box>
        </details>
      </Tarjeta>
      <Grid.Root gap={5}>
        {[
          <Lista
            titulo="Lo más pulsado"
            nota="Veces que se hizo clic en botones, enlaces e imágenes"
            renglones={datos.clics.map((c) => ({
              clave: [c.tipo, c.nombre, c.seccion, c.pagina].join('|'),
              nombre: c.nombre,
              detalle: [c.tipo, c.seccion, c.pagina && nombreDePagina(c.pagina)].filter(Boolean).join(' · '),
              valor: c.valor,
            }))}
          />,
          <Lista
            titulo="Páginas"
            nota="Personas que vieron cada página"
            renglones={datos.paginas.map((p) => ({ clave: p.nombre, nombre: nombreDePagina(p.nombre), valor: p.valor }))}
          />,
          <Lista
            titulo="Países"
            nota="Visitantes, según su conexión"
            renglones={datos.paises.map((p) => ({ clave: p.nombre, nombre: nombreDePais(p.nombre), valor: p.valor }))}
          />,
          <Lista
            titulo="Ciudades"
            nota="Visitantes. Es aproximada, sobre todo con datos móviles"
            renglones={datos.ciudades.map((c) => ({
              clave: `${c.nombre}|${c.pais}`,
              nombre: c.nombre,
              detalle: nombreDePais(c.pais),
              valor: c.valor,
            }))}
          />,
          <Lista
            titulo="De dónde llegan"
            nota="Visitantes por sitio de procedencia"
            renglones={datos.procedencia.map((p) => ({
              clave: p.nombre,
              nombre: p.nombre === 'directa' ? 'Entrada directa' : p.nombre,
              valor: p.valor,
            }))}
          />,
        ].map((contenido) => (
          <Grid.Item key={contenido.props.titulo} col={6} s={12} xs={12} alignItems="stretch" direction="column">
            {contenido}
          </Grid.Item>
        ))}
      </Grid.Root>
    </Flex>
  );
};

export const PaginaAnalitica = () => {
  const { get } = useFetchClient();
  const [periodo, setPeriodo] = useState<Periodo>('30d');
  // El periodo viaja con los datos: mientras llegan los nuevos se siguen viendo los anteriores, bien rotulados
  const [vista, setVista] = useState<{ datos: Respuesta; periodo: Periodo } | null>(null);

  useEffect(() => {
    let vigente = true;
    get(`/analitica?periodo=${periodo}`)
      .then(({ data }) => data as Respuesta)
      .catch((): Respuesta => ({ estado: 'sin-servicio' }))
      .then((datos) => vigente && setVista({ datos, periodo }));
    return () => {
      vigente = false;
    };
  }, [get, periodo]);

  return (
    <Main>
      <Layouts.Header title="Analítica" subtitle="Visitas al sitio web. Solo cuenta a quienes aceptan las cookies." />
      <Layouts.Content>
        <Flex direction="column" alignItems="stretch" gap={5}>
          <Box width="220px">
            <SingleSelect aria-label="Periodo" value={periodo} onChange={(v) => setPeriodo(v as Periodo)}>
              {PERIODOS.map((p) => (
                <SingleSelectOption key={p.id} value={p.id}>
                  {p.nombre}
                </SingleSelectOption>
              ))}
            </SingleSelect>
          </Box>
          {!vista && <Loader>Cargando…</Loader>}
          {vista && vista.datos.estado !== 'lista' && (
            <Alert variant="default" title="Sin datos" closeLabel="Cerrar" onClose={() => {}}>
              {AVISOS[vista.datos.estado]}
            </Alert>
          )}
          {vista?.datos.estado === 'lista' && (
            <div aria-busy={vista.periodo !== periodo} style={{ opacity: vista.periodo === periodo ? 1 : 0.5 }}>
              <Tablero datos={vista.datos} periodo={vista.periodo} />
            </div>
          )}
        </Flex>
      </Layouts.Content>
    </Main>
  );
};
