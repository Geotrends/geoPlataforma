import js from '@eslint/js';
import globals from 'globals';

export default [
    { ignores: ['dist/**', '.build/**', 'cms/**', 'node_modules/**', 'public/js/**/*.min.js', 'bitacora.md'] },
    js.configs.recommended,
    {
        // Scripts del navegador (clásicos, comparten globales)
        files: ['public/**/*.js'],
        languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...globals.browser, gtag: 'readonly' } },
        rules: {
            'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
            'no-empty': ['error', { allowEmptyCatch: true }],
        },
    },
    {
        // Datos: declaran globales que consume proyectos.js
        files: ['public/html/proyectos/data/*.js'],
        rules: { 'no-unused-vars': 'off' },
    },
    {
        // Node: servidor local, build, scripts, pruebas
        files: ['server.js', 'scripts/**/*.{js,mjs}', 'tests/**/*.{js,mjs}', '*.config.{js,mjs}', '*.cjs'],
        languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs', globals: { ...globals.node } },
    },
    { files: ['scripts/**/*.mjs', 'tests/**/*.mjs', '*.config.mjs'], languageOptions: { sourceType: 'module' } },
    {
        // Servicio de respaldos, analítica y herramientas de documentación (Node, módulos)
        files: ['respaldos/**/*.mjs', 'docker/**/*.mjs', 'docs/**/*.mjs'],
        languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: { ...globals.node } },
    },
];
