import { rangoDe, type Periodo } from './periodos';
import type { Umami } from './umami';

type Fila = { x: string | null; y: number; country?: string };

const MAXIMO = 10;
const CONTACTO = ['WhatsApp', 'Llamada', 'Correo', 'Formulario enviado'];

const contactos = (eventos: Fila[]) =>
  eventos.filter((e) => CONTACTO.includes(e.x ?? '')).reduce((suma, e) => suma + e.y, 0);

const lista = (filas: Fila[]) => filas.filter((f) => f.x).map((f) => ({ nombre: f.x as string, valor: f.y }));

/**
 * Junta las formas de una misma dirección que quedaron en datos anteriores («/index.html», «/»). La suma de personas es
 * aproximada: quien entró por las dos se cuenta dos veces.
 */
const porPagina = (filas: { nombre: string; valor: number }[]) => {
  const suma = new Map<string, number>();
  for (const { nombre, valor } of filas) {
    const ruta = nombre.replace(/\.html$/i, '').replace(/(^|\/)index$/i, '$1').replace(/(.)\/$/, '$1') || '/';
    suma.set(ruta, (suma.get(ruta) ?? 0) + valor);
  }
  return [...suma].map(([nombre, valor]) => ({ nombre, valor })).sort((a, b) => b.valor - a.valor);
};

/** Todo lo que muestra la pantalla «Analítica» para un periodo. */
export const armarResumen = async (umami: Umami, periodo: Periodo) => {
  const { actual, anterior, unidad, fechas } = rangoDe(periodo);
  await umami.entrar();
  const metrica = (type: string, rango = actual, limit = MAXIMO): Promise<Fila[]> =>
    umami.consultar('metrics', { type, limit, ...rango });

  const [cifras, previas, porFecha, paises, ciudades, paginas, sitios, canales, eventos, eventosPrevios] =
    await Promise.all([
      umami.consultar('stats', actual),
      umami.consultar('stats', anterior),
      umami.consultar('pageviews', { ...actual, ...unidad }),
      metrica('country'),
      metrica('city'),
      metrica('path'),
      metrica('referrer'),
      metrica('channel', actual, 50),
      metrica('event', actual, 50),
      metrica('event', anterior, 50),
    ]);

  // Cada clic guarda «nombre · sección · página» (public/js/analitica.js); el tipo es el nombre del evento
  const porTipo = await Promise.all(
    lista(eventos).map(async ({ nombre: tipo }) => {
      const valores: { value: string; total: number }[] = await umami.consultar('event-data/values', {
        ...actual,
        eventName: tipo,
        propertyName: 'elemento',
      });
      return valores.map(({ value, total }) => {
        const [nombre, seccion = '', pagina = ''] = value.split(' · ');
        return { tipo, nombre, seccion, pagina, valor: total };
      });
    })
  );

  const visitantes = new Map((porFecha.sessions as Fila[]).map((s) => [s.x?.slice(0, 10), s.y]));
  const directas = (canales as Fila[]).find((c) => c.x === 'direct')?.y ?? 0;
  const procedencia = [...(directas ? [{ nombre: 'directa', valor: directas }] : []), ...lista(sitios)];
  const mayores = <T extends { valor: number }>(filas: T[]) => filas.sort((a, b) => b.valor - a.valor).slice(0, MAXIMO);

  return {
    cifras: {
      visitantes: { actual: cifras.visitors, anterior: previas.visitors },
      visitas: { actual: cifras.visits, anterior: previas.visits },
      paginasVistas: { actual: cifras.pageviews, anterior: previas.pageviews },
      contactos: { actual: contactos(eventos), anterior: contactos(eventosPrevios) },
    },
    serie: fechas.map((fecha) => ({ fecha, valor: visitantes.get(fecha) ?? 0 })),
    paises: lista(paises),
    ciudades: (ciudades as Fila[]).filter((c) => c.x).map((c) => ({ nombre: c.x, pais: c.country, valor: c.y })),
    paginas: porPagina(lista(paginas)),
    procedencia: mayores(procedencia),
    clics: mayores(porTipo.flat()),
  };
};
