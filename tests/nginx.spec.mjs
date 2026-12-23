/**
 * Reglas de docker/nginx/default.conf. Solo corren contra el contenedor:
 *   BASE_URL=http://localhost:8080 npx playwright test
 */
import { test, expect } from '@playwright/test';

// Peticiones HTTP directas: sin la cookie de consentimiento de playwright.config.mjs
test.use({ storageState: { cookies: [], origins: [] } });
test.skip(!process.env.BASE_URL, 'requiere el contenedor (BASE_URL)');

const get = (request, url, headers = {}) => request.get(url, { maxRedirects: 0, headers });

test('rutas limpias, con .html y en inglés devuelven la misma página', async ({ request }) => {
    for (const [a, b] of [
        ['/', '/index.html'],
        ['/nosotros', '/nosotros.html'],
        ['/en', '/en/'],
        ['/en/nosotros', '/en/nosotros.html'],
    ]) {
        const [ra, rb] = [await get(request, a), await get(request, b)];
        expect(ra.status(), a).toBe(200);
        expect(rb.status(), b).toBe(200);
        expect(await ra.text()).toBe(await rb.text());
    }
});

test('la barra final redirige a la ruta limpia, relativa y con la query', async ({ request }) => {
    const r = await get(request, '/nosotros/?a=1');
    expect(r.status()).toBe(301);
    expect(r.headers().location).toBe('/nosotros?a=1');
});

test('las páginas antiguas de proyectos redirigen al carrusel del inicio', async ({ request }) => {
    for (const [url, destino] of [
        ['/proyectos', '/#proyectos'],
        ['/proyectos/', '/#proyectos'],
        ['/proyectos.html?servicio=iot', '/?servicio=iot#proyectos'],
        ['/proyecto-detalle.html?proyecto=arclad', '/?proyecto=arclad#proyectos'],
        ['/en/proyectos-ciudades', '/en#proyectos'],
    ]) {
        const r = await get(request, url);
        expect(r.status(), url).toBe(301);
        expect(r.headers().location, url).toBe(destino);
    }
});

test('una ruta manipulada no redirige fuera ni inyecta cabeceras', async ({ request, baseURL }) => {
    for (const path of ['//evil.com/', '/a%0d%0aX-Inyectada:1/']) {
        const r = await get(request, baseURL.replace(/\/$/, '') + path);
        expect(r.status(), path).toBe(404);
        expect(r.headers().location).toBeUndefined();
        expect(r.headers()['x-inyectada']).toBeUndefined();
    }
});

test('no redirige por idioma del navegador', async ({ request }) => {
    const r = await get(request, '/nosotros', { 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'site_lang=en' });
    expect(r.status()).toBe(200);
    expect(await r.text()).toContain('<html lang="es"');
});

test('404 real en el idioma de la ruta, también para archivos', async ({ request }) => {
    for (const [url, lang] of [
        ['/no-existe', 'es'],
        ['/img_video/no-existe.png', 'es'],
        ['/en/no-existe', 'en'],
    ]) {
        const r = await get(request, url);
        expect(r.status(), url).toBe(404);
        expect(await r.text()).toContain(`<html lang="${lang}"`);
    }
});

test('caché según el tipo de archivo', async ({ request }) => {
    const html = await get(request, '/');
    const css = (await html.text()).match(/href="[^"]*?(css\/index\.[0-9a-f]{10}\.css)"/)[1];
    for (const [url, cache] of [
        ['/', 'public, max-age=300, must-revalidate'],
        ['/en/nosotros', 'public, max-age=300, must-revalidate'],
        [`/${css}`, 'public, max-age=31536000, immutable'],
        ['/img_video/brand/favicon-32.png', 'public, max-age=86400'],
        ['/css/fonts/inter/inter-latin-wght-normal.woff2', 'public, max-age=86400'],
        ['/version.json', 'no-store'],
        ['/no-existe.png', 'public, max-age=300, must-revalidate'], // un 404 no se guarda un día
    ]) {
        expect((await get(request, url)).headers()['cache-control'], url).toBe(cache);
    }
});

test('cabeceras de seguridad en páginas, archivos y errores', async ({ request }) => {
    for (const url of ['/', '/img_video/brand/favicon-32.png', '/no-existe']) {
        const h = (await get(request, url)).headers();
        expect(h['x-content-type-options'], url).toBe('nosniff');
        expect(h['x-frame-options'], url).toBe('SAMEORIGIN');
        expect(h['referrer-policy'], url).toBe('strict-origin-when-cross-origin');
        expect(h['permissions-policy'], url).toContain('camera=()');
        expect(h['strict-transport-security'], url).toContain('max-age=31536000');
        expect(h['content-security-policy-report-only'], url).toContain("default-src 'self'");
        expect(h.server, url).toBe('nginx'); // sin número de versión
    }
});

test('comprime texto también detrás de un proxy', async ({ request }) => {
    const r = await get(request, '/', { 'Accept-Encoding': 'gzip', Via: '1.1 cloudfront' });
    expect(r.headers()['content-encoding']).toBe('gzip');
});

test('los vídeos aceptan peticiones por rango', async ({ request }) => {
    const r = await get(request, '/img_video/home/hero.mp4', { Range: 'bytes=0-99' });
    expect(r.status()).toBe(206);
    expect((await r.body()).length).toBe(100);
});

test('los proyectos y sus imágenes se sirven', async ({ request }) => {
    // Los datos de los proyectos ya van dentro del HTML (los genera el build con el contenido del CMS)
    const html = await (await get(request, '/')).text();
    expect(html.match(/data-proyecto-ano="/g)?.length ?? 0).toBeGreaterThan(0);
    const medios = [...new Set([...html.matchAll(/src="(\/img_video\/[^"]+)"/g)].map((m) => m[1]))];
    expect(medios.length).toBeGreaterThan(0);
    // Range: no baja los videos completos
    for (const src of medios)
        expect([200, 206], src).toContain((await get(request, src, { Range: 'bytes=0-99' })).status());
});

test('version.json identifica el build', async ({ request }) => {
    const v = await (await get(request, '/version.json')).json();
    expect(v.commit).toBeTruthy();
    expect(Number.isNaN(Date.parse(v.builtAt))).toBe(false);
});
