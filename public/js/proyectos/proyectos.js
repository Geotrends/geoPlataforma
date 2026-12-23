/*
 * Carrusel de proyectos del inicio: filtros por tipo y por servicio, flechas y ventana de detalle.
 * Con un servicio activo, la tarjeta y la ventana usan la portada y la descripción de ese servicio (si las tienen).
 * Direcciones: ?servicio=iot#proyectos llega filtrado y ?proyecto=slug#proyectos abre el detalle.
 */
(function () {
    var seccion = document.getElementById('proyectos');
    if (!seccion) return;
    var T = window.GEO_TEXTOS;
    var lista = function (sel) { return Array.prototype.slice.call(seccion.querySelectorAll(sel)); };
    var porId = function (id) { return document.getElementById(id); };

    var cards = lista('.proyecto-card');
    var tipos = lista('.proyectos-filtro[data-tipo]');
    var servicios = lista('.proyectos-filtro[data-servicio]');
    var track = porId('home-projects-track');
    var tipo = 'all';
    var servicio = '';

    /* ---------- Datos de cada tarjeta ---------- */
    function tipoDe(card) { return card.getAttribute('data-proyecto-categoria'); }
    function serviciosDe(card) { return card.getAttribute('data-servicios').split(/\s+/).filter(Boolean); }
    /** Primer dato con valor: el del servicio activo y, si no hay, el general. */
    function dato(card, nombres) {
        var sufijos = servicio ? ['-' + servicio, ''] : [''];
        for (var i = 0; i < sufijos.length; i++) {
            for (var j = 0; j < nombres.length; j++) {
                var v = card.getAttribute('data-proyecto-' + nombres[j] + sufijos[i]);
                if (v) return v;
            }
        }
        return '';
    }
    function etiquetaDeTipo(t) {
        return tipos.filter(function (b) { return b.getAttribute('data-tipo') === t; })[0].textContent;
    }

    var originales = new Map(cards.map(function (card) {
        return [card, {
            img: card.querySelector('.proyecto-card-img').getAttribute('src'),
            desc: card.querySelector('.proyecto-card-desc').textContent
        }];
    }));

    /** Portada fija del servicio activo (de un video se usa su imagen de portada). */
    function portadaDe(card) {
        if (!servicio) return '';
        return ['portada-', 'poster-', 'img-'].map(function (n) {
            return card.getAttribute('data-proyecto-' + n + servicio) || '';
        }).filter(function (ruta) { return ruta && !/\.(mp4|webm)$/i.test(ruta); })[0] || '';
    }
    function pintarCard(card) {
        var original = originales.get(card);
        var img = card.querySelector('.proyecto-card-img');
        var src = portadaDe(card) || original.img;
        if (img.getAttribute('src') !== src) img.setAttribute('src', src);
        card.querySelector('.proyecto-card-desc').textContent =
            (servicio && card.getAttribute('data-proyecto-desc-' + servicio)) || original.desc;
    }

    /* ---------- Filtros ---------- */
    function esDelTipo(card) { return tipo === 'all' || tipoDe(card) === tipo; }

    function filtrar() {
        var visibles = 0;
        cards.forEach(function (card) {
            var ok = esDelTipo(card) && (!servicio || serviciosDe(card).indexOf(servicio) !== -1);
            card.hidden = !ok;
            if (!ok) return;
            visibles++;
            pintarCard(card);
        });
        tipos.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-tipo') === tipo)); });
        servicios.forEach(function (b) {
            var s = b.getAttribute('data-servicio');
            b.setAttribute('aria-pressed', String(s === servicio));
            // Solo los servicios que tienen algún proyecto de ese tipo
            b.hidden = !cards.some(function (c) { return esDelTipo(c) && serviciosDe(c).indexOf(s) !== -1; });
        });
        porId('proyectos-vacio').hidden = visibles > 0;
        porId('proyectos-status').textContent =
            visibles + ' ' + (visibles === 1 ? T.proyectoMostrado : T.proyectosMostrados);
        track.scrollLeft = 0;
        actualizarFlechas();
    }
    function guardarEnUrl() {
        var url = new URL(window.location.href);
        var valor = servicio || (tipo === 'all' ? '' : tipo);
        if (valor) url.searchParams.set('servicio', valor); else url.searchParams.delete('servicio');
        url.searchParams.delete('proyecto');
        window.history.replaceState(window.history.state, '', url);
    }
    seccion.querySelector('.proyectos-filtros').addEventListener('click', function (e) {
        var b = e.target.closest('.proyectos-filtro');
        if (!b) return;
        if (b.hasAttribute('data-tipo')) {
            tipo = b.getAttribute('data-tipo');
            servicio = '';
        } else {
            var s = b.getAttribute('data-servicio');
            servicio = s === servicio ? '' : s; // un segundo clic quita el filtro
        }
        filtrar();
        guardarEnUrl();
    });

    /* ---------- Flechas ---------- */
    var anterior = seccion.querySelector('.home-projects-carousel-prev');
    var siguiente = seccion.querySelector('.home-projects-carousel-next');
    var sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
    function mover(sentido) {
        var card = track.querySelector('.proyecto-card:not([hidden])');
        if (!card) return;
        var paso = card.offsetWidth + parseFloat(getComputedStyle(track).columnGap || 0);
        track.scrollBy({ left: paso * sentido, behavior: sinMovimiento.matches ? 'auto' : 'smooth' });
    }
    // aria-disabled y no disabled: un botón deshabilitado pierde el foco del teclado al llegar al final
    function actualizarFlechas() {
        anterior.setAttribute('aria-disabled', String(track.scrollLeft <= 4));
        siguiente.setAttribute('aria-disabled', String(track.scrollLeft + track.clientWidth >= track.scrollWidth - 4));
    }
    anterior.addEventListener('click', function () { mover(-1); });
    siguiente.addEventListener('click', function () { mover(1); });
    track.addEventListener('scroll', actualizarFlechas, { passive: true });
    window.addEventListener('resize', actualizarFlechas, { passive: true });

    /* ---------- Ventana de detalle e imagen ampliada (<dialog>: foco, Escape y fondo los maneja el navegador) ---------- */
    var modal = porId('proyecto-modal');
    var ampliada = porId('proyecto-ampliada');
    var modalImg = porId('proyecto-modal-img');
    var ampliar = porId('proyecto-modal-ampliar');
    ampliar.setAttribute('aria-label', T.proyectoAmpliar);

    function abrir(card) {
        var titulo = dato(card, ['titulo']);
        var img = dato(card, ['img']) || portadaDe(card) || originales.get(card).img;
        modalImg.src = img;
        modalImg.alt = titulo;
        porId('proyecto-modal-title').textContent = titulo;
        porId('proyecto-modal-desc').textContent = dato(card, ['desc-full', 'desc']);
        var valores = { categoria: etiquetaDeTipo(tipoDe(card)), ano: dato(card, ['ano']), cliente: dato(card, ['cliente']) };
        Array.prototype.forEach.call(modal.querySelectorAll('[data-dato]'), function (p) {
            var v = valores[p.getAttribute('data-dato')];
            p.hidden = !v;
            p.querySelector('span').textContent = v;
        });
        var badges = porId('proyecto-modal-badges');
        badges.textContent = '';
        card.getAttribute('data-etiquetas').split('|').filter(Boolean).forEach(function (nombre) {
            var li = document.createElement('li');
            li.className = 'proyecto-badge';
            li.textContent = nombre;
            badges.appendChild(li);
        });
        ampliar.hidden = !card.getAttribute('data-ampliable');
        modal.showModal();
        modal.scrollTop = 0;
    }
    track.addEventListener('click', function (e) {
        var link = e.target.closest('.proyecto-card-link');
        // Con Ctrl/Cmd se abre en otra pestaña, como cualquier enlace
        if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        abrir(link.closest('.proyecto-card'));
    });
    ampliar.addEventListener('click', function () {
        var img = porId('proyecto-ampliada-img');
        img.src = modalImg.src;
        img.alt = modalImg.alt;
        ampliada.showModal();
    });
    [modal, ampliada].forEach(function (d) {
        d.addEventListener('click', function (e) {
            if (e.target === d || e.target.closest('[data-cerrar]')) d.close();
        });
    });

    /* ---------- Arranque ---------- */
    var params = new URLSearchParams(window.location.search);
    var inicial = params.get('servicio');
    if (inicial === 'ciudades' || inicial === 'industria') tipo = inicial;
    else if (servicios.some(function (b) { return b.getAttribute('data-servicio') === inicial; })) servicio = inicial;
    filtrar();

    var pedido = params.get('proyecto');
    var card = cards.filter(function (c) { return c.getAttribute('data-proyecto') === pedido; })[0];
    if (card) abrir(card);
})();
