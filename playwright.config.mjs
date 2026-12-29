import { defineConfig } from '@playwright/test';

// Las pruebas corren contra la salida del build (dist/), servida con server.js (SITE_DIR=dist).
// Con BASE_URL=http://localhost:8080 corren contra ese servidor (el contenedor de nginx) y no se levanta server.js.
// Usan el Chrome instalado en el sistema (en CI de GitHub ya viene en ubuntu-latest).
const PORT = process.env.TEST_PORT || 3120;
const EXTERNAL = process.env.BASE_URL;

export default defineConfig({
    testDir: 'tests',
    timeout: 30_000,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['github'], ['list']] : 'list',
    use: {
        baseURL: EXTERNAL || `http://localhost:${PORT}`,
        channel: 'chrome',
        locale: 'es-CO', // el servidor local redirige a /en según Accept-Language
        // Sin banner de cookies tapando la página; los tests de consentimiento lo sobrescriben.
        storageState: {
            cookies: [{ name: 'geo_cookie_consent', value: 'rejected', domain: 'localhost', path: '/', expires: -1 }],
            origins: [],
        },
    },
    webServer: EXTERNAL
        ? undefined
        : {
              command: 'node server.js',
              env: { SITE_DIR: 'dist', PORT: String(PORT) },
              url: `http://localhost:${PORT}/`,
              reuseExistingServer: !process.env.CI,
          },
});
