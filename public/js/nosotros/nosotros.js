(function() {
    var tabs = document.querySelectorAll('.about-tab[data-tab]');
    var panel = document.getElementById('about-panel');
    var panelTitle = document.getElementById('about-panel-title');
    var panelBody = document.getElementById('about-panel-body');
    var gridWrap = document.getElementById('about-equipo-grid');
    var detalleWrap = document.querySelector('.about-equipo-detalle-wrap');

    // El primer panel ya está en la página; los demás, en <template data-panel>
    var content = { 'quienes-somos': { title: panelTitle.textContent, body: panelBody.innerHTML } };
    document.querySelectorAll('template[data-panel]').forEach(function(t) {
        content[t.getAttribute('data-panel')] = { title: t.getAttribute('data-titulo'), body: t.innerHTML };
    });

    function showPanel(key) {
        var c = content[key];
        if (!c) return;
        if (panel) {
            panel.hidden = false;
            panel.removeAttribute('aria-hidden');
            panel.style.opacity = '1';
            panel.setAttribute('data-tab-active', key);
        }
        if (panel && panelBody && panelTitle) {
            panel.classList.add('about-panel-exit');
            setTimeout(function() {
                panelTitle.textContent = c.title;
                panelBody.innerHTML = c.body;
                panel.classList.remove('about-panel-exit');
                void panel.offsetWidth;
                panel.classList.add('about-panel-enter');
                setTimeout(function() {
                    panel.classList.remove('about-panel-enter');
                }, 550);
            }, 280);
        }
        if (gridWrap) {
            if (key === 'quienes-somos') {
                gridWrap.removeAttribute('hidden');
                gridWrap.setAttribute('aria-hidden', 'false');
                gridWrap.style.opacity = '1';
            } else {
                gridWrap.setAttribute('hidden', '');
                gridWrap.setAttribute('aria-hidden', 'true');
            }
        }
        // Mostrar/ocultar sección detallada solo en "Quiénes somos"
        if (detalleWrap) {
            if (key === 'quienes-somos') {
                detalleWrap.setAttribute('data-visible', 'true');
                detalleWrap.style.display = 'block';
            } else {
                detalleWrap.setAttribute('data-visible', 'false');
                detalleWrap.style.display = 'none';
            }
        }
    }

    tabs.forEach(function(tab) {
        tab.addEventListener('click', function() {
            var key = tab.getAttribute('data-tab');
            if (!key) return;
            showPanel(key);
            tabs.forEach(function(t) {
                t.classList.remove('active');
                t.setAttribute('aria-pressed', 'false');
            });
            tab.classList.add('active');
            tab.setAttribute('aria-pressed', 'true');
        });
    });

    // Mostrar sección detallada al cargar si "Quiénes somos" está activa por defecto
    var activeTab = document.querySelector('.about-tab.active');
    if (activeTab) {
        var activeKey = activeTab.getAttribute('data-tab');
        if (activeKey === 'quienes-somos' && detalleWrap) {
            detalleWrap.setAttribute('data-visible', 'true');
            detalleWrap.style.display = 'block';
        }
    }

    // Carrusel de equipo para responsive
    (function() {
        var carouselWrap = document.querySelector('.about-equipo-carousel-mobile');
        if (!carouselWrap) return;
        
        var track = document.getElementById('about-equipo-track-mobile');
        var prevBtn = carouselWrap.querySelector('.about-equipo-carousel-prev');
        var nextBtn = carouselWrap.querySelector('.about-equipo-carousel-next');
        var cards = track ? track.querySelectorAll('.about-equipo-card') : [];
        
        if (!track || cards.length === 0) return;
        
        var currentIndex = 0;
        var cardWidth = 0;
        var gap = 20; // gap entre cards (1.25rem = 20px aproximadamente)
        
        function updateCardWidth() {
            if (cards.length > 0 && cards[0]) {
                var card = cards[0];
                var computedStyle = window.getComputedStyle(card);
                cardWidth = card.offsetWidth + gap;
            }
        }
        
        function scrollToIndex(index) {
            if (!track) return;
            updateCardWidth();
            var scrollPosition = index * cardWidth;
            track.scrollTo({
                left: scrollPosition,
                behavior: (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'auto' : 'smooth'
            });
            currentIndex = index;
            updateButtons();
        }
        
        function updateButtons() {
            if (prevBtn) {
                prevBtn.disabled = currentIndex === 0;
                prevBtn.style.opacity = currentIndex === 0 ? '0.5' : '1';
                prevBtn.style.cursor = currentIndex === 0 ? 'not-allowed' : 'pointer';
            }
            if (nextBtn) {
                nextBtn.disabled = currentIndex >= cards.length - 1;
                nextBtn.style.opacity = currentIndex >= cards.length - 1 ? '0.5' : '1';
                nextBtn.style.cursor = currentIndex >= cards.length - 1 ? 'not-allowed' : 'pointer';
            }
        }
        
        function goToNext() {
            if (currentIndex < cards.length - 1) {
                scrollToIndex(currentIndex + 1);
            }
        }
        
        function goToPrev() {
            if (currentIndex > 0) {
                scrollToIndex(currentIndex - 1);
            }
        }
        
        if (prevBtn) {
            prevBtn.addEventListener('click', function(e) {
                e.preventDefault();
                if (currentIndex > 0) {
                    goToPrev();
                }
            });
        }
        
        if (nextBtn) {
            nextBtn.addEventListener('click', function(e) {
                e.preventDefault();
                if (currentIndex < cards.length - 1) {
                    goToNext();
                }
            });
        }
        
        // Actualizar índice basado en el scroll
        if (track) {
            track.addEventListener('scroll', function() {
                updateCardWidth();
                var scrollLeft = track.scrollLeft;
                var newIndex = Math.round(scrollLeft / cardWidth);
                if (newIndex !== currentIndex && newIndex >= 0 && newIndex < cards.length) {
                    currentIndex = newIndex;
                    updateButtons();
                }
            });
        }
        
        // Inicializar botones
        updateButtons();
        
        // Actualizar en resize
        var resizeTimeout;
        window.addEventListener('resize', function() {
            clearTimeout(resizeTimeout);
            resizeTimeout = setTimeout(function() {
                updateCardWidth();
                scrollToIndex(currentIndex);
            }, 150);
        });
        
        // Inicializar al cargar
        updateCardWidth();
    })();

    // Animaciones por scroll: cada sección aparece al entrar en vista (todos los responsive)
    (function() {
        var config = { rootMargin: '0px 0px -5% 0px', threshold: 0.05 };

        function toggleWithReflow(el, className) {
            return function(entries) {
                entries.forEach(function(e) {
                    if (e.isIntersecting) {
                        el.classList.remove(className);
                        void el.offsetWidth;
                        el.classList.add(className);
                    } else {
                        el.classList.remove(className);
                    }
                });
            };
        }

        var mainCard = document.querySelector('.about-main-card');
        if (mainCard) {
            (new IntersectionObserver(toggleWithReflow(mainCard, 'about-main-animated'), config)).observe(mainCard);
        }
        var equipoGrid = document.getElementById('about-equipo-grid');
        if (equipoGrid) {
            (new IntersectionObserver(toggleWithReflow(equipoGrid, 'about-equipo-animated'), config)).observe(equipoGrid);
        }
        var detalleWrap = document.querySelector('.about-equipo-detalle-wrap');
        if (detalleWrap) {
            (new IntersectionObserver(toggleWithReflow(detalleWrap, 'about-detalle-animated'), config)).observe(detalleWrap);
        }
    })();


    // Movimiento: barra de progreso, parallax del fondo y revelado de bandas
    (function() {
        var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var bar = document.createElement('div');
        bar.className = 'about-progress';
        bar.setAttribute('aria-hidden', 'true');
        document.body.appendChild(bar);
        var video = document.querySelector('.about-bg-video');
        var ticking = false;
        function update() {
            var max = document.documentElement.scrollHeight - window.innerHeight;
            var y = window.pageYOffset || 0;
            bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, y / max) : 0) + ')';
            if (video && !reduce) video.style.transform = 'translate3d(0,' + Math.round(y * -0.06) + 'px,0) scale(1.08)';
            ticking = false;
        }
        window.addEventListener('scroll', function() {
            if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
        }, { passive: true });
        update();

        if (reduce || !('IntersectionObserver' in window)) return;
        var targets = document.querySelectorAll('.about-equipo-grid-wrap, .about-equipo-detalle-wrap');
        var io = new IntersectionObserver(function(entries) {
            entries.forEach(function(e) {
                if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
            });
        }, { threshold: 0.08 });
        targets.forEach(function(t) { t.classList.add('about-reveal'); io.observe(t); });
    })();


    // Galería del equipo: las fotos llegan en una lista plana (la arma el CMS) y aquí se reparten de dos en dos
    // en columnas, alternando la grande y la pequeña. Sirve para cualquier cantidad de integrantes.
    (function() {
        var grid = document.querySelector('.about-equipo-meet-grid--dynamic');
        if (!grid) return;
        var ovals = Array.prototype.slice.call(grid.querySelectorAll(':scope > .about-equipo-oval'));
        var col;
        ovals.forEach(function(oval, i) {
            if (i % 2 === 0) {
                col = document.createElement('div');
                col.className = 'about-equipo-col';
                grid.appendChild(col);
            }
            oval.classList.add('about-equipo-oval--' + ((i % 8) + 1));
            col.appendChild(oval);
        });
    })();

})();
