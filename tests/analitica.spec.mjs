import { test, expect } from '@playwright/test';

const SITIO = 'https://geotrends.co';
// Hace de Umami: expone track como el script real y envía cada evento a /m/api/send
const UMAMI_FALSO = `window.umami = { track: (f) => fetch('/m/api/send', { method: 'POST', keepalive: true,
    body: JSON.stringify(f({ website: document.currentScript?.dataset.websiteId, referrer: document.referrer })) }) };`;

/** Abre el sitio de prueba como si fuera geotrends.co y guarda lo que se envía a la analítica. */
const abrir = async (browser, baseURL, { decision, origen = SITIO } = {}) => {
    const cookies = decision
        ? [{ name: 'geo_cookie_consent', value: decision, domain: new URL(origen).hostname, path: '/' }]
        : [];
    const ctx = await browser.newContext({ storageState: { cookies, origins: [] } });
    const enviados = [];
    const pedidos = [];
    await ctx.route(/googletagmanager|google-analytics|youtube|google\.com/, (r) => r.abort());
    if (origen === SITIO)
        await ctx.route(`${SITIO}/**`, async (r) => {
            const { pathname, search } = new URL(r.request().url());
            await r.fulfill({ response: await r.fetch({ url: baseURL + pathname + search }) });
        });
    await ctx.route('**/m/**', (r) => {
        pedidos.push(r.request().url());
        if (r.request().method() === 'POST') enviados.push(r.request().postDataJSON());
        return r.fulfill({
            contentType: 'text/javascript',
            body: r.request().method() === 'POST' ? '{}' : UMAMI_FALSO,
        });
    });
    return { ctx, page: await ctx.newPage(), enviados, pedidos, origen };
};
/** Al cerrar puede haber imágenes o videos a medio bajar: que su error no tumbe la prueba. */
const cerrar = async (ctx) => {
    await ctx.unrouteAll({ behavior: 'ignoreErrors' });
    await ctx.close();
};
const elementos = (enviados) => enviados.filter((e) => e.name).map((e) => `${e.name}: ${e.data.elemento}`);

test('sin decidir o rechazando no sale ninguna petición', async ({ browser, baseURL }) => {
    const { ctx, page, pedidos } = await abrir(browser, baseURL);
    await page.goto(`${SITIO}/nosotros`);
    await page.locator('#cookie-banner-reject').click();
    await page.locator('.footer-logo').click();
    await page.waitForLoadState('load');
    expect(pedidos).toEqual([]);
    await cerrar(ctx);
});

test('al aceptar se cuenta la visita, sin datos de la dirección salvo la campaña', async ({ browser, baseURL }) => {
    const { ctx, page, enviados } = await abrir(browser, baseURL);
    await page.goto(`${SITIO}/nosotros?correo=ana@example.com&utm_source=linkedin#x`);
    await page.locator('#cookie-banner-accept').click();
    await expect.poll(() => enviados.length).toBe(1);
    expect(enviados[0].name).toBeUndefined();
    expect(enviados[0].url).toBe('/nosotros?utm_source=linkedin');
    expect(JSON.stringify(enviados)).not.toContain('ana@example.com');
    await cerrar(ctx);
});

test('los clics llegan con tipo, nombre, sección y página, aunque cambien de página', async ({ browser, baseURL }) => {
    const { ctx, page, enviados } = await abrir(browser, baseURL, { decision: 'accepted' });
    await page.goto(`${SITIO}/`);
    await expect.poll(() => enviados.length).toBe(1);
    await page.locator('.geotrends-cta').click();
    await page.waitForURL(/nosotros/);
    await expect
        .poll(() => elementos(enviados))
        .toContainEqual(expect.stringMatching(/^Enlace: Conoce más · StartUp de Base Tecnológica · \/$/));
    await page.locator('.footer-call').evaluate((a) => {
        a.addEventListener('click', (e) => e.preventDefault());
        a.click();
    });
    await expect.poll(() => elementos(enviados)).toContainEqual('Llamada: Llamar · Pie de página · /nosotros');
    await page.goto(`${SITIO}/`);
    // La sección es la del carrusel, no el título de la tarjeta vecina
    await page.locator('.proyecto-card-link').nth(1).click();
    await expect(page.locator('#proyecto-modal')).toBeVisible();
    await expect
        .poll(() => elementos(enviados).at(-1))
        .toMatch(/^Proyecto: Ver detalle: .+ · Proyectos Que Transforman Territorios · \/$/);
    await cerrar(ctx);
});

test('el formulario registra que se envió, nunca lo que se escribió', async ({ browser, baseURL }) => {
    const { ctx, page, enviados } = await abrir(browser, baseURL, { decision: 'accepted' });
    await ctx.route('https://api.web3forms.com/**', (r) => r.fulfill({ json: { success: true } }));
    await page.goto(`${SITIO}/contacto`);
    await page.locator('#contacto-nombre').fill('Ana Secreta');
    await page.locator('#contacto-email').fill('ana@example.com');
    await page.locator('#contacto-autorizacion').check();
    await page.locator('.contacto-submit').click();
    await expect.poll(() => elementos(enviados)).toContainEqual('Formulario enviado: Formulario de contacto');
    expect(JSON.stringify(enviados)).not.toMatch(/Secreta|ana@example/);
    await cerrar(ctx);
});

test('desde el pie se puede cambiar de opinión y la medición se detiene', async ({ browser, baseURL }) => {
    const { ctx, page, enviados } = await abrir(browser, baseURL, { decision: 'accepted' });
    await page.goto(`${SITIO}/nosotros`);
    await expect.poll(() => enviados.length).toBe(1);
    const preferencias = page.locator('.cookie-preferencias');
    await preferencias.click();
    await page.locator('#cookie-banner-reject').click();
    await expect(preferencias).toBeFocused();
    const antes = enviados.length;
    await page.locator('.footer-logo').click();
    await page.waitForLoadState('load');
    expect(enviados.length).toBe(antes);
    await cerrar(ctx);
});

test('fuera del sitio público no se mide, ni siquiera aceptando', async ({ browser, baseURL }) => {
    const { ctx, page, pedidos } = await abrir(browser, baseURL, { decision: 'accepted', origen: baseURL });
    await page.goto(`${baseURL}/nosotros`);
    await page.locator('.footer-logo').click();
    await page.waitForLoadState('load');
    expect(pedidos).toEqual([]);
    await cerrar(ctx);
});
