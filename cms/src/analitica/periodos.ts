const ZONA = 'America/Bogota';
const DESFASE = 5 * 60 * 60 * 1000; // Colombia: UTC-5 todo el año
const PERIODOS = { '7d': { dias: 7 }, '30d': { dias: 30 }, '12m': { meses: 12 } } as const;

export type Periodo = keyof typeof PERIODOS;
export const esPeriodo = (p: unknown): p is Periodo => typeof p === 'string' && Object.hasOwn(PERIODOS, p);

/** Rango del periodo hasta ahora, el anterior de igual duración, y las fechas que debe tener la gráfica. */
export const rangoDe = (periodo: Periodo, ahora = Date.now()) => {
  const hoy = new Date(ahora - DESFASE);
  const [a, m, d] = [hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate()];
  const def = PERIODOS[periodo];
  const porMes = 'meses' in def;
  const cuantas = porMes ? def.meses : def.dias;
  const fecha = (i: number) => (porMes ? Date.UTC(a, m - cuantas + 1 + i, 1) : Date.UTC(a, m, d - cuantas + 1 + i));
  const inicio = fecha(0) + DESFASE;
  return {
    actual: { startAt: inicio, endAt: ahora },
    anterior: { startAt: inicio - (ahora - inicio), endAt: inicio - 1 },
    unidad: { unit: porMes ? 'month' : 'day', timezone: ZONA },
    fechas: Array.from({ length: cuantas }, (_, i) => new Date(fecha(i)).toISOString().slice(0, 10)),
  };
};
