import { useEffect, useState } from 'react';
import type { PanelComponent } from '@strapi/content-manager/strapi-admin';
import { Box, Button, Flex, Loader, Modal, Typography } from '@strapi/design-system';
import { useFetchClient, useNotification } from '@strapi/strapi/admin';

interface Version {
  id: number;
  accion: string;
  autor: string | null;
  createdAt: string;
}

interface Cambio {
  campo: string;
  retirado: boolean;
  version: string;
  actual: string;
}

interface Comparacion extends Version {
  cambios: Cambio[];
  puedeRestaurar: boolean;
}

const ACCIONES: Record<string, string> = {
  previo: 'Estado anterior',
  guardado: 'Guardado',
  publicado: 'Publicado',
  despublicado: 'Despublicado',
  descartado: 'Cambios descartados',
  restaurado: 'Restaurado',
  borrado: 'Borrado',
};

const fecha = (iso: string) => new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });

const Valor = ({ titulo, texto }: { titulo: string; texto: string }) => (
  <Box flex="1 1 0" minWidth={0} padding={3} background="neutral100" hasRadius>
    <Typography variant="sigma" textColor="neutral600">
      {titulo}
    </Typography>
    <Box paddingTop={1} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
      <Typography textColor={texto ? 'neutral800' : 'neutral500'}>{texto || 'Vacío'}</Typography>
    </Box>
  </Box>
);

const Detalle = ({ id, alCerrar }: { id: number; alCerrar: () => void }) => {
  const { get, post } = useFetchClient();
  const { toggleNotification } = useNotification();
  const [datos, setDatos] = useState<Comparacion>();
  const [fallo, setFallo] = useState(false);
  const [restaurando, setRestaurando] = useState(false);

  useEffect(() => {
    let vigente = true;
    get<Comparacion>(`/historial/version/${id}`)
      .then(({ data }) => vigente && setDatos(data))
      .catch(() => vigente && setFallo(true));
    return () => {
      vigente = false;
    };
  }, [get, id]);

  const restaurar = async () => {
    setRestaurando(true);
    try {
      const { data } = await post<{ omitidos: string[] }>(`/historial/version/${id}/restaurar`);
      if (data.omitidos.length) {
        window.alert(`Versión restaurada. Esto ya no existe y no se pudo recuperar:\n\n${data.omitidos.join('\n')}`);
      }
      // El formulario del editor conserva los valores anteriores hasta que se vuelve a cargar.
      window.location.reload();
    } catch {
      setRestaurando(false);
      toggleNotification({ type: 'danger', message: 'No se pudo restaurar esta versión. El contenido sigue igual.' });
    }
  };

  return (
    <Modal.Root open onOpenChange={(abierto: boolean) => !abierto && alCerrar()}>
      <Modal.Content>
        <Modal.Header>
          <Modal.Title>
            {datos ? `${ACCIONES[datos.accion]} · ${fecha(datos.createdAt)}${datos.autor ? ` · ${datos.autor}` : ''}` : 'Versión'}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {fallo && <Typography textColor="danger600">No se pudo cargar esta versión.</Typography>}
          {!datos && !fallo && <Loader small>Cargando</Loader>}
          {datos?.cambios.length === 0 && <Typography>Esta versión es igual al contenido actual.</Typography>}
          <Flex direction="column" alignItems="stretch" gap={5}>
            {datos?.cambios.map((c) => (
              <Box key={c.campo}>
                <Typography variant="delta">{c.campo}</Typography>
                {c.retirado && (
                  <Typography tag="p" variant="pi" textColor="warning700">
                    Este campo ya no existe y no se restaura.
                  </Typography>
                )}
                <Flex gap={3} alignItems="stretch" paddingTop={2}>
                  <Valor titulo="En esta versión" texto={c.version} />
                  <Valor titulo="Ahora" texto={c.actual} />
                </Flex>
              </Box>
            ))}
          </Flex>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="tertiary" onClick={alCerrar}>
            Cerrar
          </Button>
          {datos?.puedeRestaurar && (
            <Flex gap={3}>
              <Typography variant="pi" textColor="neutral600">
                Vuelve como borrador. Se pierde lo que no hayas guardado.
              </Typography>
              <Button onClick={restaurar} loading={restaurando}>
                Restaurar
              </Button>
            </Flex>
          )}
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
};

const Lista = ({ tipo, documento, idioma, marca }: { tipo: string; documento: string; idioma: string; marca: string }) => {
  const { get } = useFetchClient();
  const [versiones, setVersiones] = useState<Version[]>();
  const [pagina, setPagina] = useState(1);
  const [hayMas, setHayMas] = useState(false);
  const [fallo, setFallo] = useState(false);
  const [abierta, setAbierta] = useState<number>();

  useEffect(() => setPagina(1), [marca]);

  useEffect(() => {
    let vigente = true;
    const consulta = new URLSearchParams({ idioma, pagina: String(pagina) });
    get<{ versiones: Version[]; hayMas: boolean }>(`/historial/contenido/${tipo}/${documento}?${consulta}`)
      .then(({ data }) => {
        if (!vigente) return;
        setFallo(false);
        setHayMas(data.hayMas);
        setVersiones((previas) => (pagina === 1 ? data.versiones : [...(previas ?? []), ...data.versiones]));
      })
      .catch(() => vigente && setFallo(true));
    return () => {
      vigente = false;
    };
  }, [get, tipo, documento, idioma, pagina, marca]);

  if (fallo) return <Typography textColor="danger600">No se pudo cargar el historial.</Typography>;
  if (!versiones) return <Loader small>Cargando</Loader>;
  if (!versiones.length) return <Typography textColor="neutral600">Aparecerá aquí desde el próximo cambio.</Typography>;

  return (
    <Flex direction="column" alignItems="stretch" gap={1} width="100%">
      <Box style={{ maxHeight: '32rem', overflowY: 'auto' }}>
        {versiones.map((v) => (
          <Box
            key={v.id}
            tag="button"
            type="button"
            onClick={() => setAbierta(v.id)}
            width="100%"
            paddingTop={2}
            paddingBottom={2}
            borderColor="neutral150"
            borderStyle="solid"
            borderWidth="0 0 1px 0"
            style={{ textAlign: 'left', cursor: 'pointer' }}
          >
            <Typography tag="span" fontWeight="semiBold" textColor="primary600">
              {ACCIONES[v.accion] ?? v.accion}
            </Typography>
            <br />
            <Typography tag="span" variant="pi" textColor="neutral600">
              {fecha(v.createdAt)}
              {v.autor ? ` · ${v.autor}` : ''}
            </Typography>
          </Box>
        ))}
      </Box>
      {hayMas && (
        <Button variant="tertiary" onClick={() => setPagina((p) => p + 1)}>
          Ver más
        </Button>
      )}
      {abierta !== undefined && <Detalle id={abierta} alCerrar={() => setAbierta(undefined)} />}
    </Flex>
  );
};

export const PanelHistorial: PanelComponent = ({ model, documentId, document }) => {
  if (!model.startsWith('api::') || !documentId || !document) return null;
  const idioma = String(document.locale ?? '');
  return {
    title: 'Historial',
    content: (
      <Lista
        key={`${documentId}-${idioma}`}
        tipo={model}
        documento={documentId}
        idioma={idioma}
        marca={`${document.updatedAt}-${document.publishedAt}-${document.status}`}
      />
    ),
  };
};
