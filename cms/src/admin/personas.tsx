import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Box,
  Button,
  Field,
  Flex,
  Main,
  SingleSelect,
  SingleSelectOption,
  Table,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
  Typography,
} from '@strapi/design-system';
import { Layouts, useFetchClient, useNotification } from '@strapi/strapi/admin';

interface Persona {
  usuario: string;
  nombre: string;
  correo: string;
  rol: string | null;
  soyYo: boolean;
}
interface Datos {
  activo: boolean;
  administra: boolean;
  cuenta: string;
  personas: Persona[];
}

const ROLES = [
  { id: 'redactor', nombre: 'Redactor', detalle: 'crea y edita, no publica' },
  { id: 'publicador', nombre: 'Publicador', detalle: 'además publica y borra' },
  { id: 'administrador', nombre: 'Administrador', detalle: 'todo, incluida esta pantalla' },
];
const VACIA = { nombre: '', correo: '', rol: 'redactor' };
const motivo = (e: unknown) =>
  (e as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
  'No se pudo guardar el cambio';

export const PaginaPersonas = () => {
  const { get, post, put, del } = useFetchClient();
  const { toggleNotification } = useNotification();
  const [datos, setDatos] = useState<Datos | null>(null);
  const [nueva, setNueva] = useState(VACIA);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setDatos((await get('/personas')).data);
    } catch {
      toggleNotification({ type: 'danger', message: 'No se pudo cargar la lista de personas' });
    }
  }, [get, toggleNotification]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const hacer = async (accion: () => Promise<unknown>, listo: string) => {
    setOcupado(true);
    try {
      const r = (await accion()) as { data?: { correoEnviado?: boolean } };
      if (r?.data?.correoEnviado === false)
        toggleNotification({ type: 'warning', message: 'No salió el correo. Prueba «Enviar enlace» en unos minutos.' });
      else toggleNotification({ type: 'success', message: listo });
      await cargar();
      return true;
    } catch (e) {
      toggleNotification({ type: 'danger', message: motivo(e) });
      return false;
    } finally {
      setOcupado(false);
    }
  };

  const invitar = async (e: FormEvent) => {
    e.preventDefault();
    if (await hacer(() => post('/personas', nueva), `Invitación enviada a ${nueva.correo}`)) setNueva(VACIA);
  };
  const quitar = (p: Persona) => {
    if (window.confirm(`¿Quitar a ${p.nombre}? Deja de poder entrar enseguida.`))
      hacer(() => del(`/personas/${p.usuario}`), `${p.nombre} ya no tiene acceso`);
  };

  if (!datos) return null;
  return (
    <Main>
      <Layouts.Header title="Personas" subtitle="Quién entra al CMS y con qué rol" />
      <Layouts.Content>
        <Flex direction="column" alignItems="stretch" gap={6}>
          {!datos.activo && (
            <Typography>En este entorno no está activo el acceso con doble factor, así que aquí no hay nada que gestionar.</Typography>
          )}
          {datos.activo && (
            <Box background="neutral0" padding={6} hasRadius shadow="filterShadow">
              <Flex gap={4} justifyContent="space-between" wrap="wrap">
                <Box>
                  <Typography variant="delta" tag="h2">
                    Mi acceso
                  </Typography>
                  <Typography textColor="neutral600">
                    Para entrar se usa la contraseña y un código de seis números que genera una aplicación del teléfono (Google
                    Authenticator, Microsoft Authenticator u otra parecida). Aquí cambias la contraseña o el teléfono.
                  </Typography>
                </Box>
                <Button variant="secondary" onClick={() => window.open(datos.cuenta, '_blank', 'noopener')}>
                  Cambiar contraseña o teléfono
                </Button>
              </Flex>
            </Box>
          )}
          {datos.activo && datos.administra && (
            <>
              <Box background="neutral0" padding={6} hasRadius shadow="filterShadow">
                <form onSubmit={invitar}>
                  <Flex direction="column" alignItems="stretch" gap={4}>
                    <Box>
                      <Typography variant="delta" tag="h2">
                        Invitar a alguien
                      </Typography>
                      <Typography textColor="neutral600">
                        Le llega un correo con un enlace para poner su propia contraseña. Vence en 24 horas. Antes de abrirlo, pídele
                        que instale en su teléfono una aplicación de códigos: la primera vez que entre tendrá que escanear un código QR.
                      </Typography>
                    </Box>
                    <Flex gap={4} alignItems="flex-end" wrap="wrap">
                      <Box flex="1 1 200px">
                        <Field.Root name="nombre" required>
                          <Field.Label>Nombre y apellido</Field.Label>
                          <Field.Input
                            value={nueva.nombre}
                            onChange={(e: { target: { value: string } }) => setNueva({ ...nueva, nombre: e.target.value })}
                          />
                        </Field.Root>
                      </Box>
                      <Box flex="1 1 220px">
                        <Field.Root name="correo" required>
                          <Field.Label>Correo</Field.Label>
                          <Field.Input
                            type="email"
                            value={nueva.correo}
                            onChange={(e: { target: { value: string } }) => setNueva({ ...nueva, correo: e.target.value })}
                          />
                        </Field.Root>
                      </Box>
                      <Box flex="1 1 220px">
                        <Field.Root name="rol">
                          <Field.Label>Rol</Field.Label>
                          <SingleSelect value={nueva.rol} onChange={(v) => setNueva({ ...nueva, rol: String(v) })}>
                            {ROLES.map((r) => (
                              <SingleSelectOption key={r.id} value={r.id}>
                                {`${r.nombre}: ${r.detalle}`}
                              </SingleSelectOption>
                            ))}
                          </SingleSelect>
                        </Field.Root>
                      </Box>
                      <Button type="submit" size="L" loading={ocupado} disabled={!nueva.nombre || !nueva.correo}>
                        Enviar invitación
                      </Button>
                    </Flex>
                  </Flex>
                </form>
              </Box>
              <Table colCount={4} rowCount={datos.personas.length + 1}>
                <Thead>
                  <Tr>
                    {['Nombre', 'Correo', 'Rol', 'Acciones'].map((t) => (
                      <Th key={t}>
                        <Typography variant="sigma">{t}</Typography>
                      </Th>
                    ))}
                  </Tr>
                </Thead>
                <Tbody>
                  {datos.personas.map((p) => (
                    <Tr key={p.usuario}>
                      <Td>
                        <Typography fontWeight="semiBold">{p.soyYo ? `${p.nombre} (tú)` : p.nombre}</Typography>
                      </Td>
                      <Td>
                        <Typography>{p.correo}</Typography>
                      </Td>
                      <Td>
                        <SingleSelect
                          aria-label={`Rol de ${p.nombre}`}
                          placeholder="Sin rol: no entra"
                          value={p.rol ?? undefined}
                          disabled={p.soyYo || ocupado}
                          onChange={(v) =>
                            hacer(() => put(`/personas/${p.usuario}`, { rol: v }), `Rol de ${p.nombre} actualizado`)
                          }
                        >
                          {ROLES.map((r) => (
                            <SingleSelectOption key={r.id} value={r.id}>
                              {r.nombre}
                            </SingleSelectOption>
                          ))}
                        </SingleSelect>
                      </Td>
                      <Td>
                        {!p.soyYo && (
                          <Flex gap={2}>
                            <Button
                              variant="tertiary"
                              disabled={ocupado}
                              onClick={() =>
                                hacer(() => post(`/personas/${p.usuario}/enlace`, {}), `Enlace enviado a ${p.correo}`)
                              }
                            >
                              Enviar enlace
                            </Button>
                            <Button variant="danger-light" disabled={ocupado} onClick={() => quitar(p)}>
                              Quitar
                            </Button>
                          </Flex>
                        )}
                      </Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
              <Typography variant="pi" textColor="neutral600">
                «Enviar enlace» sirve para quien olvidó su contraseña. Si alguien perdió el teléfono, quítalo y vuelve a
                invitarlo: su historial en el CMS se conserva.
              </Typography>
            </>
          )}
        </Flex>
      </Layouts.Content>
    </Main>
  );
};
