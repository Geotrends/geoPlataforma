// Respaldo de Postgres y construcción del sitio. Sin dependencias web: solo node:http.
// Flujo: POST /publicar → pg_dump a S3 → (solo si salió bien) contenido de Strapi → build del sitio en una carpeta nueva
// → el enlace «actual» pasa a ella (el cambio es atómico). Nginx solo lee esa carpeta; Dokploy no interviene.
import { spawn } from 'node:child_process';
import { createReadStream, readFileSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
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

/** Huella del código con el que se hizo la imagen (la calcula el Dockerfile). Cambia cuando cambia el sitio o el build. */
function huellaDelCodigo() {
    try {
        return readFileSync(process.env.CODIGO_ARCHIVO || '/app/codigo.txt', 'utf8').trim();
    } catch {
        return '';
    }
}

export const configuracion = () => ({
    secreto: env('RESPALDOS_SECRETO'),
    puerto: Number(env('RESPALDOS_PUERTO', '8090')),
    bucket: env('S3_BACKUPS_BUCKET'),
    clave: env('RESPALDOS_CLAVE', 'contenido/geotrends.dump'),
    analiticaBd: process.env.ANALITICA_BD || '', // base de Umami; vacío = sin analítica
    analiticaClave: env('ANALITICA_CLAVE_S3', 'analitica/umami.dump'),
    region: env('AWS_REGION', 'us-east-1'),
    endpoint: process.env.S3_ENDPOINT || undefined,
    versionUrl: process.env.SITIO_VERSION_URL || '', // version.json del sitio en línea
    pgDump: process.env.PG_DUMP || 'pg_dump',
    cmsUrl: process.env.CMS_URL || '',
    cmsToken: process.env.CMS_TOKEN || '',
    sitioDir: process.env.SITIO_DIR || '/sitio', // versiones del sitio público (la lee nginx)
    previaDir: process.env.PREVIA_DIR || '', // versiones de la vista previa, con borradores; vacío = sin vista previa
    codigoDir: process.env.CODIGO_DIR || '/app', // scripts/ y public/ con los que se construye
    commit: process.env.SOURCE_COMMIT || 'desconocido',
    codigo: huellaDelCodigo(),
    guardadas: 3, // versiones que se conservan para volver atrás
});

const HORA = 60 * 60 * 1000;

const iguales = (a, b) => {
    const x = Buffer.from(a);
    const y = Buffer.from(b);
    return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Construye el sitio con scripts/build.mjs en un proceso aparte. Solo recibe lo que necesita: ni las claves de Postgres
 * ni las de AWS ni el token de Strapi llegan al build.
 */
export const construirConNode =
    (cfg) =>
    async ({ archivo, destino }) => {
        const trabajo = await mkdtemp(join(tmpdir(), 'build-'));
        try {
            await new Promise((ok, mal) => {
                let salida = '';
                const build = spawn(process.execPath, [join(cfg.codigoDir, 'scripts/build.mjs')], {
                    cwd: cfg.codigoDir,
                    env: {
                        PATH: process.env.PATH,
                        HOME: tmpdir(),
                        NODE_ENV: 'production',
                        BUILD_SALIDA: destino,
                        BUILD_TRABAJO: trabajo,
                        SOURCE_COMMIT: cfg.commit,
                        CODIGO: cfg.codigo,
                        ...(archivo ? { CMS_ARCHIVO: archivo } : {}),
                    },
                    stdio: ['ignore', 'pipe', 'pipe'],
                    timeout: 5 * 60 * 1000,
                });
                const guardar = (d) => (salida = (salida + d).slice(-2000));
                build.stdout.on('data', guardar);
                build.stderr.on('data', guardar);
                build.on('error', mal);
                build.on('close', (codigo) =>
                    codigo === 0 ? ok() : mal(new Error(`el build terminó con código ${codigo}: ${salida.trim()}`))
                );
            });
        } finally {
            await rm(trabajo, { recursive: true, force: true });
        }
    };

/** Quien dispara el respaldo y la construcción es solo Strapi, con el secreto compartido. */
export const crearServicio = (cfg, { s3 = null, pedir = fetch, construir = construirConNode(cfg) } = {}) => {
    const cliente =
        s3 ??
        new S3Client({
            region: cfg.region,
            credentials: fromNodeProviderChain(),
            // Sin límite, una conexión trabada deja la publicación esperando para siempre. Cada intento se corta y se repite
            requestHandler: {
                connectionTimeout: 5000,
                requestTimeout: cfg.esperaS3 ?? 60000,
                throwOnRequestTimeout: true,
            },
            ...(cfg.endpoint ? { endpoint: cfg.endpoint, forcePathStyle: true } : {}),
        });

    const estado = { fase: 'libre', pendiente: false, ultimo: null };
    let ultimaVersion = 0;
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
    const respaldar = async (usuario, { base = '', clave = cfg.clave } = {}) => {
        const commit = await versionEnLinea();
        const carpeta = await mkdtemp(join(tmpdir(), 'respaldo-'));
        const archivo = join(carpeta, 'geotrends.dump');
        try {
            await new Promise((ok, mal) => {
                let errores = '';
                const dump = spawn(
                    cfg.pgDump,
                    [
                        ...['--format=custom', '--no-owner', '--no-privileges', '--file', archivo],
                        ...(base ? ['--dbname', base] : []), // sin base: la de PGDATABASE
                    ],
                    { stdio: ['ignore', 'ignore', 'pipe'], timeout: 10 * 60 * 1000 }
                );
                dump.stderr.on('data', (d) => (errores = (errores + d).slice(-2000)));
                dump.on('error', mal);
                dump.on('close', (codigo) =>
                    codigo === 0 ? ok() : mal(new Error(`pg_dump terminó con código ${codigo}: ${errores.trim()}`))
                );
            });
            const { size } = await stat(archivo);
            if (size < 1024) throw new Error('El respaldo quedó vacío; no se publica');
            await new Upload({
                client: cliente,
                params: {
                    Bucket: cfg.bucket,
                    Key: clave,
                    Body: createReadStream(archivo),
                    ContentType: 'application/octet-stream',
                    Metadata: {
                        commit,
                        usuario: encodeURIComponent(usuario || 'desconocido'),
                        fecha: new Date().toISOString(),
                    },
                },
            }).done();
            const cabecera = await cliente.send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: clave }));
            if (cabecera.ContentLength !== size) throw new Error('El respaldo subido no coincide con el original');
            return { clave, version: cabecera.VersionId ?? null, bytes: size, commit };
        } finally {
            await rm(carpeta, { recursive: true, force: true });
        }
    };

    /** La fecha se lee de S3 y no de la memoria: reiniciar el servicio no repite la copia del día. */
    const fechaDelRespaldo = async (clave) => {
        try {
            return (await cliente.send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: clave }))).LastModified;
        } catch {
            return null; // todavía no hay copia
        }
    };

    /** Copia diaria de la analítica. No depende de publicar; si falla, se intenta de nuevo en la siguiente revisión. */
    const respaldarAnalitica = async () => {
        const ultima = await fechaDelRespaldo(cfg.analiticaClave);
        if (ultima && Date.now() - ultima < 24 * HORA) return false;
        try {
            await respaldar('diario', { base: cfg.analiticaBd, clave: cfg.analiticaClave });
            console.log('Respaldo de la analítica guardado');
            return true;
        } catch (e) {
            console.error(`El respaldo de la analítica falló: ${e.message}`);
            return false;
        }
    };

    /** Trae el contenido de Strapi a un archivo temporal. Si está incompleto, no se construye nada. */
    const exportarContenido = async (borrador = false) => {
        const r = await pedir(`${cfg.cmsUrl.replace(/\/$/, '')}/api/sitio${borrador ? '?estado=borrador' : ''}`, {
            headers: { authorization: `Bearer ${cfg.cmsToken}` },
            signal: AbortSignal.timeout(60000),
        });
        if (!r.ok) throw new Error(`Strapi respondió ${r.status} al pedir el contenido`);
        const texto = await r.text();
        const datos = JSON.parse(texto);
        if (!datos?.es?.paginas?.length || !datos?.en?.paginas?.length)
            throw new Error('El contenido de Strapi llegó incompleto');
        const carpeta = await mkdtemp(join(tmpdir(), 'contenido-'));
        const archivo = join(carpeta, 'sitio.json');
        await writeFile(archivo, texto);
        return archivo;
    };

    /**
     * Interruptor «Renovar la caché de los visitantes»: nginx mira si existe este archivo (docker/nginx/default.conf).
     * Está fuera de las versiones del sitio: se aplica al instante y no cambia al publicar.
     */
    const archivoCache = join(cfg.sitioDir, 'renovar-cache');
    const leerCache = async () => {
        try {
            return { activa: true, ...JSON.parse(await readFile(archivoCache, 'utf8')) };
        } catch (e) {
            return { activa: e.code !== 'ENOENT' }; // si existe pero no se entiende, nginx igual lo está aplicando
        }
    };
    const cambiarCache = async (activa, usuario) => {
        if (!activa) await rm(archivoCache, { force: true });
        else await writeFile(archivoCache, JSON.stringify({ desde: new Date().toISOString(), usuario }));
        return leerCache();
    };

    const versionDe = async (carpeta) => {
        try {
            return JSON.parse(await readFile(join(carpeta, 'actual', 'version.json'), 'utf8'));
        } catch {
            return null;
        }
    };

    /**
     * Construye el sitio en una carpeta nueva y solo entonces cambia el enlace «actual» (rename atómico): nginx nunca ve
     * un sitio a medias. Si el build falla, la carpeta a medias se borra y el sitio actual sigue igual.
     */
    const construirYCambiar = async (carpeta, archivo) => {
        ultimaVersion = Math.max(Date.now(), ultimaVersion + 1); // nunca se repite, ni con dos builds en el mismo milisegundo
        const nombre = `v-${ultimaVersion}`;
        const destino = join(carpeta, nombre);
        try {
            await construir({ archivo, destino });
            await stat(join(destino, 'version.json'));
            const enlace = join(carpeta, 'actual.nuevo');
            await rm(enlace, { force: true });
            await symlink(nombre, enlace);
            await rename(enlace, join(carpeta, 'actual'));
        } catch (e) {
            await rm(destino, { recursive: true, force: true });
            throw e;
        } finally {
            if (archivo) await rm(join(archivo, '..'), { recursive: true, force: true });
        }
        // Se conservan las últimas versiones para poder volver atrás a mano
        const versiones = (await readdir(carpeta)).filter((n) => /^v-\d+$/.test(n)).sort();
        for (const vieja of versiones.slice(0, -cfg.guardadas))
            await rm(join(carpeta, vieja), { recursive: true, force: true });
        return nombre;
    };

    /** Al arrancar, deja un sitio listo si falta o si es de un código distinto (despliegue nuevo). */
    const alIniciar = async () => {
        for (const [carpeta, borrador] of [
            [cfg.sitioDir, false],
            [cfg.previaDir, true],
        ]) {
            if (!carpeta) continue;
            const actual = await versionDe(carpeta);
            if (actual && cfg.codigo && actual.codigo === cfg.codigo) continue;
            try {
                let archivo = null;
                try {
                    archivo = await exportarContenido(borrador);
                } catch (e) {
                    // Sin contenido todavía (primera instalación): se publica la copia del repositorio, salvo que ya haya un sitio
                    if (actual) throw e;
                    console.error(`Sin contenido de Strapi (${e.message}); se usa el del repositorio`);
                }
                await construirYCambiar(carpeta, archivo);
                console.log(`Sitio ${borrador ? 'de la vista previa ' : ''}construido al arrancar`);
            } catch (e) {
                console.error(`No se pudo construir el sitio al arrancar: ${e.message}`);
            }
        }
    };

    /** La vista previa no publica nada: sin respaldo, deja los borradores para el build de la vista previa. */
    const ejecutarPrevia = async (usuario) => {
        const ultimo = {
            inicio: new Date().toISOString(),
            usuario,
            paso: 'contenido',
            ok: false,
            mensaje: '',
            previa: true,
        };
        estado.ultimo = ultimo;
        try {
            estado.fase = 'construyendo';
            if (!cfg.previaDir) throw new Error('La vista previa no está activada');
            const archivo = await exportarContenido(true);
            ultimo.paso = 'construcción';
            await construirYCambiar(cfg.previaDir, archivo);
            ultimo.ok = true;
            ultimo.mensaje = 'Vista previa actualizada; el sitio público no cambió';
        } catch (e) {
            ultimo.mensaje = `No se pudo actualizar la vista previa: ${e.message}`;
            console.error(ultimo.mensaje);
        } finally {
            ultimo.fin = new Date().toISOString();
            estado.fase = 'libre';
        }
    };

    const ejecutar = async (usuario, previa = false) => {
        if (previa) return ejecutarPrevia(usuario);
        const ultimo = { inicio: new Date().toISOString(), usuario, paso: 'respaldo', ok: false, mensaje: '' };
        estado.ultimo = ultimo;
        try {
            estado.fase = 'respaldando';
            ultimo.respaldo = await respaldar(usuario);
            ultimo.paso = 'contenido';
            const archivo = await exportarContenido();
            estado.fase = 'construyendo';
            ultimo.paso = 'construcción';
            await construirYCambiar(cfg.sitioDir, archivo);
            ultimo.ok = true;
            ultimo.mensaje = 'Respaldo guardado y sitio publicado';
        } catch (e) {
            const quedo = 'La versión anterior del sitio sigue en línea.';
            ultimo.mensaje =
                ultimo.paso === 'respaldo'
                    ? `El respaldo falló, el sitio no se publicó: ${e.message}`
                    : ultimo.paso === 'contenido'
                      ? `El respaldo está guardado, pero no se pudo leer el contenido de Strapi: ${e.message}. ${quedo}`
                      : `El respaldo está guardado, pero no se pudo construir el sitio: ${e.message}. ${quedo}`;
            console.error(ultimo.mensaje);
        } finally {
            ultimo.fin = new Date().toISOString();
            estado.fase = 'libre';
        }
    };

    /** Una sola publicación a la vez. Si llegan más mientras corre una, se junta todo en una sola siguiente. */
    const publicar = (usuario, previa = false) => {
        if (corriendo) {
            // Publicar de verdad pesa más que actualizar la vista previa
            if (estado.pendiente !== 'publicar') estado.pendiente = previa ? 'previa' : 'publicar';
            return 'en-cola';
        }
        corriendo = (async () => {
            let quien = usuario;
            let esPrevia = previa;
            do {
                esPrevia = estado.pendiente ? estado.pendiente === 'previa' : esPrevia;
                estado.pendiente = false;
                await ejecutar(quien, esPrevia);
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
            // «sitio» es la versión en línea: con su fecha, el CMS sabe qué cambios faltan por salir
            return Promise.all([leerCache(), versionDe(cfg.sitioDir)]).then(([cache, sitio]) =>
                responder(200, { fase: estado.fase, pendiente: estado.pendiente, ultimo: estado.ultimo, cache, sitio })
            );
        if (req.method === 'POST' && ['/publicar', '/previa', '/cache'].includes(url.pathname)) {
            let texto = '';
            req.on('data', (d) => {
                texto += d;
                if (texto.length > 4096) req.destroy();
            });
            req.on('end', () => {
                let datos = {};
                try {
                    datos = JSON.parse(texto || '{}') ?? {};
                } catch {
                    // cuerpo no JSON: se usan los valores por defecto
                }
                const usuario = String(datos.usuario ?? 'desconocido').slice(0, 120);
                if (url.pathname === '/cache') {
                    if (typeof datos.activa !== 'boolean') return responder(400, { error: 'Falta «activa»' });
                    return cambiarCache(datos.activa, usuario).then(
                        (cache) => responder(200, cache),
                        (e) => {
                            console.error(`No se pudo cambiar la renovación de caché: ${e.message}`);
                            responder(500, { error: 'No se pudo guardar el cambio' });
                        }
                    );
                }
                responder(202, { resultado: publicar(usuario, url.pathname === '/previa') });
            });
            return;
        }
        responder(404, { error: 'No existe' });
    });

    let revision = null;
    const programarAnalitica = () => {
        if (!cfg.analiticaBd) return;
        respaldarAnalitica();
        revision = setInterval(respaldarAnalitica, HORA);
    };

    servidor.on('close', () => {
        clearInterval(revision);
        cliente.destroy();
    });
    /** Reconstruye al arrancar lo que falte; las publicaciones que lleguen mientras tanto esperan su turno. */
    const iniciar = () => {
        estado.fase = 'construyendo';
        corriendo = alIniciar().finally(() => {
            corriendo = null;
            estado.fase = 'libre';
            // Lo que se pidió mientras se construía al arrancar corre ahora
            const pendiente = estado.pendiente;
            estado.pendiente = false;
            if (pendiente) publicar('cola', pendiente === 'previa');
        });
        return corriendo;
    };
    return { servidor, publicar, estado, iniciar, programarAnalitica, respaldarAnalitica, esperar: () => corriendo };
};

if (import.meta.url === `file://${process.argv[1]}`) {
    const cfg = configuracion();
    const { servidor, iniciar, programarAnalitica } = crearServicio(cfg);
    servidor.listen(cfg.puerto, '0.0.0.0', () => {
        console.log(`Respaldos escuchando en :${cfg.puerto}`);
        iniciar();
        programarAnalitica();
    });
}
