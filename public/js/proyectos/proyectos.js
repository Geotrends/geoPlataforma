/* global REFINERIA_CARTAGENA_IMAGES, ALMA_MAGDALENA_IMAGES, ARCLAD_IMAGES, SEGOVIA_IMAGES, CCR_PALAGUA_IMAGES, CERREJON_IMAGES, SPIA_IMAGES */
/*
 * Proyectos (ciudades + industria en una sola lista).
 * - Cada card muestra badges: tipo (Ciudades / Industria) + servicios.
 * - Los chips filtran por todos, tipo o servicio. Con un servicio activo la card
 *   muestra la portada/título/descripción propios de ese servicio (si los tiene).
 * - Los textos de los badges salen de los chips de la propia página (así ES/EN
 *   se traducen en el HTML); solo hay dos servicios sin chip, definidos abajo.
 */
(function () {
    var isEn = document.documentElement.lang === 'en';
    var EXTRA_LABELS = isEn
        ? { 'clasificacion-fuentes': 'Source classification', 'medicion-vibraciones': 'Vibration measurement' }
        : { 'clasificacion-fuentes': 'Clasificación de fuentes', 'medicion-vibraciones': 'Medición de vibraciones' };
    var INDUSTRIA_IMAGES_BASE = '../../img_video/proyectos/industria/';

    var page = document.querySelector('.proyectos-page');
    var cards = Array.prototype.slice.call(document.querySelectorAll('.proyecto-card'));
    var tags = Array.prototype.slice.call(document.querySelectorAll('.proyectos-tags-top .proyectos-tag'));
    var emptyMsg = document.getElementById('proyectos-empty-message');
    var statusEl = document.getElementById('proyectos-status');
    var track = document.getElementById('proyectos-carousel-track');

    // Animación de entrada de la página (se repite al subir/bajar)
    if (page) {
        new IntersectionObserver(function (entries) {
            entries.forEach(function (e) { page.classList.toggle('proyectos-animated', e.isIntersecting); });
        }, { rootMargin: '0px 0px -5% 0px', threshold: 0.05 }).observe(page);
    }

    /* ---------- Datos de cada card ---------- */
    function tipoOf(card) { return (card.getAttribute('data-proyecto-categoria') || '').toLowerCase(); }
    function serviciosOf(card) {
        var s = card.getAttribute('data-servicios') || card.getAttribute('data-servicio') || '';
        return s.toLowerCase().split(/\s+/).filter(Boolean);
    }
    function labelOf(slug) {
        var chip = tags.filter(function (t) { return t.getAttribute('data-servicio') === slug; })[0];
        return chip ? chip.textContent : (EXTRA_LABELS[slug] || slug);
    }
    function attr(card, names) {
        for (var i = 0; i < names.length; i++) {
            var v = card.getAttribute(names[i]);
            if (v) return v;
        }
        return '';
    }

    /* ---------- Badges ---------- */
    cards.forEach(function (card) {
        var content = card.querySelector('.proyecto-card-content');
        if (!content) return;
        var tipo = tipoOf(card);
        var row = document.createElement('div');
        row.className = 'proyecto-card-badges';
        function addBadge(text, extraClass) {
            var b = document.createElement('span');
            b.className = 'proyecto-badge' + (extraClass ? ' ' + extraClass : '');
            b.textContent = text;
            row.appendChild(b);
        }
        addBadge(labelOf(tipo), 'proyecto-badge--tipo proyecto-badge--' + tipo);
        serviciosOf(card).forEach(function (s) { addBadge(labelOf(s)); });
        content.insertBefore(row, content.firstChild);
    });

    /* ---------- Portada / título / descripción según el servicio activo ---------- */
    var arrByName = {
        REFINERIA_CARTAGENA_IMAGES: typeof REFINERIA_CARTAGENA_IMAGES !== 'undefined' ? REFINERIA_CARTAGENA_IMAGES : [],
        ALMA_MAGDALENA_IMAGES: typeof ALMA_MAGDALENA_IMAGES !== 'undefined' ? ALMA_MAGDALENA_IMAGES : [],
        ARCLAD_IMAGES: typeof ARCLAD_IMAGES !== 'undefined' ? ARCLAD_IMAGES : [],
        SEGOVIA_IMAGES: typeof SEGOVIA_IMAGES !== 'undefined' ? SEGOVIA_IMAGES : [],
        CCR_PALAGUA_IMAGES: typeof CCR_PALAGUA_IMAGES !== 'undefined' ? CCR_PALAGUA_IMAGES : [],
        CERREJON_IMAGES: typeof CERREJON_IMAGES !== 'undefined' ? CERREJON_IMAGES : [],
        SPIA_IMAGES: typeof SPIA_IMAGES !== 'undefined' ? SPIA_IMAGES : []
    };

    function applyVariant(card, svc) {
        var wrap = card.querySelector('.proyecto-card-img');
        if (!wrap) return;
        var suffix = svc ? '-' + svc : '';

        if (tipoOf(card) === 'ciudades') {
            // Ciudades: varias portadas dentro de la card; se muestra la del servicio (o IoT / la primera)
            var variants = wrap.querySelectorAll('[class*="proyecto-card-portada-"]');
            var pick = (svc && wrap.querySelector('.proyecto-card-portada-' + svc)) ||
                wrap.querySelector('.proyecto-card-portada-iot') || variants[0];
            Array.prototype.forEach.call(variants, function (v) { v.style.display = v === pick ? 'block' : 'none'; });
            return;
        }

        // Industria: portada por background-image, con título y descripción por servicio
        var titulo = attr(card, ['data-proyecto-titulo' + suffix, 'data-proyecto-titulo']);
        var desc = attr(card, ['data-proyecto-desc' + suffix, 'data-proyecto-desc']);
        var titleEl = card.querySelector('.proyecto-card-title');
        var descEl = card.querySelector('.proyecto-card-desc');
        if (titleEl && titulo) titleEl.textContent = titulo;
        if (descEl && desc) descEl.textContent = desc;

        var video = wrap.querySelector('.proyecto-card-video');
        var sinImagen = card.getAttribute('data-proyecto-sin-imagen' + suffix) === 'true';
        var img = sinImagen ? '' : attr(card, ['data-proyecto-img' + suffix, 'data-proyecto-img']);
        if (img) {
            wrap.style.backgroundImage = "url('" + img + "')";
            if (video) video.style.display = 'none';
            return;
        }
        wrap.style.backgroundImage = '';
        if (video) { video.style.display = sinImagen ? 'none' : ''; return; }
        var arr = arrByName[wrap.getAttribute('data-img-from')];
        var carpeta = card.getAttribute('data-carpeta');
        if (arr && arr.length && carpeta) {
            wrap.style.backgroundImage = "url('" + INDUSTRIA_IMAGES_BASE + carpeta + '/' + encodeURIComponent(arr[0]) + "')";
        }
    }

    /* ---------- Filtros ---------- */
    var filtro = 'all';
    function isServicio(f) { return f !== 'all' && f !== 'ciudades' && f !== 'industria'; }
    function matches(card, f) {
        if (f === 'all') return true;
        if (f === 'ciudades' || f === 'industria') return tipoOf(card) === f;
        return serviciosOf(card).indexOf(f) !== -1;
    }

    /* ---------- Búsqueda por texto ---------- */
    var query = '';
    var searchInput = document.querySelector('.proyectos-search-bar .search-input');
    var searchIndex = new WeakMap();
    function normalize(t) {
        return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
    }
    /** Texto buscable de la card: atributos data-proyecto-* (sin imágenes), etiquetas y texto visible. */
    function haystackOf(card) {
        var h = searchIndex.get(card);
        if (h !== undefined) return h;
        var parts = [];
        Array.prototype.forEach.call(card.attributes, function (a) {
            if (/^data-proyecto-/.test(a.name) && !/img|sin-imagen/.test(a.name)) parts.push(a.value);
        });
        parts.push(labelOf(tipoOf(card)));
        serviciosOf(card).forEach(function (sv) { parts.push(labelOf(sv)); });
        parts.push(card.textContent);
        h = normalize(parts.join(' '));
        searchIndex.set(card, h);
        return h;
    }
    function matchesQuery(card) {
        if (!query) return true;
        var h = haystackOf(card);
        // Todas las palabras de la búsqueda deben aparecer (en cualquier orden)
        return query.split(' ').every(function (w) { return h.indexOf(w) !== -1; });
    }
    var emptyDefault = emptyMsg ? emptyMsg.textContent : '';

    function setFiltro(f) {
        filtro = f;
        var svc = isServicio(f) ? f : '';
        var shown = 0;
        cards.forEach(function (card) {
            var ok = matches(card, f) && matchesQuery(card);
            card.style.display = ok ? 'block' : 'none';
            card.classList.remove('exiting', 'animating');
            if (!ok) return;
            applyVariant(card, svc);
            card.style.animation = 'none';
            void card.offsetWidth;
            card.style.animation = '';
            card.style.animationDelay = (shown * 0.05) + 's';
            card.classList.add('animating');
            shown++;
        });
        if (emptyMsg) {
            emptyMsg.style.display = shown ? 'none' : 'flex';
            var raw = searchInput ? searchInput.value.trim() : '';
            emptyMsg.textContent = (!shown && query)
                ? (isEn ? 'No projects found for \u201c' + raw + '\u201d' : 'No encontramos proyectos para \u201c' + raw + '\u201d')
                : emptyDefault;
        }
        if (track) { track.style.display = shown ? 'flex' : 'none'; track.scrollLeft = 0; }
        document.querySelectorAll('.proyectos-tag').forEach(function (t) {
            var on = t.getAttribute('data-servicio') === f;
            t.classList.toggle('active', on);
            t.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (statusEl) {
            statusEl.textContent = isEn
                ? (shown === 1 ? '1 project shown' : shown + ' projects shown')
                : (shown === 1 ? '1 proyecto mostrado' : shown + ' proyectos mostrados');
        }
        if (typeof window.geoLazyVideosRefresh === 'function') {
            window.requestAnimationFrame(function () {
                window.geoLazyVideosRefresh();
                setTimeout(function () { window.geoLazyVideosRefresh(); }, 200);
            });
        }
    }

    // Chips móviles: copia de los de escritorio dentro del desplegable
    var mobileBox = document.getElementById('proyectos-tags-mobile');
    if (mobileBox) {
        mobileBox.innerHTML = '';
        tags.forEach(function (t) { mobileBox.appendChild(t.cloneNode(true)); });
    }
    document.querySelector('.proyectos-filters-container').addEventListener('click', function (e) {
        var tag = e.target.closest('.proyectos-tag');
        if (!tag) return;
        var f = tag.getAttribute('data-servicio');
        setFiltro(f);
        var url = new URL(window.location.href);
        if (f === 'all') url.searchParams.delete('servicio'); else url.searchParams.set('servicio', f);
        window.history.replaceState({}, '', url);
        closeFiltersDropdown();
    });

    // Búsqueda: filtra mientras se escribe (con pequeña espera) y se refleja en ?q=
    if (searchInput) {
        var searchTimer = null;
        var applySearch = function () {
            var next = normalize(searchInput.value);
            if (next === query) return;
            query = next;
            setFiltro(filtro);
            var url = new URL(window.location.href);
            if (query) url.searchParams.set('q', searchInput.value.trim()); else url.searchParams.delete('q');
            window.history.replaceState({}, '', url);
        };
        searchInput.addEventListener('input', function () {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(applySearch, 160);
        });
        searchInput.addEventListener('search', applySearch);
        searchInput.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchTimer); applySearch(); }
        });
    }

    var filtersToggle = document.getElementById('proyectos-filters-toggle');
    var filtersDropdown = document.getElementById('proyectos-filters-dropdown');
    function closeFiltersDropdown() {
        if (!filtersToggle || !filtersDropdown) return;
        filtersToggle.setAttribute('aria-expanded', 'false');
        filtersDropdown.setAttribute('aria-hidden', 'true');
        if (page) page.classList.remove('dropdown-open');
    }
    if (filtersToggle && filtersDropdown) {
        filtersToggle.addEventListener('click', function () {
            var open = filtersToggle.getAttribute('aria-expanded') === 'true';
            filtersToggle.setAttribute('aria-expanded', String(!open));
            filtersDropdown.setAttribute('aria-hidden', String(open));
            if (page) page.classList.toggle('dropdown-open', !open);
        });
    }

    /* ---------- Carrusel de cards ---------- */
    var prev = document.querySelector('.carousel-prev');
    var next = document.querySelector('.carousel-next');
    function go(delta) {
        if (!track) return;
        var card = track.querySelector('.proyecto-card');
        var w = card ? card.offsetWidth : 400;
        track.scrollBy({ left: (w + 20) * delta, behavior: (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'auto' : 'smooth' });
    }
    if (prev) prev.addEventListener('click', function () { go(-1); });
    if (next) next.addEventListener('click', function () { go(1); });

    /* ---------- Panel de detalle ---------- */
    var panel = document.getElementById('proyecto-panel');
    var backdrop = document.getElementById('proyecto-panel-backdrop');
    var closeBtn = document.getElementById('proyecto-panel-close');
    var panelTrack = document.getElementById('proyecto-panel-carousel-track');
    var panelTitle = document.getElementById('proyecto-panel-title');
    var panelCategoria = document.getElementById('proyecto-panel-categoria');
    var panelAno = document.getElementById('proyecto-panel-ano');
    var panelCliente = document.getElementById('proyecto-panel-cliente');
    var panelDesc = document.getElementById('proyecto-panel-desc');
    var imagenModal = document.getElementById('proyecto-imagen-modal');
    var imagenModalImg = document.getElementById('proyecto-imagen-modal-img');

    // Proyecto + servicio para los que la imagen del panel se puede ampliar
    var EXPANDIBLE = {
        'cornare': ['mapas-ruido'],
        'observatorio-envigado': ['geoespacial'],
        'arclad': ['modelacion-ruido'],
        'spia': ['modelacion-ruido-subacuatico']
    };
    function esExpandible(id, tipo, svc) {
        if (tipo === 'ciudades' && svc === 'webgis') return true;
        return !!(EXPANDIBLE[id] && EXPANDIBLE[id].indexOf(svc) !== -1);
    }

    function getPanelData(card, svc) {
        var s = svc ? '-' + svc : '';
        var tipo = tipoOf(card);
        var desc = [];
        if (svc) desc.push('data-proyecto-desc-full' + s, 'data-proyecto-desc' + s);
        desc.push('data-proyecto-desc-full', 'data-proyecto-desc-long', 'data-proyecto-desc');
        // Ciudades guarda la imagen del panel en data-proyecto-img; industria en data-proyecto-img-interna
        var img = tipo === 'ciudades'
            ? ['data-proyecto-img' + s, 'data-proyecto-img']
            : ['data-proyecto-img-interna' + s, 'data-proyecto-img-interna'];
        return {
            titulo: attr(card, ['data-proyecto-titulo' + s, 'data-proyecto-titulo']),
            ano: attr(card, ['data-proyecto-ano' + s, 'data-proyecto-ano']),
            cliente: attr(card, ['data-proyecto-cliente' + s, 'data-proyecto-cliente']),
            desc: attr(card, desc),
            img: attr(card, img)
        };
    }

    function buildPanelImage(card, data, svc) {
        panelTrack.innerHTML = '';
        var src = data.img || '../img_video/servicios/industria/clasificacionFuentes.webp';
        var slide = document.createElement('div');
        slide.className = 'proyecto-panel-carousel-slide active';
        var img = document.createElement('img');
        img.src = src;
        img.alt = data.titulo;
        img.className = 'proyecto-panel-img proyecto-panel-img-fit-16-9';
        slide.appendChild(img);
        if (esExpandible(card.getAttribute('data-proyecto'), tipoOf(card), svc)) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'proyecto-panel-expand-btn';
            btn.setAttribute('aria-label', isEn ? 'Enlarge image' : 'Ampliar imagen');
            btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>';
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                openImagenModal(src, data.titulo);
            });
            slide.appendChild(btn);
        }
        panelTrack.appendChild(slide);
    }

    /** Alinea el borde superior del panel al carrusel de cards (solo escritorio). */
    function syncPanelLayout() {
        var anchor = document.querySelector('.proyectos-cards-container');
        if (!page) return;
        if (window.matchMedia('(max-width: 900px)').matches || !anchor) {
            page.style.removeProperty('--proyecto-panel-top-px');
            return;
        }
        page.style.setProperty('--proyecto-panel-top-px', Math.max(8, Math.round(anchor.getBoundingClientRect().top)) + 'px');
    }
    var syncScheduled = false;
    function scheduleSync() {
        if (!document.body.classList.contains('proyecto-panel-open') || syncScheduled) return;
        syncScheduled = true;
        window.requestAnimationFrame(function () { syncScheduled = false; syncPanelLayout(); });
    }
    window.addEventListener('resize', scheduleSync, { passive: true });
    window.addEventListener('scroll', scheduleSync, { passive: true });

    /* ---------- Diálogos: inert cuando están cerrados, foco al abrir, trampa de foco y retorno ---------- */
    var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
    var panelReturnFocus = null;
    var modalReturnFocus = null;
    if (panel) panel.inert = true;
    if (imagenModal) imagenModal.inert = true;

    function focusablesIn(container) {
        return Array.prototype.filter.call(container.querySelectorAll(FOCUSABLE), function (el) {
            return el.offsetParent !== null || el === document.activeElement;
        });
    }
    function trapTab(e, container) {
        var list = focusablesIn(container);
        if (!list.length) { e.preventDefault(); return; }
        var first = list[0], last = list[list.length - 1];
        if (!container.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
        else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }

    function openPanel(card) {
        var svc = isServicio(filtro) ? filtro : '';
        var data = getPanelData(card, svc);
        buildPanelImage(card, data, svc);
        panelTitle.textContent = data.titulo;
        panelCategoria.textContent = labelOf(tipoOf(card));
        panelAno.textContent = data.ano;
        panelCliente.textContent = data.cliente;
        panelDesc.textContent = data.desc;
        syncPanelLayout();
        if (page) page.classList.add('proyecto-panel-open');
        document.body.classList.add('proyecto-panel-open');
        panelReturnFocus = document.activeElement;
        panel.inert = false;
        panel.setAttribute('aria-hidden', 'false');
        panel.style.pointerEvents = 'auto';
        backdrop.setAttribute('aria-hidden', 'false');
        backdrop.style.pointerEvents = 'auto';
        window.requestAnimationFrame(syncPanelLayout);
        if (closeBtn) setTimeout(function () { closeBtn.focus(); }, 60);
    }
    function closePanel() {
        var wasOpen = panel.getAttribute('aria-hidden') === 'false';
        if (page) {
            page.classList.remove('proyecto-panel-open');
            page.style.removeProperty('--proyecto-panel-top-px');
        }
        document.body.classList.remove('proyecto-panel-open');
        panel.setAttribute('aria-hidden', 'true');
        panel.inert = true;
        panel.style.pointerEvents = 'none';
        backdrop.setAttribute('aria-hidden', 'true');
        backdrop.style.pointerEvents = 'none';
        if (wasOpen && panelReturnFocus && document.contains(panelReturnFocus)) panelReturnFocus.focus();
        panelReturnFocus = null;
    }

    cards.forEach(function (card) {
        var link = card.querySelector('.proyecto-card-link-wrap');
        if (!link) return;
        link.addEventListener('click', function (e) { e.preventDefault(); openPanel(card); });
    });
    if (closeBtn) closeBtn.addEventListener('click', closePanel);
    if (backdrop) backdrop.addEventListener('click', closePanel);

    /* ---------- Imagen ampliada ---------- */
    function openImagenModal(src, titulo) {
        if (!imagenModal || !imagenModalImg) return;
        imagenModalImg.src = src;
        imagenModalImg.alt = titulo || '';
        modalReturnFocus = document.activeElement;
        imagenModal.inert = false;
        imagenModal.setAttribute('aria-hidden', 'false');
        document.body.classList.add('proyecto-imagen-modal-open');
        var mc = document.getElementById('proyecto-imagen-modal-close');
        if (mc) setTimeout(function () { mc.focus(); }, 60);
    }
    function closeImagenModal() {
        if (!imagenModal) return;
        imagenModal.setAttribute('aria-hidden', 'true');
        imagenModal.inert = true;
        document.body.classList.remove('proyecto-imagen-modal-open');
        if (modalReturnFocus && document.contains(modalReturnFocus)) modalReturnFocus.focus();
        modalReturnFocus = null;
    }
    var modalClose = document.getElementById('proyecto-imagen-modal-close');
    var modalBackdrop = document.getElementById('proyecto-imagen-modal-backdrop');
    if (modalClose) modalClose.addEventListener('click', closeImagenModal);
    if (modalBackdrop) modalBackdrop.addEventListener('click', closeImagenModal);
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Tab') {
            if (imagenModal && imagenModal.getAttribute('aria-hidden') === 'false') trapTab(e, imagenModal);
            else if (panel && panel.getAttribute('aria-hidden') === 'false') trapTab(e, panel);
            return;
        }
        if (e.key !== 'Escape') return;
        if (imagenModal && imagenModal.getAttribute('aria-hidden') === 'false') closeImagenModal();
        else closePanel();
    });

    /* ---------- Arranque: ?servicio=xxx preselecciona chip, ?proyecto=xxx abre el panel ---------- */
    var params = new URLSearchParams(window.location.search);
    var qInicial = params.get('q');
    if (qInicial && searchInput) { searchInput.value = qInicial; query = normalize(qInicial); }
    var inicial = params.get('servicio') || 'all';
    var chipExiste = tags.some(function (t) { return t.getAttribute('data-servicio') === inicial; });
    setFiltro(chipExiste ? inicial : 'all');

    var abrir = params.get('proyecto');
    if (abrir) {
        var card = document.querySelector('.proyecto-card[data-proyecto="' + CSS.escape(abrir) + '"]');
        if (card) {
            if (card.style.display === 'none') setFiltro('all');
            setTimeout(function () { openPanel(card); }, 150);
        }
    }
})();
