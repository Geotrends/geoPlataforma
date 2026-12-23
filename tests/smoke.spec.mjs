/* global document, getComputedStyle */
import { test, expect } from '@playwright/test';

const PAGES = [
    '/',
    '/nosotros',
    '/proyectos',
    '/contacto',
    '/blog',
    '/blog/tesoro-datos-monetizar',
    '/politicas-privacidad',
    '/representaciones-distribucion',
    '/trabaja-con-nosotros',
    '/ciudades',
    '/industria',
];

for (const lang of ['', '/en']) {
    for (const page of PAGES) {
        test(`carga sin errores ni recursos rotos: ${lang}${page}`, async ({ page: pg }) => {
            const bad = [];
            const errors = [];
            pg.on('response', (r) => r.status() >= 400 && bad.push(`${r.status()} ${r.url()}`));
            pg.on('pageerror', (e) => errors.push(e.message));
            await pg.goto(lang + page, { waitUntil: 'networkidle' });
            await expect(pg.locator('main#main')).toHaveCount(1);
            await expect(pg.locator('h1').first()).toBeVisible();
            expect(bad).toEqual([]);
            // ViewTransition: aborto benigno del navegador al navegar mientras hay una transición
            expect(errors.filter((m) => !/ViewTransition/.test(m))).toEqual([]);
        });
    }
}

test('CSS/JS salen con hash y sin @import encadenados', async ({ page }) => {
    const css = [];
    page.on('request', (r) => /\.(css|js)$/.test(r.url()) && css.push(new URL(r.url()).pathname));
    await page.goto('/', { waitUntil: 'networkidle' });
    const local = css.filter((p) => !p.includes('/fonts/'));
    expect(local.length).toBeGreaterThan(0);
    for (const p of local) expect(p).toMatch(/\.[0-9a-f]{10}\.(css|js)$/);
    expect(css.filter((p) => p.endsWith('.css')).length).toBeLessThanOrEqual(4);
});

test('navegación desde el menú principal', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.locator('#nav-links').getByRole('link', { name: 'Proyectos' }).click();
    await expect(page).toHaveURL(/proyectos/);
    await page.locator('#nav-links').getByRole('link', { name: 'Contacto' }).click();
    await expect(page).toHaveURL(/contacto/);
});

test('menú móvil abre y cierra con Escape', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/');
    const burger = page.locator('#nav-hamburger');
    await burger.click();
    await expect(burger).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(burger).toHaveAttribute('aria-expanded', 'false');
});

test('cambio de idioma ES → EN conserva la página', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/contacto');
    await page
        .locator('.nav-lang-option[lang="en"]')
        .first()
        .evaluate((a) => a.click());
    await expect(page).toHaveURL(/\/en\/contacto/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('proyectos: filtro por chip, búsqueda y estado vacío', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/proyectos', { waitUntil: 'networkidle' });
    const visibles = () => page.locator('.proyecto-card:visible').count();
    const todos = await visibles();
    expect(todos).toBeGreaterThan(3);

    await page.locator('.proyectos-tags-top [data-servicio="webgis"]').click();
    const filtrados = await visibles();
    expect(filtrados).toBeGreaterThan(0);
    expect(filtrados).toBeLessThan(todos);
    await expect(page.locator('.proyectos-tags-top [data-servicio="webgis"]')).toHaveAttribute('aria-pressed', 'true');

    await page.locator('.proyectos-tags-top [data-servicio="all"]').click();
    const input = page.locator('.proyectos-search-bar .search-input');
    await input.fill('REFINERÍA');
    await expect.poll(visibles).toBe(1);
    await expect(page).toHaveURL(/q=/);
    await input.fill('xyzabc');
    await expect.poll(visibles).toBe(0);
    await expect(page.locator('#proyectos-empty-message')).toContainText('xyzabc');
});

test('proyectos: ?proyecto=slug abre el panel y Escape lo cierra', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/proyectos?proyecto=arclad', { waitUntil: 'networkidle' });
    const panel = page.locator('#proyecto-panel');
    await expect(panel).not.toHaveAttribute('inert', /.*/);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveAttribute('inert', /.*/);
});

test('formulario de contacto: validación y envío (Web3Forms simulado)', async ({ page }) => {
    let enviado = null;
    await page.route('https://api.web3forms.com/submit', async (route) => {
        enviado = route.request().postData();
        await route.fulfill({ json: { success: true } });
    });
    await page.goto('/contacto', { waitUntil: 'networkidle' });
    await page.locator('.contacto-submit').click();
    await expect(page.locator('#contacto-nombre-error')).toBeVisible();
    await expect(page.locator('#contacto-nombre')).toBeFocused();
    expect(enviado).toBeNull();

    await page.locator('#contacto-nombre').fill('Ana Prueba');
    await page.locator('#contacto-email').fill('ana@example.com');
    await page.locator('.contacto-submit').click();
    await expect(page.locator('.contacto-form-mensaje')).not.toBeEmpty();
    expect(enviado).toContain('ana@example.com');
});

test('cookies: GA4 no carga sin consentimiento y sí tras Aceptar', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    const ga = [];
    await page.route(/googletagmanager|google-analytics/, (route) => {
        ga.push(route.request().url());
        route.abort();
    });
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('#cookie-banner-accept')).toBeFocused();
    expect(ga).toEqual([]);
    await page.locator('#cookie-banner-accept').click();
    await expect.poll(() => ga.length).toBeGreaterThan(0);
    await ctx.close();
});

test('404 real en rutas inexistentes (ES y EN)', async ({ page }) => {
    for (const [url, titulo] of [
        ['/no-existe', /no encontrada/i],
        ['/en/no-existe', /not found/i],
    ]) {
        const res = await page.goto(url);
        expect(res.status()).toBe(404);
        await expect(page).toHaveTitle(titulo);
    }
});

test('proyecto-detalle redirige a proyectos conservando la query', async ({ page }) => {
    await page.goto('/proyecto-detalle.html?proyecto=arclad', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/proyectos(\.html)?\?proyecto=arclad/);
});

test('marca: logo oficial en navbar (≥177 px en escritorio), Inter y sin Kumbh Sans', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const logo = page.locator('.navbar .logo-img');
    await expect(logo).toBeVisible();
    expect(await logo.evaluate((img) => img.currentSrc)).toContain('logo-negativo');
    expect((await logo.boundingBox()).width).toBeGreaterThanOrEqual(177);
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain('Inter');
    const css = await page.evaluate(async () => {
        const hrefs = [...document.querySelectorAll('link[rel=stylesheet]')].map((l) => l.href);
        return (await Promise.all(hrefs.map((h) => fetch(h).then((r) => r.text())))).join('\n');
    });
    expect(css.toLowerCase()).not.toContain('kumbh');
    expect(css).not.toContain('invert(1) !important; /* Logo');
});

test('marca: en móvil el navbar usa solo el isotipo', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const logo = page.locator('.navbar .logo-img');
    expect(await logo.evaluate((img) => img.currentSrc)).toContain('isotipo-lime');
});

test('tema: oscuro por defecto, alterna a claro, persiste y no usa script inline', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await page.locator('head script:not([src]):not([type])').count()).toBe(0);
    const btn = page.locator('.nav-theme-btn');
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
    await btn.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(btn).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('si el navegador bloquea el autoplay, la portada sigue visible y el video arranca al tocar la página', async ({
    page,
}) => {
    /* global window, HTMLMediaElement, MutationObserver */
    // Como Safari en un iPhone en modo de bajo consumo: play() solo funciona dentro de un gesto
    await page.addInitScript(() => {
        const play = HTMLMediaElement.prototype.play;
        let gesto = false;
        for (const tipo of ['touchend', 'click'])
            window.addEventListener(
                tipo,
                () => {
                    gesto = true;
                    setTimeout(() => (gesto = false));
                },
                true
            );
        HTMLMediaElement.prototype.play = function () {
            return gesto ? play.call(this) : Promise.reject(new DOMException('bloqueado', 'NotAllowedError'));
        };
        // Sin esto el atributo autoplay arranca el video sin pasar por play()
        new MutationObserver(() =>
            document.querySelectorAll('video[autoplay]').forEach((v) => v.removeAttribute('autoplay'))
        ).observe(document, { childList: true, subtree: true });
    });
    await page.goto('/');
    const video = page.locator('.hero-video-bg');
    const boton = page.locator('.motion-toggle');
    await expect(boton).toHaveAttribute('aria-pressed', 'true'); // ofrece reproducir
    await expect(video).toBeVisible();
    await expect(video).toHaveAttribute('poster', /.+/);
    expect(await video.evaluate((v) => v.paused)).toBe(true);

    await page.locator('.hero-title').click();
    await expect.poll(() => video.evaluate((v) => !v.paused)).toBe(true);
    await expect(boton).toHaveAttribute('aria-pressed', 'false');
});
