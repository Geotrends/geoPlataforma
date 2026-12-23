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
  cache?: { activa: boolean; desde?: string; usuario?: string };
}

const FASES: Record<string, string> = {
  respaldando: 'Guardando una copia del contenido…',
  construyendo: 'Construyendo el sitio nuevo…',
};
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
      toggleNotification({ type: 'success', message: activa ? 'Renovación de caché activada' : 'Renovación de caché desactivada' });
      await cargar();
    } catch {
      toggleNotification({ type: 'danger', message: 'No se pudo cambiar la renovación de caché' });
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
              <Typography>
                Antes de publicar, revisa que cada cambio esté <strong>publicado</strong> en español y en inglés. La vista previa muestra también los borradores, sin cambiar el sitio público. Se guarda una copia del
                contenido y después se construye el sitio; si algo falla, el sitio actual sigue en línea.
              </Typography>
              <Button onClick={publicar} loading={enviando || ocupado} disabled={!estado || estado.fase === 'sin-servicio'}>
                {ocupado ? (FASES[estado!.fase] ?? 'Publicando…') : 'Publicar sitio'}
              </Button>
              {estado?.urlPrevia && (
                <Flex gap={3} alignItems="center">
                  <Button variant="secondary" onClick={actualizarPrevia} disabled={ocupado}>
                    Actualizar vista previa
                  </Button>
                  <a href={estado.urlPrevia} target="_blank" rel="noopener noreferrer">
                    Abrir la vista previa
                  </a>
                </Flex>
              )}
              {estado?.pendiente && <Typography textColor="neutral600">Hay otra publicación en cola: saldrá en cuanto termine esta.</Typography>}
            </Flex>
          </Box>
          {estado?.cache && (
            <Box background="neutral0" padding={6} hasRadius shadow="filterShadow">
              <Flex direction="column" alignItems="flex-start" gap={2}>
                <Checkbox checked={estado.cache.activa} disabled={cambiandoCache} onCheckedChange={(v: boolean | 'indeterminate') => cambiarCache(v === true)}>
                  Renovar la caché de los visitantes
                </Checkbox>
                <Typography textColor="neutral600">
                  Actívalo si hay personas que siguen viendo una versión vieja del sitio. Su navegador borra lo que tenía guardado la próxima vez que consulte el sitio, como máximo una vez por semana.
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
