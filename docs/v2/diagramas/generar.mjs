// Genera los diagramas de la documentación: un .drawio editable en draw.io y un .png para los documentos.
// Uso: node docs/v2/diagramas/generar.mjs   (necesita Playwright y Chrome, solo para el PNG)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const COLOR = {
    caja: ['#ffffff', '#1f2937'],
    cms: ['#e0e7ff', '#3730a3'],
    sitio: ['#dcfce7', '#166534'],
    aws: ['#fef3c7', '#92400e'],
    seg: ['#fee2e2', '#991b1b'],
    dato: ['#e0f2fe', '#075985'],
    grupo: ['#f8fafc', '#94a3b8'],
};
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const borde = (n, hacia) => {
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
    const dx = hacia.x - cx, dy = hacia.y - cy;
    const k = Math.min(dx ? (n.w / 2) / Math.abs(dx) : Infinity, dy ? (n.h / 2) / Math.abs(dy) : Infinity);
    return { x: cx + dx * k, y: cy + dy * k };
};

const svgDe = (d) => {
    const por = Object.fromEntries(d.nodos.map((n) => [n.id, n]));
    const centro = (n) => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });
    let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${d.w}" height="${d.h}" viewBox="0 0 ${d.w} ${d.h}" font-family="Arial, Helvetica, sans-serif"><rect width="100%" height="100%" fill="#fff"/><defs><marker id="f" markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto"><path d="M0,1 L11,6 L0,11 z" fill="#374151"/></marker></defs>`;
    for (const n of d.nodos.filter((n) => n.tipo === 'grupo'))
        s += `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="10" fill="${COLOR.grupo[0]}" stroke="${COLOR.grupo[1]}" stroke-dasharray="6 4" stroke-width="1.5"/><text x="${n.x + 12}" y="${n.y + 22}" font-size="14" font-weight="700" fill="#475569">${esc(n.t)}</text>`;
    for (const e of d.enlaces) {
        const a = por[e.de], b = por[e.a];
        const p = borde(a, centro(b)), q = borde(b, centro(a));
        s += `<line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" stroke="#374151" stroke-width="2" ${e.punteado ? 'stroke-dasharray="7 5"' : ''} marker-end="url(#f)"/>`;
        if (e.t) {
            const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
            const w = e.t.length * 6.6 + 10;
            s += `<rect x="${mx - w / 2}" y="${my - 11}" width="${w}" height="20" rx="4" fill="#fff" stroke="#e5e7eb"/><text x="${mx}" y="${my + 4}" text-anchor="middle" font-size="12" fill="#111827">${esc(e.t)}</text>`;
        }
    }
    for (const n of d.nodos.filter((n) => n.tipo !== 'grupo')) {
        const [fondo, trazo] = COLOR[n.color ?? 'caja'];
        if (n.tipo === 'bd')
            s += `<path d="M${n.x},${n.y + 12} a${n.w / 2},12 0 0 1 ${n.w},0 v${n.h - 24} a${n.w / 2},12 0 0 1 -${n.w},0 z" fill="${fondo}" stroke="${trazo}" stroke-width="2"/><ellipse cx="${n.x + n.w / 2}" cy="${n.y + 12}" rx="${n.w / 2}" ry="12" fill="${fondo}" stroke="${trazo}" stroke-width="2"/>`;
        else s += `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.tipo === 'actor' ? n.h / 2 : 8}" fill="${fondo}" stroke="${trazo}" stroke-width="2"/>`;
        const lineas = n.t.split('\n');
        const y0 = n.y + n.h / 2 - ((lineas.length - 1) * 8) + 4 + (n.tipo === 'bd' ? 6 : 0);
        lineas.forEach((l, i) => (s += `<text x="${n.x + n.w / 2}" y="${y0 + i * 16}" text-anchor="middle" font-size="${i === 0 ? 13 : 11.5}" font-weight="${i === 0 ? 700 : 400}" fill="#111827">${esc(l)}</text>`));
    }
    return s + '</svg>';
};

const drawioDe = (d) => {
    let id = 2;
    const ids = {};
    let x = `<mxfile host="app.diagrams.net"><diagram name="${esc(d.titulo)}" id="${d.id}"><mxGraphModel dx="1200" dy="800" grid="1" gridSize="10" page="1" pageWidth="${d.w}" pageHeight="${d.h}"><root><mxCell id="0"/><mxCell id="1" parent="0"/>`;
    for (const n of d.nodos) {
        ids[n.id] = ++id;
        const [fondo, trazo] = COLOR[n.tipo === 'grupo' ? 'grupo' : (n.color ?? 'caja')];
        const estilo =
            n.tipo === 'grupo'
                ? `rounded=1;dashed=1;verticalAlign=top;align=left;spacingLeft=10;fontStyle=1;fillColor=${fondo};strokeColor=${trazo};fontColor=#475569;`
                : n.tipo === 'bd'
                  ? `shape=cylinder3;whiteSpace=wrap;html=1;boundedLbl=1;fillColor=${fondo};strokeColor=${trazo};strokeWidth=2;`
                  : `rounded=1;arcSize=${n.tipo === 'actor' ? 50 : 10};whiteSpace=wrap;html=1;fillColor=${fondo};strokeColor=${trazo};strokeWidth=2;`;
        const [t1, ...resto] = n.t.split('\n');
        const etiqueta = n.tipo === 'grupo' ? esc(n.t) : `&lt;b&gt;${esc(t1)}&lt;/b&gt;${resto.map((r) => `&lt;br&gt;${esc(r)}`).join('')}`;
        x += `<mxCell id="${ids[n.id]}" value="${etiqueta}" style="${estilo}" vertex="1" parent="1"><mxGeometry x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" as="geometry"/></mxCell>`;
    }
    for (const e of d.enlaces) {
        x += `<mxCell id="${++id}" value="${esc(e.t ?? '')}" style="endArrow=block;endFill=1;html=1;strokeWidth=2;strokeColor=#374151;${e.punteado ? 'dashed=1;' : ''}labelBackgroundColor=#ffffff;" edge="1" parent="1" source="${ids[e.de]}" target="${ids[e.a]}"><mxGeometry relative="1" as="geometry"/></mxCell>`;
    }
    return x + '</root></mxGraphModel></diagram></mxfile>';
};

const diagramas = [];
const D = (d) => diagramas.push(d);

// ---------- 1. Flujo de publicación ----------
D({
    id: 'flujo', titulo: 'Flujo de publicación', w: 1180, h: 560,
    nodos: [
        { id: 'ed', x: 20, y: 30, w: 170, h: 60, tipo: 'actor', color: 'cms', t: 'Publicador\nEdita y publica contenido' },
        { id: 'btn', x: 260, y: 30, w: 190, h: 60, color: 'cms', t: 'Botón «Publicar sitio»\nStrapi (menú lateral)' },
        { id: 'perm', x: 520, y: 30, w: 190, h: 60, color: 'seg', t: '¿Rol con permiso\npara publicar?' },
        { id: 'cola', x: 780, y: 30, w: 190, h: 60, color: 'caja', t: 'Cola de respaldos\nuna publicación a la vez' },
        { id: 'dump', x: 780, y: 160, w: 190, h: 60, color: 'dato', t: 'pg_dump\nusuario de solo lectura' },
        { id: 's3', x: 1000, y: 160, w: 160, h: 60, color: 'aws', t: 'S3 de respaldos\nversionado' },
        { id: 'exp', x: 780, y: 290, w: 190, h: 60, color: 'caja', t: 'Descargar contenido\nGET /api/sitio (archivo temporal)' },
        { id: 'dok', x: 780, y: 420, w: 190, h: 60, color: 'caja', t: 'Build en carpeta nueva\nproceso aparte, sin claves' },
        { id: 'build', x: 520, y: 420, w: 190, h: 60, color: 'sitio', t: 'Imágenes y HTML\nlee el contenido y copia medios' },
        { id: 'img', x: 260, y: 420, w: 190, h: 60, color: 'sitio', t: 'Enlace «actual»\npasa a la carpeta nueva' },
        { id: 'web', x: 20, y: 420, w: 170, h: 60, color: 'sitio', t: 'Sitio en línea\nversión nueva' },
        { id: 'err', x: 380, y: 290, w: 260, h: 70, color: 'seg', t: 'Si algo falla: no se publica,\nla versión anterior sigue en línea\ny el motivo se ve en Strapi' },
    ],
    enlaces: [
        { de: 'ed', a: 'btn' }, { de: 'btn', a: 'perm' }, { de: 'perm', a: 'cola', t: 'sí' }, { de: 'cola', a: 'dump' },
        { de: 'dump', a: 's3' }, { de: 'dump', a: 'exp', t: 'ok' }, { de: 'exp', a: 'dok', t: 'completo' },
        { de: 'dok', a: 'build' }, { de: 'build', a: 'img' }, { de: 'img', a: 'web' },
        { de: 'dump', a: 'err', t: 'falla', punteado: true }, { de: 'exp', a: 'err', t: 'incompleto', punteado: true },
    ],
});

// ---------- 2. Modelo de datos ----------
const ent = (id, x, y, titulo, campos, color = 'dato') => ({ id, x, y, w: 230, h: 30 + campos.length * 17, color, t: [titulo, ...campos].join('\n') });
D({
    id: 'er', titulo: 'Modelo de datos', w: 1240, h: 760,
    nodos: [
        ent('pagina', 20, 20, 'Página (pagina)', ['clave *', 'secciones [componente]'], 'cms'),
        ent('seccion', 20, 140, 'Sección (pagina.seccion)', ['clave *', 'nombre', 'textos [componente]', 'imagenes [componente]'], 'cms'),
        ent('ptexto', 20, 300, 'Texto (pagina.texto)', ['clave *', 'valor *'], 'cms'),
        ent('pimagen', 20, 400, 'Imagen (pagina.imagen)', ['clave *', 'archivo *', 'alternativo'], 'cms'),
        ent('servicio', 330, 20, 'Servicio (servicio)', ['grupo *', 'clave *', 'etiqueta *', 'titulo *', 'descripcion *', 'imagen *', 'alternativo *', 'enPagina / enlace / enInicio', 'ordenInicio · resumen · orden']),
        ent('proyecto', 330, 270, 'Proyecto (proyecto)', ['slug *', 'grupo *', 'titulo *', 'ano *', 'cliente *', 'resumen *', 'descripcion *', 'imagen · portada · poster', 'servicios · variantes · inicio', 'orden'], 'sitio'),
        ent('variante', 640, 270, 'Variante (proyecto.variante)', ['servicio *', 'ampliable', 'titulo · ano · cliente', 'resumen · descripcion', 'imagen · portada · poster'], 'sitio'),
        ent('inicio', 640, 430, 'Inicio (proyecto.inicio)', ['mostrar · orden', 'titulo · resumen', 'imagen'], 'sitio'),
        { id: 'sclave', x: 330, y: 560, w: 260, h: 50, color: 'sitio', t: 'Servicio clave (proyecto.servicio-clave)\nservicio * (grupo-clave)' },
        ent('articulo', 640, 20, 'Artículo (articulo)', ['titulo * · tituloTarjeta', 'slug * · fecha *', 'resumen * · portada *', 'cuerpo [zona dinámica]', 'relacionados → artículo'], 'aws'),
        ent('cuerpo', 940, 20, 'Bloques del cuerpo', ['contenido.texto (titulo, texto)', 'contenido.imagen (imagen, alt, pie)', 'contenido.destacado (texto, estilo)'], 'aws'),
        ent('integrante', 940, 180, 'Integrante (integrante)', ['nombre * · cargo *', 'foto *', 'linkedin', 'funciones · orden']),
        ent('pregunta', 940, 320, 'Pregunta (pregunta)', ['grupo * · pregunta *', 'respuesta *', 'orden']),
        ent('vacante', 940, 440, 'Vacante (vacante)', ['titulo * · apertura · cierre', 'cuerpo * (texto con formato)', 'orden']),
        ent('hist', 940, 570, 'Versión (historial_versiones)', ['tipo · documento · idioma', 'accion · autor', 'contenido (JSON)', 'createdAt'], 'seg'),
    ],
    enlaces: [
        { de: 'pagina', a: 'seccion', t: '1..n' }, { de: 'seccion', a: 'ptexto', t: '1..n' }, { de: 'seccion', a: 'pimagen', t: '1..n' },
        { de: 'proyecto', a: 'variante', t: '0..n' }, { de: 'proyecto', a: 'inicio', t: '0..1' }, { de: 'proyecto', a: 'sclave', t: '1..n' },
{ de: 'articulo', a: 'cuerpo', t: '0..n' }, { de: 'articulo', a: 'articulo', t: '' },
    ].filter((e) => e.de !== e.a),
});

// ---------- 3. Arquitectura ----------
D({
    id: 'arquitectura', titulo: 'Arquitectura', w: 1200, h: 620,
    nodos: [
        { id: 'g1', tipo: 'grupo', x: 10, y: 10, w: 250, h: 590, t: 'Personas' },
        { id: 'g2', tipo: 'grupo', x: 280, y: 10, w: 640, h: 590, t: 'Servidor (EC2 con Dokploy · Traefik)' },
        { id: 'g3', tipo: 'grupo', x: 940, y: 10, w: 250, h: 590, t: 'AWS' },
        { id: 'vis', x: 30, y: 60, w: 210, h: 60, tipo: 'actor', color: 'sitio', t: 'Visitante\nnavegador' },
        { id: 'edi', x: 30, y: 250, w: 210, h: 60, tipo: 'actor', color: 'cms', t: 'Equipo de Geotrends\nRedactor · Publicador' },
        { id: 'adm', x: 30, y: 460, w: 210, h: 60, tipo: 'actor', color: 'seg', t: 'Administrador técnico\nSuper Admin' },
        { id: 'web', x: 310, y: 60, w: 190, h: 60, color: 'sitio', t: 'web (nginx)\nsitio estático ES / EN' },
        { id: 'prev', x: 530, y: 60, w: 190, h: 60, color: 'sitio', t: 'vista-previa (nginx)\nborradores' },
        { id: 'aut', x: 310, y: 250, w: 200, h: 60, color: 'seg', t: 'Authelia\ncontraseña + código TOTP' },
        { id: 'cms', x: 560, y: 250, w: 190, h: 60, color: 'cms', t: 'cms (Strapi 5)\npanel + API + historial' },
        { id: 'pg', x: 560, y: 520, w: 170, h: 80, tipo: 'bd', color: 'dato', t: 'postgres 17\ncontenido e historial' },
        { id: 'resp', x: 330, y: 430, w: 190, h: 60, color: 'caja', t: 'respaldos\ndump + build del sitio' },
        { id: 'dok', x: 750, y: 430, w: 150, h: 60, color: 'caja', t: 'Volumen del sitio\nversiones + enlace actual' },
        { id: 'cf', x: 960, y: 60, w: 210, h: 60, color: 'aws', t: 'CloudFront\nmedios (y el sitio, más adelante)' },
        { id: 'm', x: 960, y: 190, w: 210, h: 60, color: 'aws', t: 'S3 de medios\nimágenes y videos' },
        { id: 'b', x: 960, y: 320, w: 210, h: 60, color: 'aws', t: 'S3 de respaldos\nversionado + retención' },
        { id: 'ses', x: 960, y: 450, w: 210, h: 60, color: 'aws', t: 'Amazon SES\ncorreo de acceso' },
    ],
    enlaces: [
        { de: 'vis', a: 'web', t: 'HTTPS' }, { de: 'edi', a: 'aut', t: 'HTTPS' }, { de: 'aut', a: 'cms', t: 'autoriza' },
        { de: 'cms', a: 'pg', t: 'SQL' }, { de: 'cms', a: 'resp', t: 'Publicar' }, { de: 'resp', a: 'pg', t: 'lectura' },
        { de: 'resp', a: 'b', t: 'dump' }, { de: 'resp', a: 'dok', t: 'escribe' }, { de: 'cms', a: 'm', t: 'sube medios' }, { de: 'cf', a: 'm', t: 'lee' },
        { de: 'aut', a: 'ses', t: 'correo', punteado: true }, { de: 'edi', a: 'prev', t: 'revisa', punteado: true },
    ],
});

// ---------- 4. Interacción entre componentes ----------
D({
    id: 'interaccion', titulo: 'Interacción entre componentes', w: 1420, h: 520,
    nodos: [
        { id: 'u', x: 20, y: 200, w: 150, h: 60, tipo: 'actor', color: 'cms', t: 'Publicador\nnavegador' },
        { id: 'a', x: 320, y: 200, w: 150, h: 60, color: 'seg', t: 'Traefik + Authelia' },
        { id: 's', x: 620, y: 200, w: 150, h: 60, color: 'cms', t: 'Strapi\n/publicar' },
        { id: 'r', x: 920, y: 200, w: 150, h: 60, color: 'caja', t: 'Respaldos\n:8090 (red interna)' },
        { id: 'p', x: 920, y: 30, w: 150, h: 80, tipo: 'bd', color: 'dato', t: 'Postgres' },
        { id: 'b', x: 1220, y: 30, w: 150, h: 60, color: 'aws', t: 'S3 respaldos' },
        { id: 'c', x: 620, y: 30, w: 150, h: 60, color: 'cms', t: 'Strapi\n/api/sitio' },
        { id: 'd', x: 1220, y: 200, w: 150, h: 60, color: 'caja', t: 'Build del sitio\nproceso sin claves' },
        { id: 'w', x: 1220, y: 380, w: 150, h: 60, color: 'sitio', t: 'nginx\nsolo lectura' },
        { id: 'f', x: 920, y: 380, w: 150, h: 60, color: 'caja', t: 'carpeta del sitio\nv-… y «actual»' },
    ],
    enlaces: [
        { de: 'u', a: 'a', t: '1 Publicar' }, { de: 'a', a: 's', t: '2 Sesión ok' }, { de: 's', a: 'r', t: '3 POST /publicar' },
        { de: 'r', a: 'p', t: '4 pg_dump' }, { de: 'r', a: 'b', t: '5 sube dump' }, { de: 'r', a: 'c', t: '6 GET /api/sitio' },
        { de: 'r', a: 'd', t: '7 construye' }, { de: 'd', a: 'f', t: '8 escribe' }, { de: 'f', a: 'w', t: '9 lee', punteado: false },
    ],
});

// ---------- 5. Despliegue en la nube ----------
D({
    id: 'despliegue', titulo: 'Despliegue en la nube', w: 1200, h: 680,
    nodos: [
        { id: 'aws', tipo: 'grupo', x: 330, y: 10, w: 860, h: 660, t: 'Cuenta AWS · us-east-1' },
        { id: 'ec2', tipo: 'grupo', x: 350, y: 40, w: 520, h: 520, t: 'EC2 t2.medium · Dokploy 0.25.6 · rol de instancia (sin llaves)' },
        { id: 'usr', x: 20, y: 120, w: 270, h: 70, tipo: 'actor', color: 'sitio', t: 'Visitantes y equipo\nDNS: sitio · cms · preview · acceso' },
        { id: 'gh', x: 20, y: 440, w: 270, h: 60, color: 'caja', t: 'GitHub\nrepositorio (Dokploy lo descarga y despliega)' },
        { id: 'trf', x: 370, y: 80, w: 480, h: 50, color: 'seg', t: "Traefik de Dokploy · TLS Let's Encrypt · puertos 80 y 443" },
        { id: 'web', x: 370, y: 160, w: 140, h: 60, color: 'sitio', t: 'web\nnginx' },
        { id: 'pre', x: 530, y: 160, w: 140, h: 60, color: 'sitio', t: 'vista-previa\nnginx' },
        { id: 'aut', x: 690, y: 160, w: 160, h: 60, color: 'seg', t: 'authelia' },
        { id: 'cms', x: 370, y: 260, w: 160, h: 60, color: 'cms', t: 'cms\nStrapi 5' },
        { id: 'pg', x: 730, y: 250, w: 120, h: 80, tipo: 'bd', color: 'dato', t: 'postgres' },
        { id: 'res', x: 370, y: 360, w: 160, h: 60, color: 'caja', t: 'respaldos' },
        { id: 'dk', x: 370, y: 450, w: 480, h: 40, color: 'caja', t: 'Dokploy (panel y API) · Docker Compose' },
        { id: 'ebs', x: 370, y: 505, w: 480, h: 40, color: 'dato', t: 'Disco EBS · snapshots diarios (DLM)' },
        { id: 'cf', x: 920, y: 60, w: 250, h: 60, color: 'aws', t: 'CloudFront\nmedios con OAC' },
        { id: 'm', x: 920, y: 170, w: 250, h: 60, color: 'aws', t: 'S3 medios (versionado)' },
        { id: 'b', x: 920, y: 330, w: 250, h: 60, color: 'aws', t: 'S3 respaldos\nGlacier a 30 días · 2 años' },
        { id: 'iam', x: 920, y: 440, w: 250, h: 60, color: 'seg', t: 'IAM\nrol de la instancia (sin llaves)' },
        { id: 'ses', x: 920, y: 510, w: 250, h: 50, color: 'aws', t: 'Amazon SES · correo de Authelia (SMTP)' },
        { id: 'ecr', x: 920, y: 590, w: 250, h: 60, color: 'aws', t: 'ECR\nimágenes del sitio (volver atrás)' },
    ],
    enlaces: [
        { de: 'usr', a: 'trf', t: 'HTTPS' }, { de: 'gh', a: 'dk', t: 'código' }, { de: 'cms', a: 'm', t: 'sube medios' },
        { de: 'cf', a: 'm', t: 'lee' }, { de: 'res', a: 'b', t: 'dump' }, { de: 'cms', a: 'pg', t: 'SQL' }, { de: 'res', a: 'pg', t: 'lectura' },
    ],
});

fs.mkdirSync(DIR, { recursive: true });
const nav = await chromium.launch({ channel: 'chrome' });
for (const d of diagramas) {
    const svg = svgDe(d);
    fs.writeFileSync(path.join(DIR, `${d.id}.drawio`), drawioDe(d));
    fs.writeFileSync(path.join(DIR, `${d.id}.svg`), svg);
    const p = await nav.newPage({ viewport: { width: d.w, height: d.h }, deviceScaleFactor: 2 });
    await p.setContent(`<body style="margin:0">${svg}</body>`);
    await p.screenshot({ path: path.join(DIR, `${d.id}.png`) });
    await p.close();
    console.log('diagrama', d.id);
}
await nav.close();
