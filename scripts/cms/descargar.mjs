/** Trae el contenido publicado de Strapi y deja sus archivos, ya optimizados, dentro del sitio. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ANCHO_MAXIMO = 1920;
const huella = (datos) => createHash('sha256').update(datos).digest('hex');
const walk = (dir) =>
    fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : path.join(dir, e.name)));

async function pedir(url, opciones) {
    for (let intento = 1; ; intento++) {
        try {
            const r = await fetch(url, { ...opciones, signal: AbortSignal.timeout(60_000), redirect: 'error' });
            if (r.ok) return r;
            if (r.status < 500 || intento === 3)
                throw Object.assign(new Error(`respondió ${r.status}`), { definitivo: true });
        } catch (e) {
            if (e.definitivo || intento === 3)
                throw new Error(`No se pudo leer ${url.split('?')[0]}: ${e.cause?.code ?? e.message}`, { cause: e });
        }
        await new Promise((ok) => setTimeout(ok, intento * 2000));
    }
}

/** Recorre el contenido y llama a `fn` con cada archivo de medios. */
async function cadaArchivo(nodo, fn) {
    if (Array.isArray(nodo)) for (const n of nodo) await cadaArchivo(n, fn);
    else if (nodo && typeof nodo === 'object') {
        if (nodo.url && nodo.mime) Object.assign(nodo, await fn(nodo));
        else for (const n of Object.values(nodo)) await cadaArchivo(n, fn);
    }
}

/** El contenido sale de una copia ya descargada (`archivo`) o directamente de Strapi (`url`). */
export async function descargar({ url, token, estado = 'publicado', raiz, archivo }) {
    let contenido;
    if (archivo) contenido = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    else {
        if (!token) throw new Error('Falta CMS_TOKEN');
        const r = await pedir(`${url.replace(/\/$/, '')}/api/sitio?estado=${estado}`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        contenido = await r.json();
    }
    if (!contenido?.es?.paginas || !contenido?.en?.paginas) throw new Error('El contenido del CMS está incompleto');

    // Si el archivo es el mismo que ya está en el repositorio, se usa ese: no se duplica
    const locales = new Map(
        walk(path.join(raiz, 'img_video')).map((f) => [
            huella(fs.readFileSync(f)),
            '/' + path.relative(raiz, f).split(path.sep).join('/'),
        ])
    );
    const listos = new Map();
    const traer = async (archivo) => {
        if (!listos.has(archivo.url)) listos.set(archivo.url, await guardar(archivo));
        return listos.get(archivo.url);
    };
    const guardar = async ({ url: origen, mime, nombre, ancho, alto }) => {
        const datos = Buffer.from(await (await pedir(origen)).arrayBuffer());
        const local = locales.get(huella(datos));
        if (local) return { ruta: local, ancho, alto };

        const destino = path.join(raiz, 'img_video/cms');
        fs.mkdirSync(destino, { recursive: true });
        const escribir = (salida, ext, medidas = {}) => {
            const f = `${huella(salida).slice(0, 16)}.${ext}`;
            fs.writeFileSync(path.join(destino, f), salida);
            return { ruta: `/img_video/cms/${f}`, ...medidas };
        };
        if (mime.startsWith('image/')) {
            try {
                const { data, info } = await sharp(datos, { animated: mime === 'image/gif' })
                    .rotate()
                    .resize({ width: ANCHO_MAXIMO, withoutEnlargement: true })
                    .webp({ quality: 82 })
                    .toBuffer({ resolveWithObject: true });
                return escribir(data, 'webp', { ancho: info.width, alto: info.pageHeight ?? info.height });
            } catch (e) {
                throw new Error(`La imagen «${nombre}» no se puede procesar`, { cause: e });
            }
        }
        const ext = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'application/pdf': 'pdf' }[mime];
        if (!ext) throw new Error(`Tipo de archivo no admitido: «${nombre}» (${mime})`);
        return escribir(datos, ext);
    };
    await cadaArchivo(contenido, traer);
    return contenido;
}
