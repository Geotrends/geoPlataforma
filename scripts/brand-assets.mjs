/**
 * Genera los assets de marca optimizados (public/img_video/brand/) a partir de la carpeta
 * de archivos oficiales del brandbook (PNG/JPG originales, no versionados).
 * Uso: node scripts/brand-assets.mjs "/ruta/a/JPGS"
 */
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = process.argv[2];
if (!SRC) throw new Error('Indica la carpeta con los archivos oficiales de marca.');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'img_video', 'brand');
fs.mkdirSync(OUT, { recursive: true });

const L = (n) => `GEOTRENDS LOGOS-${String(n).padStart(2, '0')}.png`;
const W = (n) => `GEOTRENDS ELEMENTOS GRÁFICOS-${String(n).padStart(2, '0')}.png`;
const F = (n) => `FONDOS GEOTRENDS-${String(n).padStart(2, '0')}.jpg`;

/** [archivo origen, nombre destino, ancho, formato] */
const jobs = [
    // Logo con tagline (versión principal). Negativo = fondos oscuros, positivo = fondos claros.
    [L(6), 'logo-negativo', 720, 'webp'],
    [L(1), 'logo-positivo', 720, 'webp'],
    // Isotipo (reducción máxima)
    [L(21), 'isotipo-verde', 256, 'webp'],
    [L(23), 'isotipo-lime', 256, 'webp'],
    [L(28), 'isotipo-blanco', 256, 'webp'],
    [L(23), 'favicon-32', 32, 'png'],
    [L(23), 'favicon-192', 192, 'png'],
    // Ondas acústicas (PNG transparente)
    ...[1, 2, 3, 4, 5].map((n) => [W(n), `ondas-0${n}`, 1000, 'webp']),
    // Fondos
    [F(6), 'fondo-mapa-oscuro', 1920, 'webp'],
    [F(3), 'fondo-mapa-claro', 1920, 'webp'],
];

for (const [file, name, width, fmt] of jobs) {
    const base = sharp(path.join(SRC, file));
    const p = name.startsWith('favicon')
        ? base.resize(width, width, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        : base.resize({ width, withoutEnlargement: true });
    const out = path.join(OUT, `${name}.${fmt}`);
    await (fmt === 'png' ? p.png({ compressionLevel: 9 }) : p.webp({ quality: 75, alphaQuality: 80 })).toFile(out);
    console.log(name, fmt, (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
}
