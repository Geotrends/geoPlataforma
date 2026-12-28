// Páginas de servicios (Ciudades e Industria): los accesos a cada ficha salen de las propias fichas
(function() {
    var cards = document.querySelectorAll('.section-card[data-etiqueta]');
    var bars = document.querySelectorAll('#section-services-bar, #section-services-bar-mobile');
    var toggle = document.getElementById('section-label-toggle');
    var dropdown = document.getElementById('section-label-dropdown');

    bars.forEach(function(bar) {
        cards.forEach(function(card) {
            var a = document.createElement('a');
            a.href = '#' + card.id;
            a.className = 'section-service-pill';
            a.textContent = card.getAttribute('data-etiqueta');
            bar.appendChild(a);
        });
    });

    function markActive() {
        document.querySelectorAll('.section-service-pill').forEach(function(pill) {
            var on = pill.getAttribute('href') === window.location.hash;
            pill.classList.toggle('active', on);
            if (on) pill.setAttribute('aria-current', 'location'); else pill.removeAttribute('aria-current');
        });
    }
    markActive();
    window.addEventListener('hashchange', markActive);

    if (!toggle || !dropdown) return;
    function setOpen(open) {
        toggle.setAttribute('aria-expanded', String(open));
        dropdown.setAttribute('aria-hidden', String(!open));
    }
    toggle.addEventListener('click', function() {
        setOpen(toggle.getAttribute('aria-expanded') !== 'true');
    });
    dropdown.addEventListener('click', function(e) {
        if (e.target.closest('.section-service-pill')) setOpen(false);
    });
})();
