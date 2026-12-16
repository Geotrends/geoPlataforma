// Con BASE_URL=http://localhost:8080 mide ese servidor (el contenedor de nginx); sin ella levanta server.js sobre dist/.
const BASE = process.env.BASE_URL || 'http://localhost:3130';
const server = process.env.BASE_URL
    ? {}
    : { startServerCommand: 'SITE_DIR=dist PORT=3130 node server.js', startServerReadyPattern: '3130' };

const min = (level, minScore) => [level, { minScore, aggregationMethod: 'median-run' }];

module.exports = {
    ci: {
        collect: {
            ...server,
            url: ['/', '/nosotros', '/proyectos', '/contacto'].map((p) => BASE + p),
            numberOfRuns: 2,
            settings: { preset: 'desktop', chromeFlags: '--no-sandbox --headless=new', locale: 'es' },
        },
        assert: {
            assertions: {
                'categories:performance': min('error', 0.9),
                'categories:accessibility': min('error', 0.95),
                'categories:best-practices': min('warn', 0.9),
                'categories:seo': min('warn', 0.9),
            },
        },
        upload: { target: 'filesystem', outputDir: '.lighthouseci' },
    },
};
