/**
 * Vídeos decorativos (muted): no descargan hasta estar cerca del viewport y se pausan al salir.
 * Los que están bajo el primer pantallazo no llevan autoplay en el HTML: con autoplay Chrome ignora preload="none".
 * En la home, el hero y el vídeo IoT (sección Geotrends) cargan siempre de inmediato.
 * Expone window.geoLazyVideosRefresh() por si el layout cambia (p. ej. filtros en proyectos).
 * Garantiza reproducción en Safari/iOS/Android: muted + playsinline + reintento al hacerse visibles.
 */
(function () {
    var ROOT_MARGIN = '180px 0px';

    /**
     * Movimiento: se respeta prefers-reduced-motion y Save-Data (arrancan en pausa, con el poster visible)
     * y siempre hay un botón para pausar/reproducir los vídeos decorativos (WCAG 2.2.2).
     */
    var reduceMotionMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    var motionPaused = !!((reduceMotionMq && reduceMotionMq.matches) || (conn && conn.saveData));
    var toggleBtn = null;
    /** El navegador rechazó el autoplay (p. ej. iPhone en modo de bajo consumo): se reanuda con el primer toque. */
    var autoplayBlocked = false;

    /** Siempre con prioridad: mismo comportamiento en cualquier tamaño de pantalla. */
    function isEagerPriorityVideo(v) {
        return v.matches && (v.matches('.hero-video-bg') || v.matches('.geotrends-video'));
    }

    function isNearViewport(el) {
        var r = el.getBoundingClientRect();
        var m = 200;
        return r.bottom > -m && r.top < (window.innerHeight || document.documentElement.clientHeight) + m;
    }

    function isEffectivelyHidden(el) {
        if (!el || !el.getBoundingClientRect) return true;
        var r = el.getBoundingClientRect();
        if (r.width < 2 && r.height < 2) return true;
        var st = window.getComputedStyle(el);
        // No usar opacity: las cards animan de 0→1 y bloqueaban la activación del video
        if (st.display === 'none' || st.visibility === 'hidden') return true;
        // Si un ancestro (p. ej. la card) está oculto, el vídeo tampoco debe activarse
        var p = el.parentElement;
        while (p && p !== document.body) {
            var pst = window.getComputedStyle(p);
            if (pst.display === 'none' || pst.visibility === 'hidden') return true;
            p = p.parentElement;
        }
        return false;
    }

    /** Atributos / props necesarios para autoplay en Safari, iOS y Android. */
    function prepareForAutoplay(v) {
        if (!v) return;
        v.muted = true;
        v.defaultMuted = true;
        v.setAttribute('muted', '');
        v.setAttribute('playsinline', '');
        v.setAttribute('webkit-playsinline', 'true');
        v.playsInline = true;
        v.loop = true;
        // Evita que controles nativos o PiP interrumpan el loop decorativo
        v.removeAttribute('controls');
        v.disablePictureInPicture = true;
    }

    /** Los posters de vídeos fuera de pantalla viven en data-poster: se asignan al acercarse (no pesan en la carga inicial). */
    function applyPoster(v) {
        if (v && v.dataset && v.dataset.poster && !v.getAttribute('poster')) {
            v.setAttribute('poster', v.dataset.poster);
        }
    }

    function tryPlay(v) {
        if (!v || motionPaused) return;
        prepareForAutoplay(v);
        try {
            var p = v.play();
            if (p && typeof p.catch === 'function') {
                p.catch(function () {
                    // Reintento breve: iOS a veces rechaza el primer play tras mostrar el elemento
                    setTimeout(function () {
                        if (isEffectivelyHidden(v)) return;
                        prepareForAutoplay(v);
                        var p2 = v.play();
                        if (p2 && typeof p2.catch === 'function') p2.catch(function (e) {
                            if (e && e.name === 'NotAllowedError') setAutoplayBlocked(true);
                        });
                    }, 120);
                });
            }
        } catch (e) {}
    }

    /**
     * @param {HTMLVideoElement} v
     * @param {{ skipLoad?: boolean }} opts Si skipLoad: no llamar a load() (evita evento "abort" que
     *   en inicio.js activaba el fallback del hero y ocultaba el vídeo al reiniciar la descarga).
     */
    function activateVideo(v, opts) {
        if (!v) return;
        opts = opts || {};
        prepareForAutoplay(v);
        applyPoster(v);
        if (motionPaused) {
            // Sin reproducir ni descargar más allá del poster; el botón de movimiento lo reactiva
            v.removeAttribute('autoplay');
            try { v.pause(); } catch (e) {}
            return;
        }
        v.dataset.lazyActivated = '1';
        v.preload = 'auto';
        if (!opts.skipLoad) {
            try {
                // Solo load() si aún no hay datos (evita reinicios innecesarios)
                if (v.readyState < 2) v.load();
            } catch (e) {}
        }
        tryPlay(v);
    }

    function tryActivate(v) {
        if (isEffectivelyHidden(v)) {
            // Pausar vídeos ocultos (ahorro + evita que queden congelados al volver)
            try {
                if (!v.paused) v.pause();
            } catch (e) {}
            return;
        }
        if (isNearViewport(v)) applyPoster(v);
        if (motionPaused) return;
        if (v.dataset.lazyActivated === '1') {
            // Ya activado: si está visible y pausado (p. ej. tras cambiar de pestaña), reanudar
            if (v.paused) tryPlay(v);
            return;
        }
        if (isNearViewport(v)) activateVideo(v);
    }

    function collect() {
        return Array.prototype.slice.call(
            document.querySelectorAll('video[muted]')
        );
    }

    function setAutoplayBlocked(blocked) {
        if (autoplayBlocked === blocked) return;
        autoplayBlocked = blocked;
        renderToggle();
    }

    /** Dentro de un gesto iOS sí permite play(), también en modo de bajo consumo. */
    function resumeBlocked() {
        if (!autoplayBlocked || motionPaused) return;
        setAutoplayBlocked(false);
        collect().filter(isNearViewport).forEach(tryActivate);
    }

    function isStopped() {
        return motionPaused || autoplayBlocked;
    }

    function motionLabel() {
        return isStopped() ? window.GEO_TEXTOS.videosReproducir : window.GEO_TEXTOS.videosPausar;
    }

    function renderToggle() {
        if (!toggleBtn) return;
        toggleBtn.setAttribute('aria-pressed', isStopped() ? 'true' : 'false');
        toggleBtn.setAttribute('aria-label', motionLabel());
        toggleBtn.title = motionLabel();
        toggleBtn.innerHTML = isStopped()
            ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>'
            : '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
    }

    function setMotionPaused(paused) {
        motionPaused = paused;
        renderToggle();
        if (paused) {
            collect().forEach(function (v) { try { v.pause(); } catch (e) {} });
        } else {
            collect().forEach(function (v) {
                if (isEagerPriorityVideo(v)) activateVideo(v, { skipLoad: false });
                else tryActivate(v);
            });
        }
    }

    function createToggle() {
        toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'motion-toggle';
        toggleBtn.addEventListener('click', function () {
            if (autoplayBlocked && !motionPaused) resumeBlocked();
            else setMotionPaused(!motionPaused);
        });
        document.body.appendChild(toggleBtn);
        renderToggle();
    }

    function init() {
        var videos = collect();
        if (!videos.length) return;
        createToggle();
        ['touchend', 'click', 'keydown'].forEach(function (type) {
            document.addEventListener(type, function (e) {
                // El botón de movimiento atiende su propio clic
                if (toggleBtn.contains(e.target)) return;
                resumeBlocked();
            }, { passive: true });
        });

        var lazyList = [];
        videos.forEach(function (v) {
            prepareForAutoplay(v);
            if (isEagerPriorityVideo(v)) {
                if (!motionPaused) v.preload = 'auto';
                activateVideo(v, { skipLoad: true });
            } else {
                v.preload = 'none';
                lazyList.push(v);
            }
        });

        function onIntersect(entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) tryActivate(entry.target);
                else if (!entry.target.paused) entry.target.pause();
            });
        }

        var io =
            'IntersectionObserver' in window
                ? new IntersectionObserver(onIntersect, {
                      root: null,
                      rootMargin: ROOT_MARGIN,
                      threshold: 0.01,
                  })
                : null;

        lazyList.forEach(function (v) {
            tryActivate(v);
        });

        // Observar todos (también los prioritarios) para pausarlos al salir de pantalla
        if (io) {
            videos.forEach(function (v) {
                io.observe(v);
            });
        }

        if (!io) {
            lazyList.forEach(function (v) {
                tryActivate(v);
            });
        }

        // iOS/Safari: al volver a la pestaña, reanudar vídeos visibles
        document.addEventListener('visibilitychange', function () {
            if (document.hidden) return;
            collect().forEach(function (v) {
                if (v.dataset.lazyActivated === '1' && isNearViewport(v) && !isEffectivelyHidden(v) && v.paused) tryPlay(v);
            });
        });
    }

    /**
     * Revisa vídeos en un contenedor (o en todo el documento) y activa/reanuda los visibles.
     * Llamar tras filtrar tags de proyectos o mostrar/ocultar portadas.
     */
    window.geoLazyVideosRefresh = function (root) {
        var scope = root && root.querySelectorAll ? root : document;
        var list = scope.querySelectorAll
            ? scope.querySelectorAll('video[muted]')
            : collect();
        Array.prototype.forEach.call(list, function (v) {
            tryActivate(v);
            // Si ya estaba activado y ahora es visible, forzar play
            if (!isEffectivelyHidden(v) && isNearViewport(v) && v.dataset.lazyActivated === '1') {
                tryPlay(v);
            }
        });
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
