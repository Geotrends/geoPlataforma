/* global document, getComputedStyle */
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { pintar } from '../scripts/cms/plantilla.mjs';

const PAGES = [
    '/',
    '/nosotros',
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
    await expect(page).toHaveURL(/\/#proyectos$/);
    await expect(page.locator('#proyectos-titulo')).toBeInViewport();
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

test('proyectos: el carrusel muestra todos y los filtros lo controlan', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'load' });
    const visibles = () => page.locator('.proyecto-card:visible').count();
    const todos = await visibles();
    expect(todos).toBeGreaterThan(3);
    await expect(page.locator('.proyecto-card-title').first()).toHaveCSS('text-transform', 'uppercase');

    await page.locator('.proyectos-filtro[data-tipo="ciudades"]').click();
    const ciudades = await visibles();
    expect(ciudades).toBeGreaterThan(0);
    expect(ciudades).toBeLessThan(todos);
    // Solo quedan los servicios que tienen proyectos de ese tipo
    await expect(page.locator('.proyectos-filtro[data-servicio="holografia-acustica"]')).toBeHidden();

    const webgis = page.locator('.proyectos-filtro[data-servicio="webgis"]');
    await webgis.click();
    await expect(webgis).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/servicio=webgis/);
    expect(await visibles()).toBeLessThan(ciudades);

    await page.locator('.proyectos-filtro[data-tipo="all"]').click();
    expect(await visibles()).toBe(todos);
});

test('proyectos: el detalle se abre sobre el inicio y al cerrar devuelve el foco', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#proyectos', { waitUntil: 'load' });
    const modal = page.locator('#proyecto-modal');
    const primera = page.locator('.proyecto-card-link').first();
    await primera.click();
    await expect(modal).toBeVisible();
    await expect(page.locator('#proyecto-modal-title')).not.toBeEmpty();
    expect(new URL(page.url()).pathname).toBe('/');
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(primera).toBeFocused();
});

test('proyectos: «Ver proyectos» de un servicio llega al carrusel filtrado', async ({ page }) => {
    await page.goto('/ciudades', { waitUntil: 'load' });
    await page.locator('.section-card-proyectos-link[href*="servicio=iot"]').click();
    await expect(page.locator('.proyectos-filtro[data-servicio="iot"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#proyectos-titulo')).toBeInViewport();
});

test('portafolio de servicios: la franja abre su panel visible, y se cierra con la X', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#servicios', { waitUntil: 'load' });
    const titulo = page.locator('.wind-card-overlay').first();
    await titulo.focus();
    await page.keyboard.press('Enter');
    const cerrar = page.locator('.wind-card.expanded .wind-card-close');
    await expect(cerrar).toBeFocused();
    // Debajo del navbar fijo, no detrás
    const navbar = await page.locator('.navbar').boundingBox();
    await expect.poll(async () => (await cerrar.boundingBox()).y).toBeGreaterThan(navbar.y + navbar.height);
    const altos = await page
        .locator('.wind-card.expanded .wind-project-card')
        .evaluateAll((t) => t.map((e) => Math.round(e.getBoundingClientRect().height)));
    expect(altos).toHaveLength(3);
    expect(new Set(altos).size, altos.join()).toBe(1);
    await cerrar.click();
    await expect(page.locator('.wind-card.expanded')).toHaveCount(0);
    await expect(titulo).toBeFocused();
});

for (const tema of ['dark', 'light'])
    test(`servicios: el enlace a una ficha llega a ella sin que la tape el navbar (${tema})`, async ({ page }) => {
        await page.addInitScript((t) => localStorage.setItem('gt-theme', t), tema);
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto('/ciudades', { waitUntil: 'load' });
        const navbar = await page.locator('.navbar').boundingBox();
        const barra = await page.locator('#section-services-bar').boundingBox();
        expect(barra.y).toBeGreaterThanOrEqual(navbar.y + navbar.height);
        await page.locator('#section-services-bar a[href="#servicio-webgis"]').click();
        const ficha = page.locator('#servicio-webgis');
        await expect.poll(async () => Math.round((await ficha.boundingBox()).y)).toBeLessThan(200);
        expect((await ficha.boundingBox()).y).toBeGreaterThanOrEqual(navbar.y + navbar.height);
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
    // Sin autorización de datos no se envía nada
    await expect(page.locator('#contacto-autorizacion-error')).toBeVisible();
    await expect(page.locator('#contacto-autorizacion')).toBeFocused();
    expect(enviado).toBeNull();

    await page.locator('#contacto-autorizacion').check();
    await page.locator('.contacto-submit').click();
    await expect(page.locator('.contacto-form-mensaje')).not.toBeEmpty();
    expect(enviado).toContain('ana@example.com');
    // El correo lleva el texto que la persona aceptó, y la casilla vuelve a quedar sin marcar
    expect(enviado).toMatch(/name="autorizacion"\s+Autorizo a Geotrends .+ política de privacidad/);
    await expect(page.locator('#contacto-autorizacion')).not.toBeChecked();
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

test('las páginas de servicios tienen el mismo pie que las demás', async ({ page }) => {
    for (const idioma of ['', '/en']) {
        await page.goto(`${idioma}/contacto`);
        const pie = await page.locator('footer.footer .footer-content').innerText();
        for (const pagina of ['ciudades', 'industria']) {
            await page.goto(`${idioma}/${pagina}`);
            expect(await page.locator('footer.footer .footer-content').innerText()).toBe(pie);
            await expect(page.locator('#whatsapp-flotante')).toBeVisible(); // toma su enlace del pie
        }
    }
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

test('las páginas antiguas de proyectos llevan al carrusel conservando la query', async ({ page }) => {
    for (const [vieja, nueva] of [
        ['/proyecto-detalle.html?proyecto=arclad', '/?proyecto=arclad#proyectos'],
        ['/en/proyectos?proyecto=arclad', '/en?proyecto=arclad#proyectos'],
    ]) {
        await page.goto(vieja, { waitUntil: 'load' });
        expect(page.url().endsWith(nueva), page.url()).toBe(true);
        await expect(page.locator('#proyecto-modal')).toBeVisible();
    }
});

test('marca: logo oficial en navbar (≥177 px en escritorio), Inter y sin Kumbh Sans', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const logo = page.locator('.navbar .solo-oscuro .logo-img');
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
    const logo = page.locator('.navbar .solo-oscuro .logo-img');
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
    // Paleta «arena y terracota»: lienzo blanco cálido y navbar blanco con el logo a color
    for (const ruta of ['/nosotros', '/blog', '/ciudades']) {
        await page.goto(ruta);
        await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(253, 251, 247)');
        await expect(page.locator('.nav-container')).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.94)');
        await expect(page.locator('.navbar .solo-claro .logo-img')).toBeVisible();
        await expect(page.locator('.navbar .solo-oscuro .logo-img')).toBeHidden();
    }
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

test('texto: los párrafos largos van justificados; títulos y tarjetas, no', async ({ page }) => {
    const alineado = async (ruta, casos) => {
        await page.goto(ruta);
        for (const [selector, valor] of casos)
            await expect(page.locator(selector).first(), selector).toHaveCSS('text-align', valor);
    };
    await alineado('/', [
        ['.geotrends-text', 'justify'],
        ['.wind-text', 'justify'],
        ['.proyecto-card-desc', 'left'],
        ['.wind-project-card-desc', 'left'],
    ]);
    await alineado('/nosotros', [['.about-panel-body p', 'justify']]);
    await alineado('/ciudades', [
        ['.section-card-desc p', 'justify'],
        ['.section-card-desc-title', 'start'],
    ]);
});

test('logos: uno por tema en portada, navbar, pie y 404', async ({ page }) => {
    const LOGOS = {
        '/': ['.hero-logo-img', '.navbar picture', '.footer-logo-img'],
        '/no-existe': ['.error-page-logo img'],
    };
    for (const [tema, visible, oculto] of [
        ['dark', 'solo-oscuro', 'solo-claro'],
        ['light', 'solo-claro', 'solo-oscuro'],
    ]) {
        await page.goto('/');
        await page.evaluate((t) => localStorage.setItem('gt-theme', t), tema);
        for (const [ruta, logos] of Object.entries(LOGOS)) {
            await page.goto(ruta);
            for (const logo of logos) {
                await expect(page.locator(`${logo}.${visible}`)).toBeVisible();
                await expect(page.locator(`${logo}.${oculto}`)).toBeHidden();
            }
        }
    }
});

test('logos: todos se cambian desde el CMS, uno por tema', () => {
    const logosDe = (archivo, imagenes) =>
        [
            ...pintar(fs.readFileSync(archivo, 'utf8'), { textos: {}, imagenes, listas: {} }).matchAll(
                /(?:src|srcset)="(\/img_video\/cms\/[^"]*)"/g
            ),
        ].map((m) => m[1]);
    const CLAVES = {
        inicio: ['hero/imagen', 'hero/imagen-claro'],
        global: ['', '-claro', '-movil', '-movil-claro']
            .map((x) => `global-menu/logo${x}`)
            .concat('global-pie/logo', 'global-pie/logo-claro'),
        error: ['error-page-logo/imagen', 'error-page-logo/imagen-claro'],
    };
    const imagenes = Object.fromEntries(
        Object.values(CLAVES)
            .flat()
            .map((c) => [c, { ruta: `/img_video/cms/${c.replace('/', '_')}.webp`, ancho: 300, alto: 100 }])
    );
    const rutas = (claves) => claves.map((c) => imagenes[c].ruta).sort();
    for (const dir of ['public/html', 'public/html/en']) {
        expect(logosDe(`${dir}/index.html`, imagenes).sort()).toEqual(rutas([...CLAVES.inicio, ...CLAVES.global]));
        expect(logosDe(`${dir}/404.html`, imagenes).sort()).toEqual(rutas(CLAVES.error));
        for (const f of ['nosotros.html', 'blog.html', ...fs.readdirSync(`${dir}/blog`).map((x) => `blog/${x}`)])
            expect(logosDe(`${dir}/${f}`, imagenes).sort(), f).toEqual(rutas(CLAVES.global));
    }
    // Mientras el CMS no tenga el del modo claro, la portada usa el mismo en los dos
    const uno = imagenes['hero/imagen'];
    expect(logosDe('public/html/index.html', { 'hero/imagen': uno })).toEqual([uno.ruta, uno.ruta]);
});
