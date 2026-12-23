// Detectar sección actual y cambiar color del navbar (optimizado para scroll fluido)
var navbar = document.getElementById('navbar');
var sectionsCache = [];
var navbarIsScrolled = false;
var isHomePage = document.body && document.body.classList.contains('page-home');

function refreshSectionsCache() {
    sectionsCache = Array.from(document.querySelectorAll('section'));
}

// Solo toca classList cuando cambia el tono: quitar y volver a poner las clases en cada
// frame invalidaba el estilo y forzaba un recálculo al leer offsetTop justo después.
var navbarTone = null;
function setNavbarTone(tone) {
    if (tone === navbarTone) return;
    navbarTone = tone;
    navbar.classList.toggle('section-image', tone === 'section-image');
    navbar.classList.toggle('section-dark', tone === 'section-dark');
}

function setNavbarScrolled(value) {
    if (navbarIsScrolled === value && navbar.classList.contains('scrolled') === value) return;
    navbarIsScrolled = value;
    navbar.classList.toggle('scrolled', value);
}

function updateNavbarColor() {
    if (!navbar) return;
    var scrollY = window.scrollY || window.pageYOffset;

    // En home lo mantenemos siempre estable para evitar salto visual al iniciar scroll.
    if (isHomePage) {
        setNavbarScrolled(true);
    } else {
        // Histeresis para evitar parpadeo al cruzar el umbral.
        var shouldBeScrolled = navbarIsScrolled ? scrollY > 30 : scrollY > 70;
        setNavbarScrolled(shouldBeScrolled);
        if (!shouldBeScrolled) {
            setNavbarTone(null);
            return;
        }
    }

    var currentSection = null;
    for (var i = 0; i < sectionsCache.length; i++) {
        var section = sectionsCache[i];
        var sectionTop = section.offsetTop;
        var sectionBottom = sectionTop + section.offsetHeight;
        if (scrollY >= sectionTop - 100 && scrollY < sectionBottom) {
            currentSection = section;
            break;
        }
    }

    if (!currentSection) {
        setNavbarTone(null);
        return;
    }

    var sectionClass = currentSection.className;
    if (
        sectionClass.includes('geotrends-section') ||
        sectionClass.includes('tech-section') ||
        sectionClass.includes('dashboard-section')
    ) {
        setNavbarTone('section-dark');
    } else if (
        sectionClass.includes('hero') ||
        sectionClass.includes('wind-section') ||
        sectionClass.includes('process-section')
    ) {
        setNavbarTone('section-image');
    } else {
        setNavbarTone('section-dark');
    }
}

var navbarTicking = false;
function onScrollNavbar() {
    if (navbarTicking) return;
    navbarTicking = true;
    requestAnimationFrame(function() {
        updateNavbarColor();
        navbarTicking = false;
    });
}

refreshSectionsCache();
updateNavbarColor();
window.addEventListener('scroll', onScrollNavbar, { passive: true });
window.addEventListener('resize', function() {
    refreshSectionsCache();
    updateNavbarColor();
}, { passive: true });

// Marcar enlace activo según la página actual
(function() {
    var currentPage = window.location.pathname.split('/').pop() || 'index.html';
    var navLinks = document.querySelectorAll('.nav-links > li > a');
    
    navLinks.forEach(function(link) {
        var linkHref = link.getAttribute('href');
        if (linkHref === currentPage || (currentPage === '' && linkHref === 'index.html')) {
            link.classList.add('active');
        }
        
        // Agregar clase activa al hacer click
        link.addEventListener('click', function() {
            navLinks.forEach(function(l) { l.classList.remove('active'); });
            this.classList.add('active');
        });
    });
})();

// FAQ: acordeón (expandir/colapsar) + filtro por categoría
(function() {
    var faqSection = document.getElementById('faq-section');
    if (!faqSection) return;
    var items = faqSection.querySelectorAll('.faq-item');
    var navItems = faqSection.querySelectorAll('.faq-nav-item');

    items.forEach(function(item) {
        var btn = item.querySelector('.faq-question');
        if (!btn) return;
        btn.addEventListener('click', function() {
            var isOpen = item.classList.contains('faq-item-open');
            items.forEach(function(i) {
                i.classList.remove('faq-item-open');
                var q = i.querySelector('.faq-question');
                if (q) q.setAttribute('aria-expanded', 'false');
            });
            if (!isOpen) {
                item.classList.add('faq-item-open');
                btn.setAttribute('aria-expanded', 'true');
            }
        });
    });

    function filterByCategory(cat) {
        items.forEach(function(item) {
            var catItem = item.getAttribute('data-category');
            if (catItem === cat) {
                item.classList.remove('faq-item-hidden');
            } else {
                item.classList.add('faq-item-hidden');
            }
        });
        navItems.forEach(function(nav) {
            var isActive = nav.getAttribute('data-category') === cat;
            nav.classList.toggle('active', isActive);
            nav.setAttribute('aria-pressed', String(isActive));
        });
    }

    navItems.forEach(function(nav) {
        nav.addEventListener('click', function() {
            filterByCategory(nav.getAttribute('data-category'));
        });
    });

    filterByCategory('general');
})();

// Animaciones por scroll: se repiten al subir/bajar en todos los breakpoints (móvil, tablet, desktop)
function setupScrollAnimations() {
    var config = { rootMargin: '0px 0px -5% 0px', threshold: 0.05 };

    function toggleWithReflow(el, className) {
        return function(entries) {
            entries.forEach(function(e) {
                if (e.isIntersecting) {
                    el.classList.remove(className);
                    void el.offsetWidth; // reflow: asegura que la animación se reinicie en cualquier responsive
                    el.classList.add(className);
                } else {
                    el.classList.remove(className);
                }
            });
        };
    }

    var geotrends = document.querySelector('.geotrends-section');
    if (geotrends) {
        (new IntersectionObserver(toggleWithReflow(geotrends, 'geotrends-animated'), config)).observe(geotrends);
    }
    var wind = document.querySelector('.wind-section');
    if (wind) {
        (new IntersectionObserver(toggleWithReflow(wind, 'wind-animated'), config)).observe(wind);
    }
    var tech = document.querySelector('.tech-section');
    if (tech) {
        (new IntersectionObserver(toggleWithReflow(tech, 'tech-animated'), config)).observe(tech);
    }
    var process = document.querySelector('.process-section');
    if (process) {
        (new IntersectionObserver(toggleWithReflow(process, 'process-animated'), config)).observe(process);
    }
}
setupScrollAnimations();

// Animaciones infinitas (lluvia de la FAQ, iconos de tecnologías): solo corren con la sección a la vista
(function() {
    var sections = document.querySelectorAll('.faq-section, .tech-section');
    if (!('IntersectionObserver' in window)) {
        sections.forEach(function(s) { s.classList.add('is-visible'); });
        return;
    }
    var io = new IntersectionObserver(function(entries) {
        entries.forEach(function(e) { e.target.classList.toggle('is-visible', e.isIntersecting); });
    });
    sections.forEach(function(s) { io.observe(s); });
})();

// Tarjetas wind (Inicio): al hacer clic, abrir su panel y ocultar las otras; con la X se vuelve a las franjas
(function() {
    function initWindCards() {
        var windSection = document.querySelector('.wind-section');
        var windCards = document.querySelectorAll('.wind-card');
        var windCardsContainer = document.querySelector('.wind-cards');
        
        if (!windCards.length) return;
        
        // El título es botón solo mientras la franja está cerrada; abierta es el encabezado del panel
        function setHeaderButton(card, on) {
            var header = card.querySelector('.wind-card-overlay');
            if (!header || card.hasAttribute('data-idi')) return;
            if (on) {
                header.setAttribute('role', 'button');
                header.tabIndex = 0;
            } else {
                header.removeAttribute('role');
                header.removeAttribute('tabindex');
            }
        }

        function restoreAll() {
            windCards.forEach(function(c) {
                setHeaderButton(c, true);
                c.classList.remove('expanded');
                c.classList.remove('hidden');
            });
            if (windCardsContainer) windCardsContainer.classList.remove('is-expanded');
            if (windSection) windSection.classList.remove('wind-card-expanded');
        }
        
        windCards.forEach(function(card) {
            var closeBtn = card.querySelector('.wind-card-close');
            if (closeBtn) {
                closeBtn.addEventListener('click', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    restoreAll();
                    if (header) header.focus({ preventScroll: true });
                });
            }
            // Con teclado, la franja se abre desde su título
            var header = card.querySelector('.wind-card-overlay');
            if (header) {
                setHeaderButton(card, true);
                header.addEventListener('keydown', function(e) {
                    if (e.target !== header || (e.key !== 'Enter' && e.key !== ' ')) return;
                    e.preventDefault();
                    header.click();
                    if (closeBtn) closeBtn.focus({ preventScroll: true });
                });
            }
            
            card.addEventListener('click', function(e) {
                // No expandir si es la card de ID + I
                if (card.hasAttribute('data-idi') || card.classList.contains('wind-card-idi')) {
                    return;
                }
                
                // Abierta solo se cierra con la X: un clic dentro del panel (texto, espacios) no debe cerrarla
                if (card.classList.contains('expanded')) return;

                // Expandir la actual y ocultar las demás
                restoreAll();
                card.classList.add('expanded');
                setHeaderButton(card, false);
                if (windCardsContainer) windCardsContainer.classList.add('is-expanded');
                if (windSection) windSection.classList.add('wind-card-expanded');
                windCards.forEach(function(other) {
                    if (other !== card) other.classList.add('hidden');
                });

                // El inicio del panel queda visible, debajo del navbar (scroll-margin-top en wind.css)
                card.scrollIntoView({ behavior: (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'auto' : 'smooth', inline: 'nearest', block: 'start' });
            });
        });
    }

    // Ejecutar cuando el DOM esté listo
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initWindCards);
    } else {
        initWindCards();
    }
})();

// Panel de tecnologías: al hacer clic en una card se abre el panel que sube desde abajo (con X para cerrar)
(function() {
    var section = document.querySelector('.tech-section');
    var panel = document.getElementById('tech-panel');
    var backdrop = document.getElementById('tech-panel-backdrop');
    var closeBtn = document.getElementById('tech-panel-close');
    var panelTitle = document.getElementById('tech-panel-title');
    var panelUso = document.getElementById('tech-panel-uso');
    var imgPlaceholder = document.getElementById('tech-panel-img-placeholder');

    function openPanel(card) {
        if (!panel || !section) return;
        var titleEl = card.querySelector('.tech-card-title');
        var uso = card.getAttribute('data-tech-uso') || '';
        if (!titleEl) return;
        panelTitle.textContent = titleEl.textContent.trim();
        panelUso.textContent = uso;
        if (imgPlaceholder) {
            imgPlaceholder.innerHTML = '';
        }
        
        // Calcular la posición vertical del card clickeado para alinear el panel
        var cardRect = card.getBoundingClientRect();
        var sectionRect = section.getBoundingClientRect();
        var cardCenterY = cardRect.top + (cardRect.height / 2) - sectionRect.top;
        
        // Ajustar el top del panel para que esté alineado con el card
        // En pantallas angostas (≤900px) el panel sale desde la derecha
        var isNarrowScreen = window.innerWidth <= 900;
        if (isNarrowScreen) {
            // Convertir la posición del card a porcentaje relativo a la altura de la sección
            var sectionHeight = sectionRect.height;
            var topPercent = (cardCenterY / sectionHeight) * 100;
            
            // Obtener la altura del panel para verificar si se sale de la sección
            var panelHeight = panel.offsetHeight || panel.getBoundingClientRect().height;
            var panelHeightPercent = (panelHeight / sectionHeight) * 100;
            
            // Si el panel se sale de la sección (topPercent + panelHeightPercent > 100)
            // Ajustar el top para que quepa, ocupando un poco del renglón de arriba
            if (topPercent + panelHeightPercent > 100) {
                // Calcular cuánto se sale
                var overflow = (topPercent + panelHeightPercent) - 100;
                // Ajustar el top restando el overflow más un pequeño margen
                topPercent = topPercent - overflow - 2; // 2% de margen extra
            }
            
            // Limitar el porcentaje para que el panel no se salga de la pantalla
            var minTop = 2; // mínimo 2% desde arriba
            var maxTop = 98; // máximo 98% desde arriba
            topPercent = Math.max(minTop, Math.min(maxTop, topPercent));
            panel.style.top = topPercent + '%';
        } else {
            // En pantallas anchas, el panel se mantiene desde abajo
            panel.style.top = 'auto';
        }
        
        section.classList.add('tech-panel-open');
        panel.setAttribute('aria-hidden', 'false');
        backdrop.setAttribute('aria-hidden', 'false');
    }
    function closePanel() {
        if (!section) return;
        section.classList.remove('tech-panel-open');
        if (panel) {
            panel.setAttribute('aria-hidden', 'true');
            // Resetear el top para que la próxima vez use el valor por defecto
            var isNarrowScreen = window.innerWidth <= 900;
            if (isNarrowScreen) {
                panel.style.top = '50%';
            } else {
                panel.style.top = 'auto';
            }
        }
        if (backdrop) backdrop.setAttribute('aria-hidden', 'true');
    }

    document.querySelectorAll('.tech-card').forEach(function(card) {
        card.addEventListener('click', function() {
            openPanel(card);
        });
    });
    if (closeBtn) closeBtn.addEventListener('click', closePanel);
    if (backdrop) backdrop.addEventListener('click', closePanel);
})();
