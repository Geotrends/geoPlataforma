/* Botón flotante de WhatsApp. El enlace sale del pie de página (editable en el CMS: Menú y pie de página),
   así que el botón siempre abre el mismo chat que el ícono del pie. */
(function () {
    'use strict';
    if (document.getElementById('whatsapp-flotante')) return;
    var origen = document.querySelector('footer a[href*="wa.me"], footer a[href*="wa.link"], footer a[href*="whatsapp.com"]');
    if (!origen) return;

    var enlace = document.createElement('a');
    enlace.id = 'whatsapp-flotante';
    enlace.className = 'whatsapp-flotante';
    enlace.href = origen.href;
    enlace.target = '_blank';
    enlace.rel = 'noopener noreferrer';
    enlace.setAttribute('aria-label', window.GEO_TEXTOS.whatsappFlotante);
    enlace.title = window.GEO_TEXTOS.whatsappFlotante;
    enlace.innerHTML = origen.querySelector('svg') ? origen.querySelector('svg').outerHTML : '';
    document.body.appendChild(enlace);

    // El enlace del pie puede cambiarse sin recargar (CMS): se mantiene igual al del pie
    enlace.addEventListener('click', function () {
        enlace.href = origen.href;
    });
})();
