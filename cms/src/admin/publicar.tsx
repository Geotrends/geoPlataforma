import { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Checkbox, Flex, Main, Typography } from '@strapi/design-system';
import { Layouts, useFetchClient, useNotification } from '@strapi/strapi/admin';

interface Resultado {
  inicio: string;
  fin?: string;
  usuario: string;
  ok: boolean;
  paso: string;
  mensaje: string;
}
interface Estado {
  fase: 'libre' | 'respaldando' | 'construyendo' | 'sin-servicio';
  pendiente?: boolean;
  ultimo: Resultado | null;
  avisos: { tipo: string; titulo: string; falta: string }[];
  error?: string;
  urlPrevia?: string | null;
  sitio?: { builtAt?: string } | null;
  pendientes?: { tipo: string; titulo: string; accion: string; autor: string | null }[] | null;
  cache?: { activa: boolean; desde?: string; usuario?: string };
}

const FASES: Record<string, string> = {
  respaldando: 'Guardando una copia del contenido…',
  construyendo: 'Construyendo el sitio nuevo…',
};
const ACCION: Record<string, string> = { publicado: 'publicado', despublicado: 'retirado', borrado: 'borrado' };
const IDIOMA: Record<string, string> = { es: 'español', en: 'inglés' };
const fecha = (iso: string) => new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });

export const PaginaPublicar = () => {
  const { get, post } = useFetchClient();
  const { toggleNotification } = useNotification();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [cambiandoCache, setCambiandoCache] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setEstado((await get('/publicar/estado')).data);
    } catch {
      setEstado({ fase: 'sin-servicio', ultimo: null, avisos: [], error: 'No se pudo consultar el estado' });
    }
  }, [get]);

  useEffect(() => {
    cargar();
    const t = setInterval(cargar, 5000);
    return () => clearInterval(t);
  }, [cargar]);

  const publicar = async () => {
    setEnviando(true);
    try {
      await post('/publicar', {});
      toggleNotification({ type: 'success', message: 'Publicación iniciada. En unos segundos estará en línea.' });
      await cargar();
    } catch {
      toggleNotification({ type: 'danger', message: 'No se pudo iniciar la publicación' });
    } finally {
      setEnviando(false);
    }
  };

  const actualizarPrevia = async () => {
    try {
      await post('/publicar/previa', {});
      toggleNotification({ type: 'success', message: 'Actualizando la vista previa con los borradores' });
      await cargar();
    } catch {
      toggleNotification({ type: 'danger', message: 'No se pudo actualizar la vista previa' });
    }
  };

  const cambiarCache = async (activa: boolean) => {
    setCambiandoCache(true);
    try {
      await post('/publicar/cache', { activa });
      toggleNotification({ type: 'success', message: activa ? 'Activado: los visitantes recibirán la versión nueva' : 'Desactivado' });
      await cargar();
    } catch {
      toggleNotification({ type: 'danger', message: 'No se pudo cambiar la opción' });
    } finally {
      setCambiandoCache(false);
    }
  };

  const ocupado = estado?.fase === 'respaldando' || estado?.fase === 'construyendo';

  return (
    <Main>
      <Layouts.Header title="Publicar sitio" subtitle="Lo que está publicado en el CMS pasa al sitio web cuando se pulsa el botón." />
      <Layouts.Content>
        <Flex direction="column" alignItems="stretch" gap={5}>
          {estado?.fase === 'sin-servicio' && (
            <Alert variant="danger" title="Publicación no disponible" closeLabel="Cerrar" onClose={() => {}}>
              {estado.error}
            </Alert>
          )}
          {!!estado?.avisos.length && (
            <Alert variant="warning" title="Contenido publicado en un solo idioma" closeLabel="Cerrar" onClose={() => {}}>
              {estado.avisos.map((a) => `${a.tipo} «${a.titulo}» no está publicado en ${IDIOMA[a.falta]}`).join(' · ')}
            </Alert>
          )}
          <Box background="neutral0" padding={6} hasRadius shadow="filterShadow">
            <Flex direction="column" alignItems="flex-start" gap={4}>
              {estado?.pendientes && (
                <Box>
                  <Typography fontWeight="bold" tag="h2">
                    {estado.pendientes.length
                      ? `Cambios que todavía no están en la web (${estado.pendientes.length})`
                      : 'No hay cambios publicados en el CMS que falten en la web'}
                  </Typography>
                  {estado.pendientes.slice(0, 15).map((p, i) => (
                    <Typography key={i} tag="p" textColor="neutral600">
                      {p.tipo} «{p.titulo}»: {ACCION[p.accion]}
                      {p.autor ? ` por ${p.autor}` : ''}
                    </Typography>
                  ))}
                  {estado.pendientes.length > 15 && <Typography textColor="neutral600">y {estado.pendientes.length - 15} más.</Typography>}
                  {estado.sitio?.builtAt && (
                    <Typography variant="pi" textColor="neutral600" tag="p">
                      Sitio en línea: {fecha(estado.sitio.builtAt)}
                    </Typography>
                  )}
                </Box>
              )}
              {estado?.urlPrevia && (
                <Box>
                  <Typography fontWeight="bold" tag="h2">
                    1. Revisa en la vista previa (opcional)
                  </Typography>
                  <Typography textColor="neutral600" tag="p">
                    Muestra también los borradores, sin cambiar el sitio público. Primero actualízala y, cuando termine, ábrela.
                  </Typography>
                  <Flex gap={3} alignItems="center" paddingTop={2}>
                    <Button variant="secondary" onClick={actualizarPrevia} disabled={ocupado}>
                      Actualizar vista previa
                    </Button>
                    <a href={estado.urlPrevia} target="_blank" rel="noopener noreferrer">
                      Abrir la vista previa
                    </a>
                  </Flex>
                </Box>
              )}
              <Box>
                <Typography fontWeight="bold" tag="h2">
                  {estado?.urlPrevia ? '2. ' : ''}Publica
                </Typography>
                <Typography textColor="neutral600" tag="p">
                  Solo sale lo que está «Publicado» en el CMS, en español y en inglés. Suele tardar menos de un minuto; si algo
                  falla, el sitio actual sigue en línea.
                </Typography>
              </Box>
              <Button onClick={publicar} loading={enviando || ocupado} disabled={!estado || estado.fase === 'sin-servicio'}>
                {ocupado ? (FASES[estado!.fase] ?? 'Publicando…') : 'Publicar sitio'}
              </Button>
              {estado?.pendiente && <Typography textColor="neutral600">Hay otra publicación en cola: saldrá en cuanto termine esta.</Typography>}
            </Flex>
          </Box>
          {estado?.cache && (
            <Box background="neutral0" padding={6} hasRadius shadow="filterShadow">
              <Flex direction="column" alignItems="flex-start" gap={2}>
                <Checkbox checked={estado.cache.activa} disabled={cambiandoCache} onCheckedChange={(v: boolean | 'indeterminate') => cambiarCache(v === true)}>
                  Forzar que los visitantes vean la versión nueva
                </Checkbox>
                <Typography textColor="neutral600">
                  Normalmente no hace falta. Actívalo solo si alguien sigue viendo una versión vieja: su navegador borra la copia que tenía guardada (caché) en su próxima visita, como máximo una vez por semana.
                  Se aplica al instante, sin publicar. Desactívalo cuando ya no haga falta.
                </Typography>
                {estado.cache.activa && estado.cache.desde && (
                  <Typography textColor="neutral600">
                    Activo desde {fecha(estado.cache.desde)} · {estado.cache.usuario}
                  </Typography>
                )}
              </Flex>
            </Box>
          )}
          {estado?.ultimo && !ocupado && (
            <Alert
              variant={estado.ultimo.ok ? 'success' : 'danger'}
              title={estado.ultimo.ok ? 'Última publicación iniciada' : 'La última publicación falló'}
              closeLabel="Cerrar"
              onClose={() => {}}
            >
              {fecha(estado.ultimo.inicio)} · {estado.ultimo.usuario} · {estado.ultimo.mensaje}
            </Alert>
          )}
        </Flex>
      </Layouts.Content>
    </Main>
  );
};
