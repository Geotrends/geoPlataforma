/**
 * Build estático: public/ → dist/
 *  - CSS: resuelve los @import en un solo archivo y minifica (esbuild).
 *  - JS: minifica sin empaquetar (son scripts clásicos que comparten globales).
 *  - CSS/JS reciben hash de contenido en el nombre (index.3fa9c1d2e4.css) y las páginas HTML se reescriben.
 *  - version.json guarda el commit y la fecha del build.
 *  - Imágenes, vídeos y fuentes se copian tal cual (se versionan por nombre de archivo).
 *  - Contenido: con CMS_URL y CMS_TOKEN sale de Strapi; con CMS_ARCHIVO, de una copia descargada (así lo hace Docker).
 *    Si no responde o está incompleto, el build falla.
 *    Sin CMS_URL (desarrollo y CI) se usa la copia que está en el HTML. Ver scripts/cms/plantilla.mjs.
 * Uso: npm run build   (salida en dist/, ignorada por git)
 */
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { aplicar, sitemap } from './cms/contenido.mjs';
import { descargar } from './cms/descargar.mjs';
import { pintar } from './cms/plantilla.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// BUILD_TRABAJO: carpeta absoluta de trabajo (copia de public/ con el contenido ya puesto); por defecto .build/
const SRC = process.env.BUILD_TRABAJO ? path.resolve(process.env.BUILD_TRABAJO) : path.join(ROOT, '.build');
// BUILD_SALIDA: carpeta absoluta de salida (la usa el servicio de publicación); por defecto dist/
const OUT = process.env.BUILD_SALIDA ? path.resolve(process.env.BUILD_SALIDA) : path.join(ROOT, 'dist');

const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        return e.isDirectory() ? walk(p) : [p];
    });

fs.rmSync(SRC, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'public'), SRC, { recursive: true });

const { CMS_URL, CMS_TOKEN, CMS_ESTADO, CMS_ARCHIVO } = process.env;
let contenido = null;
if (CMS_URL || CMS_ARCHIVO) {
    contenido = await descargar({
        url: CMS_URL,
        token: CMS_TOKEN,
        estado: CMS_ESTADO,
        raiz: SRC,
        archivo: CMS_ARCHIVO,
    });
    for (const aviso of aplicar(SRC, contenido)) console.warn(`aviso: ${aviso}`);
}
for (const f of walk(SRC).filter((x) => x.endsWith('.html'))) {
    const html = fs.readFileSync(f, 'utf8');
    if (html.includes('data-cms')) fs.writeFileSync(f, pintar(html, null));
}
sitemap(SRC);

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(SRC, OUT, { recursive: true });
for (const f of walk(OUT)) if (/\.(bak\d*|DS_Store)$/.test(f) || f.endsWith('.DS_Store')) fs.rmSync(f);

const htmlFiles = walk(OUT).filter((f) => f.endsWith('.html'));
const REF = /(\s(?:href|src)=")([^"]+?\.(?:css|js))(\?[^"]*)?(")/g;

/** Resuelve una referencia de HTML al archivo real dentro de dist/ (o null si es externa/inexistente). */
function resolveRef(htmlFile, ref) {
    if (/^(https?:)?\/\//.test(ref)) return null;
    const candidates = ref.startsWith('/')
        ? [path.join(OUT, ref), path.join(OUT, 'html', ref)]
        : [path.resolve(path.dirname(htmlFile), ref), path.join(OUT, ref.replace(/^(\.\.\/)+/, ''))];
    return candidates.find((c) => c.startsWith(OUT) && fs.existsSync(c) && fs.statSync(c).isFile()) || null;
}

// 1) Entradas: todo CSS/JS referenciado desde algún HTML
const entries = new Map(); // archivo → { hashed: ruta }
for (const html of htmlFiles) {
    for (const m of fs.readFileSync(html, 'utf8').matchAll(REF)) {
        const file = resolveRef(html, m[2]);
        if (file) entries.set(file, null);
    }
}

// 2) Minificar + hash
const assetExternal = [
    '*.webp',
    '*.png',
    '*.jpg',
    '*.jpeg',
    '*.svg',
    '*.gif',
    '*.ico',
    '*.woff2',
    '*.woff',
    '*.mp4',
    '*.avif',
];
// index.css usa @import url('home/base.css') (sin ./): el navegador lo resuelve relativo al CSS, esbuild no.
const relativeCssImports = {
    name: 'relative-css-imports',
    setup(b) {
        b.onResolve({ filter: /^[^./].*\.css$/ }, (args) =>
            args.kind === 'import-rule' ? { path: path.resolve(args.resolveDir, args.path) } : undefined
        );
    },
};
const bundledInputs = new Set();
let bytesBefore = 0;
let bytesAfter = 0;

for (const file of entries.keys()) {
    const isCss = file.endsWith('.css');
    const result = await build({
        entryPoints: [file.replace(OUT, SRC)], // se lee de .build/ (dist va perdiendo archivos)
        bundle: isCss,
        minify: true,
        write: false,
        outdir: path.dirname(file),
        external: isCss ? assetExternal : undefined,
        logLevel: 'error',
        legalComments: 'none',
        metafile: true,
        plugins: [relativeCssImports],
        target: isCss ? 'chrome100' : 'es2019',
    });
    const text = result.outputFiles[0].text;
    for (const input of Object.keys(result.metafile.inputs)) {
        const abs = path.resolve(ROOT, input);
        if (abs !== file.replace(OUT, SRC)) bundledInputs.add(abs);
    }
    const hash = createHash('sha256').update(text).digest('hex').slice(0, 10);
    const ext = path.extname(file);
    const hashedFile = path.join(path.dirname(file), `${path.basename(file, ext)}.${hash}${ext}`);
    bytesBefore += fs.statSync(file.replace(OUT, SRC)).size;
    fs.writeFileSync(hashedFile, text);
    bytesAfter += Buffer.byteLength(text);
    fs.rmSync(file);
    entries.set(file, hashedFile);
}

// CSS que solo se importaba desde otro: ya está dentro del bundle
for (const f of bundledInputs) {
    if (fs.existsSync(f)) bytesBefore += fs.statSync(f).size;
    const inDist = f.replace(SRC, OUT);
    if (inDist.endsWith('.css') && !entries.has(inDist) && fs.existsSync(inDist)) fs.rmSync(inDist);
}

// 3) Reescribir HTML
let refs = 0;
for (const html of htmlFiles) {
    const src = fs.readFileSync(html, 'utf8');
    const out = src.replace(REF, (all, pre, ref, _query, post) => {
        // la entrada ya fue reemplazada: se resuelve contra la ruta original (sin hash)
        const orig = ref.startsWith('/')
            ? [path.join(OUT, ref), path.join(OUT, 'html', ref)]
            : [path.resolve(path.dirname(html), ref), path.join(OUT, ref.replace(/^(\.\.\/)+/, ''))];
        const key = orig.find((c) => entries.has(c));
        if (!key) return all;
        refs++;
        const hashedName = path.basename(entries.get(key));
        return `${pre}${ref.slice(0, ref.length - path.basename(ref).length)}${hashedName}${post}`;
    });
    if (out !== src) fs.writeFileSync(html, out);
}

// 4) version.json: qué commit está publicado (lo usan los respaldos y sirve para verificar un despliegue)
function currentCommit() {
    if (process.env.SOURCE_COMMIT) return process.env.SOURCE_COMMIT;
    try {
        return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] })
            .toString()
            .trim();
    } catch {
        return 'desconocido'; // sin git (por ejemplo, dentro de Docker sin SOURCE_COMMIT)
    }
}
const version = {
    commit: currentCommit(),
    builtAt: new Date().toISOString(),
    contenido: contenido?.version ?? 'repositorio',
    // Huella del código con que se construyó: el servicio de publicación la compara al arrancar para saber si debe reconstruir
    ...(process.env.CODIGO ? { codigo: process.env.CODIGO } : {}),
};
fs.writeFileSync(path.join(OUT, 'version.json'), JSON.stringify(version) + '\n');

fs.rmSync(SRC, { recursive: true, force: true });

const kb = (n) => (n / 1024).toFixed(0) + ' KB';
console.log(`build: ${entries.size} archivos CSS/JS con hash, ${refs} referencias reescritas`);
console.log(`       ${kb(bytesBefore)} → ${kb(bytesAfter)} (sin gzip) | ${bundledInputs.size} módulos CSS absorbidos`);
