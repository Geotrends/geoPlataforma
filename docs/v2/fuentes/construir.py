#!/usr/bin/env python3
"""Genera un documento Word a partir de una plantilla de docs/v2 y un texto en markdown sencillo.

Uso: python3 construir.py <plantilla.docx> <fuente.md> <salida.docx>
Marcas del texto: # a #### títulos · párrafos · "- " viñetas · "1. " pasos · ``` código ·
"Tabla: título" + tabla con barras · "![Figura: título](ruta){ancho}" · **negrita** *cursiva* `código`.
Las portadas se llenan con la cabecera "---" (clave: valor) al inicio del archivo.
Requiere LibreOffice (soffice) y pdftotext para calcular los números de página del índice.
"""
import os, re, shutil, subprocess, sys, tempfile, zipfile
from xml.sax.saxutils import escape

plantilla, fuente, salida = map(os.path.abspath, sys.argv[1:4])
base = os.path.dirname(fuente)

# ---------- fuente ----------
texto = open(fuente, encoding='utf8').read()
meta = {}
m = re.match(r'---\n(.*?)\n---\n', texto, re.S)
if m:
    for l in m.group(1).split('\n'):
        k, v = l.split(':', 1); meta[k.strip()] = v.strip()
    texto = texto[m.end():]

def runs(t, extra=''):
    out = []
    for parte in re.split(r'(\*\*.+?\*\*|`.+?`|\*[^*\s][^*]*?\*)', t):
        if not parte: continue
        rpr = extra
        if parte.startswith('**'): parte = parte[2:-2]; rpr += '<w:b/><w:bCs/>'
        elif parte.startswith('`'): parte = parte[1:-1]; rpr += '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/><w:sz w:val="19"/>'
        elif parte.startswith('*'): parte = parte[1:-1]; rpr += '<w:i/><w:iCs/>'
        out.append(f'<w:r>{"<w:rPr>"+rpr+"</w:rPr>" if rpr else ""}<w:t xml:space="preserve">{escape(parte)}</w:t></w:r>')
    return ''.join(out)

bm = [1000]
def marca(nombre, interior):
    bm[0] += 1
    return f'<w:bookmarkStart w:id="{bm[0]}" w:name="{nombre}"/>{interior}<w:bookmarkEnd w:id="{bm[0]}"/>'

cont = {'h': [0, 0, 0, 0], 'fig': 0, 'tab': 0}
indice, figuras, tablas = [], [], []   # (texto mostrado, ancla, nivel)
media = []                             # (id, ruta, ancho, alto)
toc = [9100000]
def ancla(): toc[0] += 1; return f'_Toc{toc[0]}'

def parrafo(estilo, interior, ppr=''):
    return f'<w:p><w:pPr>{f"<w:pStyle w:val=\"{estilo}\"/>" if estilo else ""}{ppr}</w:pPr>{interior}</w:p>'

def seq(nombre, n): return f'<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> SEQ {nombre} \\* ARABIC </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:noProof/></w:rPr><w:t>{n}</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>'

def tabla(filas, titulo_xml):
    n = len(filas[0])
    pesos = [max(11, min(34, max(len(re.sub(r'[*`]', '', f[i])) for f in filas))) for i in range(n)]
    tot = sum(pesos); anchos = [int(8828 * p / tot) for p in pesos]; anchos[-1] += 8828 - sum(anchos)
    x = f'<w:tbl><w:tblPr><w:tblStyle w:val="EstiloGTR"/><w:tblW w:w="8828" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="45" w:type="dxa"/><w:left w:w="85" w:type="dxa"/><w:bottom w:w="45" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>{"".join(f"<w:gridCol w:w=\"{a}\"/>" for a in anchos)}</w:tblGrid>'
    for i, f in enumerate(filas):
        cab = '<w:cnfStyle w:val="100000000000" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:oddVBand="0" w:evenVBand="0" w:oddHBand="0" w:evenHBand="0" w:firstRowFirstColumn="0" w:firstRowLastColumn="0" w:lastRowFirstColumn="0" w:lastRowLastColumn="0"/><w:cantSplit/><w:tblHeader/>' if i == 0 else '<w:cantSplit/>'
        x += f'<w:tr><w:trPr>{cab}</w:trPr>'
        for j, c in enumerate(f):
            ppr = '<w:keepNext/>' if i == 0 else '<w:jc w:val="left"/>'
            x += f'<w:tc><w:tcPr><w:tcW w:w="{anchos[j]}" w:type="dxa"/></w:tcPr>{parrafo("NormalTabla", runs(c), ppr)}</w:tc>'
        x += '</w:tr>'
    return titulo_xml + x + '</w:tbl>' + parrafo('Sinespaciado', '')

def imagen(ruta, ancho_in, pie):
    from struct import unpack
    ruta = os.path.join(base, ruta)
    with open(ruta, 'rb') as f:
        f.seek(16); w, h = unpack('>II', f.read(8))
    cx = int(ancho_in * 914400); cy = int(cx * h / w)
    i = len(media) + 1; rid = f'rIdImg{i}'
    media.append((rid, ruta, i))
    d = (f'<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="{cx}" cy="{cy}"/><wp:docPr id="{5000+i}" name="Imagen {i}" descr="{escape(pie, {chr(34): "&quot;"})}"/>'
         f'<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="{5000+i}" name="img{i}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>')
    cont['fig'] += 1; n = cont['fig']; a = ancla()
    figuras.append((f'Figura {n}. {pie}', a, 0))
    cap = parrafo('Descripcin', marca(a, f'<w:r><w:t xml:space="preserve">Figura </w:t></w:r>{seq("Figura", n)}<w:r><w:t xml:space="preserve">. {escape(pie)}</w:t></w:r>'))
    return parrafo(None, d, '<w:keepNext/><w:jc w:val="center"/><w:spacing w:before="120" w:after="60"/>') + cap

def cuerpo(src):
    out = []; lineas = src.split('\n'); i = 0
    while i < len(lineas):
        l = lineas[i]
        if not l.strip(): i += 1; continue
        if l.startswith('```'):
            i += 1; cod = []
            while not lineas[i].startswith('```'): cod.append(lineas[i]); i += 1
            i += 1
            for k, c in enumerate(cod):
                out.append(parrafo('Sinespaciado', f'<w:r><w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve">{escape(c)}</w:t></w:r>', f'<w:keepLines/>{"<w:keepNext/>" if k < len(cod)-1 else ""}<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/><w:spacing w:before="{80 if k==0 else 0}" w:after="{120 if k==len(cod)-1 else 0}"/><w:ind w:left="170"/>'))
            continue
        m = re.match(r'(#{1,4}) (.+)', l)
        if m:
            nivel = len(m.group(1)); t = m.group(2).strip(); a = ancla(); i += 1
            if t.startswith('Anexo'):
                indice.append((t, a, 1)); out.append(parrafo('Anexos', marca(a, runs(t)), '<w:pageBreakBefore/>'))
            else:
                cont['h'][nivel-1] += 1
                for k in range(nivel, 4): cont['h'][k] = 0
                num = '.'.join(str(x) for x in cont['h'][:nivel]) + ('.' if nivel == 1 else '')
                indice.append((t, a, nivel, num))
                out.append(parrafo(f'Ttulo{nivel}', marca(a, runs(t))))
            continue
        if l.startswith('Tabla: '):
            titulo = l[7:].strip(); i += 1
            while not lineas[i].strip(): i += 1
            filas = []
            while i < len(lineas) and lineas[i].startswith('|'):
                celdas = [c.strip() for c in lineas[i].strip().strip('|').split('|')]
                if not all(re.fullmatch(r':?-+:?', c) for c in celdas): filas.append(celdas)
                i += 1
            cont['tab'] += 1; n = cont['tab']; a = ancla()
            tablas.append((f'Tabla {n}. {titulo}', a, 0))
            cap = parrafo('EncabezadoTabla', marca(a, f'<w:r><w:t xml:space="preserve">Tabla </w:t></w:r>{seq("Tabla", n)}<w:r><w:t xml:space="preserve">. {escape(titulo)}</w:t></w:r>'), '<w:keepNext/>')
            out.append(tabla(filas, cap)); continue
        m = re.match(r'!\[(.+?)\]\((.+?)\)(?:\{([\d.]+)\})?', l)
        if m: out.append(imagen(m.group(2), float(m.group(3) or 6.0), m.group(1))); i += 1; continue
        m = re.match(r'(\d+)\. (.+)', l)
        if m:
            out.append(parrafo(None, f'<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">{m.group(1)}.\t</w:t></w:r>{runs(m.group(2))}', '<w:tabs><w:tab w:val="left" w:pos="425"/></w:tabs><w:ind w:left="425" w:hanging="425"/><w:spacing w:after="80"/>')); i += 1; continue
        if l.startswith('- '):
            out.append(parrafo('Prrafodelista', runs(l[2:]))); i += 1; continue
        if l.startswith('> '):
            out.append(parrafo('NotaGTR', runs(l[2:]))); i += 1; continue
        par = [l]; i += 1
        while i < len(lineas) and lineas[i].strip() and not re.match(r'(#|```|Tabla: |!\[|\d+\. |- |> )', lineas[i]): par.append(lineas[i]); i += 1
        out.append(parrafo(None, runs(' '.join(par))))
    return ''.join(out)

titulo_doc = meta.get('titulo', '')
resumen = meta.get('resumen', '')
contenido = parrafo('TituloProyecto', runs(titulo_doc)) + (parrafo(None, runs(resumen)) if resumen else '') + cuerpo(texto)

# ---------- plantilla ----------
tmp = tempfile.mkdtemp()
zipfile.ZipFile(plantilla).extractall(tmp)
dp = os.path.join(tmp, 'word/document.xml')
d = open(dp, encoding='utf8').read()
ps = list(re.finditer(r'<w:p [^>]*>.*?</w:p>', d, re.S))
def txt(m): return re.sub(r'<[^>]+>', '', m.group(0))
i_toc = next(i for i, m in enumerate(ps) if 'w:val="TDC1"' in m.group(0))
i_fig = next(i for i, m in enumerate(ps) if i > i_toc and 'w:val="Tabladeilustraciones"' in m.group(0))
i_tit = next(i for i, m in enumerate(ps) if 'w:val="TituloProyecto"' in m.group(0))
i_tab = next(i for i, m in enumerate(ps) if i > i_fig and 'w:val="TituloContenido"' in m.group(0))
i_tab1 = i_tab + 1
i_figfin = i_tab - 1
i_tabfin = max(i for i, m in enumerate(ps) if i < i_tit and 'w:val="Tabladeilustraciones"' in m.group(0))
i_ultimo_toc = max(i for i, m in enumerate(ps) if i < i_fig and 'w:val="TDC' in m.group(0))
i_hfig = i_fig - 1

# portada
def sin_guia(x):  # quita el estilo de guía a los textos que se reemplazan
    return x
for k, v in {'[mes de año]': meta.get('fecha', ''), '[Cliente o área usuaria]': meta.get('usuario', ''), '[xx.xxx.xxx.xxx]': meta.get('codigo', ''), '[v.0]': meta.get('version', '')}.items():
    d = re.sub(r'<w:rPr>(?:(?!</w:rPr>).)*?GuiaGTR(?:(?!</w:rPr>).)*?</w:rPr>(<w:t[^>]*>)' + re.escape(k), lambda m: m.group(1) + v, d, flags=re.S) if False else d
head = d[:ps[0].start()]
def poner(x, k, v):
    x = x.replace(f'<w:rPr><w:rStyle w:val="GuiaGTR"/></w:rPr><w:t>{k}</w:t>', f'<w:t>{escape(v)}</w:t>')
    x = x.replace(f'<w:t>{k}</w:t>', f'<w:t>{escape(v)}</w:t>')
    return x
cabecera = d[:ps[i_toc].start()]
for k, v in {'[mes de año]': meta.get('fecha', ''), '[Cliente o área usuaria]': meta.get('usuario', ''), '[xx.xxx.xxx.xxx]': meta.get('codigo', ''), '[v.0]': meta.get('version', '')}.items():
    cabecera = poner(cabecera, k, v)
for k, v in (('[Nombre]', [meta.get('elaboro', ''), meta.get('reviso', '')]), ('[Cargo]', [meta.get('cargo_elaboro', ''), meta.get('cargo_reviso', '')])):
    for val in v: cabecera = cabecera.replace(f'<w:rPr><w:rStyle w:val="GuiaGTR"/></w:rPr><w:t>{k}</w:t>', f'<w:t>{escape(val)}</w:t>', 1)
cabecera = cabecera.replace('MANUAL DE USUARIO' , 'MANUAL DE USUARIO')

def cacheadas(entradas, estilo, ini, fin, paginas):
    xs = []
    for k, e in enumerate(entradas):
        texto, a = e[0], e[1]
        if len(e) == 4: lead = f'<w:r><w:rPr><w:rStyle w:val="Hipervnculo"/><w:noProof/></w:rPr><w:t>{e[3]}</w:t></w:r><w:r><w:rPr><w:noProof/></w:rPr><w:tab/></w:r>'
        else: lead = ''
        nivel = e[2]
        est = estilo if estilo != 'TDC' else f'TDC{max(1, nivel)}'
        tabs = '<w:tabs><w:tab w:val="left" w:pos="%d"/><w:tab w:val="right" w:leader="dot" w:pos="8828"/></w:tabs>' % {1: 567, 2: 1134, 3: 1920, 4: 2266}.get(nivel, 567) if lead else '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="8828"/></w:tabs>'
        pag = paginas.get(a, '')
        pre = f'<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> {ini} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' if k == 0 else ''
        post = '<w:r><w:fldChar w:fldCharType="end"/></w:r>' if k == len(entradas) - 1 else ''
        xs.append(f'<w:p><w:pPr><w:pStyle w:val="{est}"/>{tabs}</w:pPr>{pre}<w:hyperlink w:anchor="{a}" w:history="1">{lead}<w:r><w:rPr><w:rStyle w:val="Hipervnculo"/><w:noProof/></w:rPr><w:t xml:space="preserve">{escape(texto)}</w:t></w:r><w:r><w:rPr><w:noProof/><w:webHidden/></w:rPr><w:tab/></w:r><w:r><w:rPr><w:noProof/><w:webHidden/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:noProof/><w:webHidden/></w:rPr><w:instrText xml:space="preserve"> PAGEREF {a} \\h </w:instrText></w:r><w:r><w:rPr><w:noProof/><w:webHidden/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:noProof/><w:webHidden/></w:rPr><w:t>{pag}</w:t></w:r><w:r><w:rPr><w:noProof/><w:webHidden/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:hyperlink>{post}</w:p>')
    return ''.join(xs)

def armar(paginas):
    t = cabecera
    t += cacheadas(indice, 'TDC', 'TOC \\o "1-4" \\h \\z \\u', 0, paginas)
    t += d[ps[i_ultimo_toc].end():ps[i_fig].start()]
    t += cacheadas(figuras, 'Tabladeilustraciones', 'TOC \\h \\z \\c "Figura"', 0, paginas) if figuras else ''
    t += d[ps[i_figfin].end():ps[i_tab1].start()]
    t += cacheadas(tablas, 'Tabladeilustraciones', 'TOC \\h \\z \\c "Tabla"', 0, paginas) if tablas else ''
    t += d[ps[i_tabfin].end():ps[i_tit].start()]
    t += contenido
    t += d[d.rfind('<w:sectPr'):]
    return t

def empaquetar(xml, destino):
    for fila in os.listdir(os.path.join(tmp, 'word/media')) if os.path.isdir(os.path.join(tmp, 'word/media')) else []: pass
    open(dp, 'w', encoding='utf8').write(xml)
    os.makedirs(os.path.join(tmp, 'word/media'), exist_ok=True)
    rels_p = os.path.join(tmp, 'word/_rels/document.xml.rels'); rels = open(rels_p, encoding='utf8').read()
    rels = re.sub(r'<Relationship Id="rIdImg\d+"[^>]*/>', '', rels)
    for rid, ruta, n in media:
        shutil.copy(ruta, os.path.join(tmp, f'word/media/gtimg{n}.png'))
        rels = rels.replace('</Relationships>', f'<Relationship Id="{rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/gtimg{n}.png"/></Relationships>')
    open(rels_p, 'w', encoding='utf8').write(rels)
    ct_p = os.path.join(tmp, '[Content_Types].xml'); ct = open(ct_p, encoding='utf8').read()
    if 'Extension="png"' not in ct: ct = ct.replace('<Default ', '<Default Extension="png" ContentType="image/png"/><Default ', 1)
    open(ct_p, 'w', encoding='utf8').write(ct)
    sp = os.path.join(tmp, 'word/settings.xml'); st = open(sp, encoding='utf8').read()
    if 'w:updateFields' not in st: st = re.sub(r'(<w:settings[^>]*>)', r'\1<w:updateFields w:val="true"/>', st, count=1)
    open(sp, 'w', encoding='utf8').write(st)
    if os.path.exists(destino): os.remove(destino)
    with zipfile.ZipFile(destino, 'w', zipfile.ZIP_DEFLATED) as z:
        z.write(os.path.join(tmp, '[Content_Types].xml'), '[Content_Types].xml')
        for raiz, _, fs in os.walk(tmp):
            for f in fs:
                p = os.path.join(raiz, f); rel = os.path.relpath(p, tmp)
                if rel != '[Content_Types].xml': z.write(p, rel)

# pasada 1: sin números; se pagina con LibreOffice y se leen las páginas de cada título
empaquetar(armar({}), salida)
w = tempfile.mkdtemp()
subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', w, salida], capture_output=True, timeout=300)
pdf = os.path.join(w, os.path.basename(salida).replace('.docx', '.pdf'))
n_pag = int(re.search(r'Pages:\s+(\d+)', subprocess.run(['pdfinfo', pdf], capture_output=True, text=True).stdout).group(1))
paginas_txt = [subprocess.run(['pdftotext', '-f', str(k), '-l', str(k), '-layout', pdf, '-'], capture_output=True, text=True).stdout for k in range(1, n_pag + 1)]
norm = lambda s: re.sub(r'[\s ]+', ' ', re.sub(r'[*`]', '', s)).strip().lower()
primera = next((k for k, t in enumerate(paginas_txt) if norm(titulo_doc)[:30] in norm(t) and 'Tabla de contenido' not in t), 0)
paginas = {}; cur = primera
for ent in indice + figuras + tablas:
    clave = norm(ent[0])[:45]
    for k in range(cur, n_pag):
        if clave in norm(paginas_txt[k]): paginas[ent[1]] = str(k + 1); cur = k; break
empaquetar(armar(paginas), salida)
print(f'{salida}: {n_pag} páginas, {len(indice)} títulos, {len(figuras)} figuras, {len(tablas)} tablas')
