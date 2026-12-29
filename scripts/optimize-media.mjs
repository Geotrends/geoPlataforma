/**
 * Optimiza medios nuevos de public/img_video (sustituye convert_to_webp.py y remove_original_images.py).
 *
 *   npm run optimize:media                      # informe: qué convertiría y cuánto ahorra (no escribe nada)
 *   npm run optimize:media -- --write           # crea los .webp junto a cada PNG/JPG
 *   npm run optimize:media -- --write --remove-originals
 *
 * - PNG/JPG → WebP (calidad 82, máximo 1920 px de ancho). Solo si el WebP resulta más pequeño.
 * - Después de convertir, hay que actualizar las referencias en HTML/CSS/JS (rg 'nombre.png').
 * - Vídeo: no se recodifica aquí (depende de ffmpeg). Lista los MP4 > 8 MB con el comando recomendado.
 */
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'img_video');
const write = process.argv.includes('--write');
const removeOriginals = process.argv.includes('--remove-originals');
const MAX_WIDTH = 1920;
const QUALITY = 82;
const VIDEO_LIMIT = 8 * 1024 * 1024;

const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        return e.isDirectory() ? walk(p) : [p];
    });
const mb = (n) => (n / 1024 / 1024).toFixed(2) + ' MB';
const rel = (f) => path.relative(ROOT, f);

let saved = 0;
let converted = 0;
for (const file of walk(ROOT)) {
    if (!/\.(png|jpe?g)$/i.test(file)) continue;
    const target = file.replace(/\.(png|jpe?g)$/i, '.webp');
    const original = fs.statSync(file).size;
    const buf = await sharp(file)
        .resize({ width: MAX_WIDTH, withoutEnlargement: true })
        .webp({ quality: QUALITY })
        .toBuffer();
    if (buf.length >= original) {
        console.log(`= ${rel(file)}: el WebP no ahorra, se deja`);
        continue;
    }
    saved += original - buf.length;
    converted++;
    console.log(`${write ? '→' : '?'} ${rel(file)}: ${mb(original)} → ${mb(buf.length)}`);
    if (write) {
        fs.writeFileSync(target, buf);
        if (removeOriginals) fs.rmSync(file);
    }
}
console.log(
    `\nImágenes: ${converted} convertibles, ahorro ${mb(saved)}${write ? '' : ' (informe; usa --write para crearlas)'}`
);

for (const file of walk(ROOT)) {
    if (!file.endsWith('.mp4')) continue;
    const size = fs.statSync(file).size;
    if (size > VIDEO_LIMIT) {
        console.log(
            `Vídeo grande: ${rel(file)} (${mb(size)}). Sugerido:\n` +
                `  ffmpeg -i "${file}" -vf "scale='min(1280,iw)':-2" -c:v libx264 -crf 28 -preset slow -movflags +faststart salida.mp4   (añade -an si el vídeo es decorativo y no necesita audio)`
        );
    }
}
