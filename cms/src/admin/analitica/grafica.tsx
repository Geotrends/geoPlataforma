import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Box, Typography } from '@strapi/design-system';
import { useTheme } from 'styled-components';
import { nombreDeFecha, numero, type Periodo, type Punto } from './datos';

const ALTO = 240;
const MARGEN = { arriba: 16, derecha: 32, abajo: 28, izquierda: 44 };
const ANCHO_DE_FECHA = 72;

/** Tope redondo (1, 2 o 5 por una potencia de 10) y par, para que la marca del medio sea un número entero. */
const topeRedondo = (maximo: number) => {
  if (maximo <= 2) return 2;
  const base = 10 ** Math.floor(Math.log10(maximo));
  const tope = [1, 2, 4, 6, 8, 10].map((n) => n * base).find((n) => n >= maximo)!;
  return tope % 2 ? tope + 1 : tope;
};

const useAncho = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(0);
  useEffect(() => {
    const observador = new ResizeObserver(([e]) => setAncho(e.contentRect.width));
    observador.observe(ref.current!);
    return () => observador.disconnect();
  }, []);
  return { ref, ancho };
};

/** Visitantes por fecha: una línea con lectura al pasar el mouse o con las flechas del teclado. */
export const Grafica = ({ serie, periodo }: { serie: Punto[]; periodo: Periodo }) => {
  const { colors } = useTheme();
  const { ref, ancho } = useAncho();
  const [activo, setActivo] = useState<number | null>(null);

  const util = { ancho: Math.max(ancho - MARGEN.izquierda - MARGEN.derecha, 0), alto: ALTO - MARGEN.arriba - MARGEN.abajo };
  const tope = topeRedondo(Math.max(...serie.map((p) => p.valor)));
  const base = MARGEN.arriba + util.alto;
  const x = (i: number) => MARGEN.izquierda + (i * util.ancho) / (serie.length - 1);
  const y = (valor: number) => base - (valor * util.alto) / tope;
  const linea = serie.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.valor)}`).join('');
  const cadaCuantas = Math.max(1, Math.ceil((serie.length * ANCHO_DE_FECHA) / Math.max(util.ancho, 1)));

  const senalar = (e: PointerEvent<SVGSVGElement>) => {
    const desde = e.clientX - e.currentTarget.getBoundingClientRect().left - MARGEN.izquierda;
    const i = Math.round((desde / util.ancho) * (serie.length - 1));
    setActivo(Math.min(Math.max(i, 0), serie.length - 1));
  };
  const mover = (e: KeyboardEvent) => {
    const paso = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!paso) return;
    e.preventDefault();
    setActivo((i) => Math.min(Math.max((i ?? serie.length - 1) + paso, 0), serie.length - 1));
  };
  const punto = activo === null ? null : serie[activo];

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      {ancho > 0 && (
        <svg
          width={ancho}
          height={ALTO}
          tabIndex={0}
          role="img"
          aria-label="Visitantes por fecha. Usa las flechas para recorrer los valores; también están en la tabla."
          style={{ display: 'block', touchAction: 'pan-y' }}
          onPointerMove={senalar}
          onPointerLeave={() => setActivo(null)}
          onFocus={(e) => e.currentTarget.matches(':focus-visible') && setActivo(serie.length - 1)}
          onBlur={() => setActivo(null)}
          onKeyDown={mover}
        >
          {[0, tope / 2, tope].map((marca) => (
            <g key={marca}>
              <line x1={MARGEN.izquierda} x2={ancho - MARGEN.derecha} y1={y(marca)} y2={y(marca)} stroke={colors.neutral200} />
              <text x={MARGEN.izquierda - 8} y={y(marca)} dy="0.35em" textAnchor="end" fontSize={12} fill={colors.neutral600}>
                {numero(marca)}
              </text>
            </g>
          ))}
          {serie.map((p, i) =>
            (serie.length - 1 - i) % cadaCuantas ? null : (
              <text
                key={p.fecha}
                x={x(i)}
                y={ALTO - 8}
                textAnchor="middle"
                fontSize={12}
                fill={colors.neutral600}
              >
                {nombreDeFecha(p.fecha, periodo)}
              </text>
            )
          )}
          <path d={`${linea}L${x(serie.length - 1)},${base}L${x(0)},${base}Z`} fill={colors.primary600} opacity={0.1} />
          <path d={linea} fill="none" stroke={colors.primary600} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {punto && (
            <>
              <line x1={x(activo!)} x2={x(activo!)} y1={MARGEN.arriba} y2={base} stroke={colors.neutral400} />
              <circle cx={x(activo!)} cy={y(punto.valor)} r={5} fill={colors.primary600} stroke={colors.neutral0} strokeWidth={2} />
            </>
          )}
        </svg>
      )}
      <div
        role="status"
        style={{
          position: 'absolute',
          top: 0,
          left: activo === null ? 0 : x(activo),
          transform: `translateX(${activo !== null && x(activo) > ancho / 2 ? 'calc(-100% - 12px)' : '12px'})`,
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
        }}
      >
        {punto && (
          <Box background="neutral0" borderColor="neutral200" hasRadius shadow="popupShadow" padding={3}>
            <Typography fontWeight="bold" tag="p">
              {numero(punto.valor)} {punto.valor === 1 ? 'visitante' : 'visitantes'}
            </Typography>
            <Typography variant="pi" textColor="neutral600">
              {nombreDeFecha(punto.fecha, periodo, true)}
            </Typography>
          </Box>
        )}
      </div>
    </div>
  );
};
