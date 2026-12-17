// Respaldo de Postgres y orden de despliegue. Sin dependencias web: solo node:http.
// Flujo: POST /publicar → pg_dump a S3 → (solo si salió bien) API de Dokploy → sitio nuevo.
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';
import { Upload } from '@aws-sdk/lib-storage';

const env = (nombre, porDefecto) => {
    const v = process.env[nombre] ?? porDefecto;
    if (v === undefined || v === '') throw new Error(`Falta la variable ${nombre}`);
    return v;
};

export const configuracion = () => ({
    secreto: env('RESPALDOS_SECRETO'),
    puerto: Number(env('RESPALDOS_PUERTO', '8090')),
    bucket: env('S3_BACKUPS_BUCKET'),
    clave: env('RESPALDOS_CLAVE', 'contenido/geotrends.dump'),
    region: env('AWS_REGION', 'us-east-1'),
    endpoint: process.env.S3_ENDPOINT || undefined,
    dokployUrl: env('DOKPLOY_URL').replace(/\/$/, ''),
    dokployToken: env('DOKPLOY_TOKEN'),
    dokployApp: env('DOKPLOY_APPLICATION_ID'),
    versionUrl: process.env.SITIO_VERSION_URL || '', // version.json del sitio en línea
    pgDump: process.env.PG_DUMP || 'pg_dump',
});

const iguales = (a, b) => {
    const x = Buffer.from(a);
    const y = Buffer.from(b);
    return x.length === y.length && timingSafeEqual(x, y);
};

/** Quien dispara el respaldo y el despliegue es solo Strapi, con el secreto compartido. */
export const crearServicio = (cfg, { s3 = null, pedir = fetch } = {}) => {
    const cliente =
        s3 ??
        new S3Client({
            region: cfg.region,
            credentials: fromNodeProviderChain(),
            ...(cfg.endpoint ? { endpoint: cfg.endpoint, forcePathStyle: true } : {}),
        });

    const estado = { fase: 'libre', pendiente: false, ultimo: null };
    let corriendo = null;

    const versionEnLinea = async () => {
        if (!cfg.versionUrl) return 'desconocida';
        try {
            const r = await pedir(cfg.versionUrl, { signal: AbortSignal.timeout(5000) });
            return r.ok ? ((await r.json()).commit ?? 'desconocida') : 'desconocida';
        } catch {
            return 'desconocida';
        }
    };

    /** pg_dump a un archivo temporal; solo si termina bien se sube a S3. Un dump a medias nunca reemplaza al bueno. */
    const respaldar = async (usuario) => {
        const commit = await versionEnLinea();
        const carpeta = await mkdtemp(join(tmpdir(), 'respaldo-'));
        const archivo = join(carpeta, 'geotrends.dump');
        try {
            await new Promise((ok, mal) => {
                let errores = '';
                const dump = spawn(
                    cfg.pgDump,
                    ['--format=custom', '--no-owner', '--no-privileges', '--file', archivo],
                    { stdio: ['ignore', 'ignore', 'pipe'] }
                );
                dump.stderr.on('data', (d) => (errores = (errores + d).slice(-2000)));
                dump.on('error', mal);
                dump.on('close', (codigo) =>
                    codigo === 0 ? ok() : mal(new Error(`pg_dump terminó con código ${codigo}: ${errores.trim()}`))
                );
            });
            const { size } = await stat(archivo);
            if (size < 1024) throw new Error('El respaldo quedó vacío; no se despliega');
            await new Upload({
                client: cliente,
                params: {
                    Bucket: cfg.bucket,
                    Key: cfg.clave,
                    Body: createReadStream(archivo),
                    ContentType: 'application/octet-stream',
                    Metadata: {
                        commit,
                        usuario: encodeURIComponent(usuario || 'desconocido'),
                        fecha: new Date().toISOString(),
                    },
                },
            }).done();
            const cabecera = await cliente.send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: cfg.clave }));
            if (cabecera.ContentLength !== size) throw new Error('El respaldo subido no coincide con el original');
            return { clave: cfg.clave, version: cabecera.VersionId ?? null, bytes: size, commit };
        } finally {
            await rm(carpeta, { recursive: true, force: true });
        }
    };

    const desplegar = async () => {
        const r = await pedir(`${cfg.dokployUrl}/api/application.deploy`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-api-key': cfg.dokployToken },
            body: JSON.stringify({ applicationId: cfg.dokployApp }),
            signal: AbortSignal.timeout(30000),
        });
        if (!r.ok) throw new Error(`Dokploy respondió ${r.status}`);
    };

    const ejecutar = async (usuario) => {
        const ultimo = { inicio: new Date().toISOString(), usuario, paso: 'respaldo', ok: false, mensaje: '' };
        estado.ultimo = ultimo;
        try {
            estado.fase = 'respaldando';
            ultimo.respaldo = await respaldar(usuario);
            estado.fase = 'desplegando';
            ultimo.paso = 'despliegue';
            await desplegar();
            ultimo.ok = true;
            ultimo.mensaje = 'Respaldo guardado y construcción del sitio iniciada';
        } catch (e) {
            ultimo.mensaje =
                ultimo.paso === 'respaldo'
                    ? `El respaldo falló, el sitio no se publicó: ${e.message}`
                    : `El respaldo está guardado, pero no se pudo iniciar el despliegue: ${e.message}`;
            console.error(ultimo.mensaje);
        } finally {
            ultimo.fin = new Date().toISOString();
            estado.fase = 'libre';
        }
    };

    /** Una sola publicación a la vez. Si llegan más mientras corre una, se junta todo en una sola siguiente. */
    const publicar = (usuario) => {
        if (corriendo) {
            estado.pendiente = true;
            return 'en-cola';
        }
        corriendo = (async () => {
            let quien = usuario;
            do {
                estado.pendiente = false;
                await ejecutar(quien);
                quien = 'cola';
            } while (estado.pendiente);
        })().finally(() => (corriendo = null));
        return 'iniciada';
    };

    const servidor = createServer((req, res) => {
        const responder = (codigo, cuerpo) => {
            res.writeHead(codigo, { 'content-type': 'application/json', 'cache-control': 'no-store' });
            res.end(JSON.stringify(cuerpo));
        };
        const url = new URL(req.url, 'http://x');
        if (url.pathname === '/salud') return responder(200, { ok: true });
        const autorizado = iguales(req.headers.authorization ?? '', `Bearer ${cfg.secreto}`);
        if (!autorizado) return responder(401, { error: 'No autorizado' });
        if (req.method === 'GET' && url.pathname === '/estado')
            return responder(200, { fase: estado.fase, pendiente: estado.pendiente, ultimo: estado.ultimo });
        if (req.method === 'POST' && url.pathname === '/publicar') {
            let texto = '';
            req.on('data', (d) => {
                texto += d;
                if (texto.length > 4096) req.destroy();
            });
            req.on('end', () => {
                let usuario = 'desconocido';
                try {
                    usuario = String(JSON.parse(texto || '{}').usuario ?? usuario).slice(0, 120);
                } catch {}
                responder(202, { resultado: publicar(usuario) });
            });
            return;
        }
        responder(404, { error: 'No existe' });
    });

    servidor.on('close', () => cliente.destroy());
    return { servidor, publicar, estado, esperar: () => corriendo };
};

if (import.meta.url === `file://${process.argv[1]}`) {
    const cfg = configuracion();
    const { servidor } = crearServicio(cfg);
    servidor.listen(cfg.puerto, '0.0.0.0', () => console.log(`Respaldos escuchando en :${cfg.puerto}`));
}
