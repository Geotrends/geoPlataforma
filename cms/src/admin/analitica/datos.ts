export interface Cifra {
  actual: number;
  anterior: number;
}
export interface Punto {
  fecha: string;
  valor: number;
}
export interface Fila {
  nombre: string;
  valor: number;
}
export interface Resumen {
  estado: 'lista';
  cifras: Record<'visitantes' | 'visitas' | 'paginasVistas' | 'contactos', Cifra>;
  serie: Punto[];
  paises: Fila[];
  ciudades: (Fila & { pais: string })[];
  paginas: Fila[];
  procedencia: Fila[];
  clics: (Fila & { tipo: string; seccion: string; pagina: string })[];
}
export type Respuesta = Resumen | { estado: 'apagada' | 'sin-servicio' };

export const PERIODOS = [
  { id: '7d', nombre: 'Últimos 7 días', anterior: 'los 7 días anteriores' },
  { id: '30d', nombre: 'Últimos 30 días', anterior: 'los 30 días anteriores' },
  { id: '12m', nombre: 'Últimos 12 meses', anterior: 'los 12 meses anteriores' },
] as const;
export type Periodo = (typeof PERIODOS)[number]['id'];

const paises = new Intl.DisplayNames(['es'], { type: 'region' });
export const numero = (n: number) => n.toLocaleString('es-CO');

export const nombreDePais = (codigo: string) => {
  try {
    return paises.of(codigo) ?? codigo;
  } catch {
    return codigo;
  }
};

/** «/en/trabaja-con-nosotros» → «Trabaja con nosotros (inglés)». */
export const nombreDePagina = (ruta: string) => {
  const enIngles = /^\/en(\/|$)/.test(ruta);
  const resto = ruta
    .replace(/^\/en(?=\/|$)/, '')
    .replace(/\.html$/i, '')
    .replace(/(^|\/)index$/i, '')
    .replace(/^\/|\/$/g, '')
    .replace(/-/g, ' ')
    .replace(/\//g, ' › ');
  const nombre = resto ? resto[0].toUpperCase() + resto.slice(1) : 'Inicio';
  return nombre + (enIngles ? ' (inglés)' : '');
};

/** Las fechas llegan como día de Colombia; se leen en UTC para que el navegador no las corra. */
export const nombreDeFecha = (fecha: string, periodo: Periodo, largo = false) =>
  new Date(`${fecha}T00:00:00Z`).toLocaleDateString('es-CO', {
    timeZone: 'UTC',
    ...(periodo === '12m'
      ? { month: largo ? 'long' : 'short', year: largo ? 'numeric' : '2-digit' }
      : { day: 'numeric', month: largo ? 'long' : 'short', ...(largo ? { weekday: 'long' } : {}) }),
  });
