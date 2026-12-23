/**
 * Servidor SOLO LOCAL para desarrollo y pruebas (npm run dev).
 * Producción es estático: S3 + CloudFront (ver docs/AWS_DEPLOY.md). Este archivo no se despliega.
 * Emula rutas limpias, redirección de idioma y la página 404; no hay API (el formulario usa Web3Forms).
 */

const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
// SITE_DIR=dist sirve la salida del build (para probarla igual que producción)
const SITE_DIR = path.resolve(__dirname, process.env.SITE_DIR || 'public');

const CSP_REPORT_ONLY = [
    "default-src 'self'",
    "script-src 'self' 'sha256-j+KSE5JJYc/uTtb0z4gr+eE4uFv607aB4DmfuPDPaE8=' https://www.googletagmanager.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://images.unsplash.com https://*.google-analytics.com https://*.googletagmanager.com https://www.google.com https://www.google.com.co",
    "font-src 'self'",
    "media-src 'self'",
    "connect-src 'self' https://api.web3forms.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://*.googletagmanager.com https://stats.g.doubleclick.net",
    'frame-src https://www.youtube.com https://www.google.com',
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://api.web3forms.com",
    "frame-ancestors 'self'",
].join('; ');

// No anunciar la tecnología y añadir cabeceras de seguridad básicas
app.disable('x-powered-by');
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    // Misma política que docs/AWS_DEPLOY.md §7 (Report-Only): permite ver violaciones en la consola local.
    res.setHeader('Content-Security-Policy-Report-Only', CSP_REPORT_ONLY);
    next();
});

const COOKIE_LANG = 'site_lang';
const DEFAULT_LANG = 'es';
const EN_LANG = 'en';

function getCookieValue(req, name) {
    const header = req.headers.cookie || '';
    const parts = header
        .split(';')
        .map((p) => p.trim())
        .filter(Boolean);
    for (const part of parts) {
        const [k, ...v] = part.split('=');
        if (k === name) return decodeURIComponent(v.join('='));
    }
    return null;
}

function isCrawlerUA(ua) {
    const u = (ua || '').toLowerCase();
    return (
        u.includes('googlebot') ||
        u.includes('bingbot') ||
        u.includes('yandex') ||
        u.includes('baiduspider') ||
        u.includes('duckduckbot') ||
        u.includes('slurp') ||
        u.includes('facebookexternalhit') ||
        u.includes('twitterbot') ||
        u.includes('linkedinbot') ||
        u.includes('previews') ||
        u.includes('lighthouse')
    );
}

/**
 * Parsea Accept-Language y devuelve idiomas ordenados por calidad (q), respetando el orden del header cuando q es igual.
 * Evita el error de usar .includes('en'): un header como "es-CO,es;q=0.9,en;q=0.8" contiene la subcadena "en" pero el usuario prefiere español.
 */
function parseAcceptLanguageSorted(header) {
    const raw = (header || '').trim();
    if (!raw) return [];
    const entries = raw.split(',').map((part, index) => {
        const bits = part
            .trim()
            .split(';')
            .map((b) => b.trim());
        const lang = (bits[0] || '').toLowerCase();
        let q = 1;
        for (let i = 1; i < bits.length; i++) {
            const [k, v] = bits[i].split('=').map((s) => s.trim());
            if (k === 'q') {
                const n = parseFloat(v);
                if (!Number.isNaN(n)) q = n;
            }
        }
        return { lang, q, index };
    });
    return entries.sort((a, b) => {
        if (b.q !== a.q) return b.q - a.q;
        return a.index - b.index;
    });
}

/**
 * Idioma que declara el navegador (solo es / en). Si el header lista otros idiomas primero,
 * se sigue buscando hasta encontrar es o en; si no hay ninguno, null.
 */
function browserPreferredLang(req) {
    const sorted = parseAcceptLanguageSorted(req.headers['accept-language']);
    for (const { lang } of sorted) {
        const base = lang.split('-')[0];
        if (base === 'es') return DEFAULT_LANG;
        if (base === 'en') return EN_LANG;
    }
    return null;
}

/** Prioridad: 1) Cookie site_lang (solo vía /prefer-es o /prefer-en — elección explícita).
 * 2) Accept-Language si declara español o inglés.
 * 3) Español por defecto.
 *
 * No se escribe la cookie al “solo visitar” /en o /nosotros: evita mezclar idiomas y
 * que un enlace EN fije inglés para quien prefiere español hasta que elija en el menú.
 */
function detectPreferredLang(req) {
    const cookie = getCookieValue(req, COOKIE_LANG);
    if (cookie === EN_LANG || cookie === DEFAULT_LANG) return cookie;

    const fromBrowser = browserPreferredLang(req);
    if (fromBrowser !== null) return fromBrowser;

    return DEFAULT_LANG;
}

/** Redirección tras /prefer-*: solo rutas internas (/foo, /en/bar, con ?query opcional). */
function safeRedirectTarget(raw) {
    if (raw == null || typeof raw !== 'string') return null;
    let t = raw.trim();
    if (!t.startsWith('/') || t.startsWith('//')) return null;
    if (t.includes('://')) return null;
    if (/[\r\n]/.test(t)) return null;
    const q = t.indexOf('?');
    const pathPart = q === -1 ? t : t.slice(0, q);
    if (pathPart.includes('..')) return null;
    return t;
}

function getNextParam(req) {
    const n = req.query.next;
    if (Array.isArray(n)) return safeRedirectTarget(String(n[0]));
    if (typeof n === 'string') return safeRedirectTarget(n);
    return null;
}

const COOKIE_OPTS = { maxAge: 365 * 24 * 60 * 60 * 1000, sameSite: 'lax', path: '/' };

/** site_lang solo se escribe en /prefer-es y /prefer-en. El resto del sitio usa la cookie (si existe) o Accept-Language. */
/**
 * Si el usuario ya eligió idioma (cookie), la URL debe coincidir: /en/... solo con inglés;
 * sin prefijo solo español. Evita mezclar páginas EN con rutas ES por enlaces relativos.
 */
function redirectUrlToMatchLangCookie(req, res, next) {
    if (req.method !== 'GET') return next();
    const ua = req.headers['user-agent'] || '';
    if (isCrawlerUA(ua)) return next();

    const cookie = getCookieValue(req, COOKIE_LANG);
    if (cookie !== DEFAULT_LANG && cookie !== EN_LANG) return next();

    const pathOnly = req.path || '/';

    if (
        pathOnly.startsWith('/css') ||
        pathOnly.startsWith('/js') ||
        pathOnly.startsWith('/img_video') ||
        pathOnly.startsWith('/cookies') ||
        pathOnly === '/favicon.ico' ||
        pathOnly === '/sitemap.xml' ||
        pathOnly === '/robots.txt' ||
        pathOnly === '/prefer-es' ||
        pathOnly === '/prefer-en'
    ) {
        return next();
    }

    let targetPath = null;
    if (cookie === DEFAULT_LANG) {
        if (pathOnly === '/en' || pathOnly === '/en/') targetPath = '/';
        else if (pathOnly.startsWith('/en/')) targetPath = pathOnly.slice('/en'.length) || '/';
    } else if (cookie === EN_LANG) {
        if (pathOnly === '/' || pathOnly === '') targetPath = '/en';
        else if (!pathOnly.startsWith('/en')) targetPath = '/en' + pathOnly;
    }

    if (targetPath != null) {
        const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
        const combined = targetPath + query;
        const safe = safeRedirectTarget(combined);
        if (safe) return res.redirect(302, safe);
    }
    next();
}

function resolvePagePath(lang, page) {
    const htmlRoot = path.join(SITE_DIR, 'html');
    const fileName = `${page}.html`;

    if (lang === EN_LANG) {
        const enPath = path.join(htmlRoot, EN_LANG, fileName);
        if (fs.existsSync(enPath)) return enPath;
        // fallback: si aún no existe el espejo EN, servir ES
        const esPath = path.join(htmlRoot, fileName);
        if (fs.existsSync(esPath)) return esPath;
        return enPath;
    }

    return path.join(htmlRoot, fileName);
}

function sendHtmlPage(lang, page, res) {
    const filePath = resolvePagePath(lang, page);
    if (fs.existsSync(filePath)) return res.sendFile(filePath);
    const notFound = resolvePagePath(lang, '404');
    if (fs.existsSync(notFound)) return res.status(404).sendFile(notFound);
    return res.status(404).send('Página no encontrada');
}

// Servir archivos estáticos SOLO desde subcarpetas específicas
// Esto evita que express.static intercepte las rutas HTML
app.use('/css', express.static(path.join(SITE_DIR, 'css')));
app.use('/js', express.static(path.join(SITE_DIR, 'js')));
// Imágenes y vídeos con la misma caché de 1 día que usa el despliegue en S3 (antes los .mp4 iban con no-store)
app.use('/img_video', express.static(path.join(SITE_DIR, 'img_video'), { maxAge: '1d' }));
app.use('/cookies', express.static(path.join(SITE_DIR, 'cookies')));

app.use(redirectUrlToMatchLangCookie);

/** Isotipo oficial de marca (img_video/brand/favicon-192.png). */
function resolveFaviconFilePath() {
    const full = path.join(SITE_DIR, 'img_video', 'brand', 'favicon-192.png');
    return fs.existsSync(full) ? full : null;
}

app.get('/favicon.ico', (req, res) => {
    const filePath = resolveFaviconFilePath();
    if (!filePath) return res.status(404).end();
    res.type('image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.sendFile(filePath);
});

// La página de proyectos pasó al inicio (misma regla que docker/nginx/default.conf)
app.get(
    /^(\/en)?\/(?:proyectos|proyectos-ciudades|proyectos-industria|proyecto-detalle)(?:\.html|\/)?$/,
    (req, res) => {
        const i = req.url.indexOf('?');
        res.redirect(301, `${req.params[0] || '/'}${i === -1 ? '' : req.url.slice(i)}#proyectos`);
    }
);

// Rutas EN primero (detección de idioma: cookie site_lang > Accept-Language; ver /prefer-es, /prefer-en)
app.get('/en', (req, res) => {
    return sendHtmlPage(EN_LANG, 'index', res);
});

// Artículos del blog: /blog/<slug> y /en/blog/<slug>
const SLUG = /^[a-z0-9-]+$/;
app.get('/en/blog/:slug', (req, res) => {
    const { slug } = req.params;
    return sendHtmlPage(EN_LANG, SLUG.test(slug) ? `blog/${slug}` : '404', res);
});
app.get('/blog/:slug', (req, res) => {
    const { slug } = req.params;
    return sendHtmlPage(DEFAULT_LANG, SLUG.test(slug) ? `blog/${slug}` : '404', res);
});

app.get('/en/:page.html', (req, res) => {
    const page = req.params.page;
    return sendHtmlPage(EN_LANG, page, res);
});

app.get('/en/:page', (req, res) => {
    const page = req.params.page;
    if (page === 'css' || page === 'js' || page === 'img_video' || page === 'cookies') {
        return res.status(404).send('No encontrado');
    }
    return sendHtmlPage(EN_LANG, page, res);
});

// Ruta principal - redirigir a index.html (con detección de idioma)
app.get('/', (req, res) => {
    const ua = req.headers['user-agent'] || '';
    const preferred = detectPreferredLang(req);

    if (preferred === EN_LANG && !isCrawlerUA(ua)) {
        return res.redirect(302, '/en');
    }
    return sendHtmlPage(DEFAULT_LANG, 'index', res);
});

// SEO: sitemap y robots
app.get('/sitemap.xml', (req, res) => {
    res.type('application/xml');
    res.sendFile(path.join(SITE_DIR, 'sitemap.xml'));
});
app.get('/robots.txt', (req, res) => {
    res.type('text/plain');
    res.sendFile(path.join(SITE_DIR, 'robots.txt'));
});

// Fijar idioma a propósito (útil si quedó cookie vieja o quieres forzar ES/EN)
app.get('/prefer-es', (req, res) => {
    res.cookie(COOKIE_LANG, DEFAULT_LANG, COOKIE_OPTS);
    const next = getNextParam(req);
    if (next) return res.redirect(302, next);
    return res.redirect(302, '/');
});
app.get('/prefer-en', (req, res) => {
    res.cookie(COOKIE_LANG, EN_LANG, COOKIE_OPTS);
    const next = getNextParam(req);
    if (next) return res.redirect(302, next);
    return res.redirect(302, '/en');
});

// Rutas para archivos HTML con extensión (ej: /nosotros.html, /ciudades.html)
app.get('/:page.html', (req, res) => {
    const page = req.params.page;
    const ua = req.headers['user-agent'] || '';
    const preferred = detectPreferredLang(req);

    if (preferred === EN_LANG && !isCrawlerUA(ua) && page !== 'en') {
        return res.redirect(302, `/en/${page}`);
    }

    return sendHtmlPage(DEFAULT_LANG, page, res);
});

// Rutas para páginas sin extensión .html (ej: /ciudades, /nosotros)
app.get('/:page', (req, res) => {
    const page = req.params.page;

    // Excluir rutas de archivos estáticos
    if (page === 'css' || page === 'js' || page === 'img_video') {
        return res.status(404).send('No encontrado');
    }

    const ua = req.headers['user-agent'] || '';
    const preferred = detectPreferredLang(req);

    if (preferred === EN_LANG && !isCrawlerUA(ua) && page !== 'en') {
        return res.redirect(302, `/en/${page}`);
    }

    return sendHtmlPage(DEFAULT_LANG, page, res);
});

// Errores: respuesta genérica, sin stack trace ni rutas del servidor
// Express reconoce un manejador de errores por sus 4 argumentos
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
    const status = err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ ok: false, error: status === 500 ? 'Error interno' : 'Solicitud inválida' });
});

// Iniciar servidor
app.listen(PORT, () => {
    console.log(`🚀 Servidor corriendo en http://localhost:${PORT}`);
    console.log(`📁 Sirviendo archivos desde: ${path.join(SITE_DIR)}`);
});
