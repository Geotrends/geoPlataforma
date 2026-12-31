/* Analítica propia (Umami, en /m/). Solo mide después de que la persona acepta el aviso de cookies y solo en el sitio
   público: la vista previa y el entorno local no cuentan. No registra lo que se escribe en los formularios. */
(function () {
    'use strict';
    const DOMINIO = 'geotrends.co';
    const SITIO_ID = '8f0b6c1e-5d5a-4c2b-9a53-6b1f3d7e2c90';
    const LARGO_NOMBRE = 80;
    const EN_ESPERA_MAXIMO = 20;
    const PULSABLE = 'a, button, summary, [role="button"], [role="tab"]';
    const TARJETA = 'article, [class$="-card"], [class*="-card "]';
    const TITULO = 'h1, h2, h3, h4';

    const enSitioPublico = location.hostname === DOMINIO && !/^\/preview(\/|$)/.test(location.pathname);
    let activa = false;
    let cargado = false;
    let enEspera = []; // lo que pasa mientras carga el script

    /** «/nosotros», «/nosotros.html» y «/nosotros/» son la misma página; «/index.html» es el inicio. */
    const rutaLimpia = () =>
        location.pathname
            .replace(/\.html$/, '')
            .replace(/(^|\/)index$/, '$1')
            .replace(/(.)\/$/, '$1') || '/';

    /** Solo la ruta y las etiquetas de campaña: el resto de la dirección puede llevar datos personales. */
    const direccionLimpia = () => {
        const campana = new URLSearchParams();
        new URLSearchParams(location.search).forEach((valor, clave) => {
            if (/^utm_/.test(clave)) campana.set(clave, valor);
        });
        const consulta = campana.toString();
        return rutaLimpia() + (consulta ? '?' + consulta : '');
    };

    const sinConsulta = (direccion) => direccion.split(/[?#]/)[0];

    const enviar = (evento) => {
        if (!cargado) {
            if (enEspera.length < EN_ESPERA_MAXIMO) enEspera.push(evento);
            return;
        }
        window.umami.track((base) => ({
            ...base,
            url: direccionLimpia(),
            referrer: sinConsulta(base.referrer || ''),
            ...evento,
        }));
    };

    /** Una acción con nombre: registrar('Botón', 'Contactar · Encabezado · /'). */
    const registrar = (nombre, elemento) => {
        if (activa) enviar({ name: nombre, data: { elemento } });
    };

    const cargarScript = () => {
        const script = document.createElement('script');
        script.src = '/m/script.js';
        script.dataset.websiteId = SITIO_ID;
        script.dataset.autoTrack = 'false'; // las visitas y los clics se envían desde aquí
        script.onload = () => {
            cargado = Boolean(window.umami);
            if (activa) enEspera.forEach(enviar);
            enEspera = [];
        };
        document.head.appendChild(script);
    };

    const activar = () => {
        if (activa || !enSitioPublico) return;
        activa = true;
        enviar({}); // la visita a esta página
        if (!cargado) cargarScript();
    };

    const detener = () => {
        activa = false;
        enEspera = [];
    };

    const limpiar = (texto) => (texto || '').replace(/·/g, '-').replace(/\s+/g, ' ').trim().slice(0, LARGO_NOMBRE);

    const nombreDe = (elemento) => {
        const titulo = elemento.querySelector(TITULO);
        const imagen = elemento.matches('img') ? elemento : elemento.querySelector('img[alt]');
        const opciones = [
            elemento.getAttribute('aria-label'),
            titulo && titulo.textContent,
            elemento.textContent,
            imagen && imagen.alt,
            elemento.title,
        ];
        const nombre = opciones.map(limpiar).find(Boolean);
        if (nombre) return nombre;
        // Una imagen sin descripción toma el nombre de su tarjeta
        const tarjeta = elemento.parentElement && elemento.parentElement.closest(TARJETA);
        return tarjeta ? nombreDe(tarjeta) : 'Sin nombre';
    };

    const esDeOtraTarjeta = (titulo, elemento) => {
        const tarjeta = titulo.closest(TARJETA);
        return Boolean(tarjeta) && !tarjeta.contains(elemento);
    };

    /** El título más cercano que acompaña al elemento: el de su tarjeta o el de su sección. */
    const seccionDe = (elemento) => {
        if (elemento.closest('footer')) return 'Pie de página';
        if (elemento.closest('nav, header')) return 'Menú';
        for (let n = elemento.parentElement; n && n.tagName !== 'BODY'; n = n.parentElement) {
            const titulo = Array.from(n.querySelectorAll(TITULO)).find(
                (t) => !elemento.contains(t) && !esDeOtraTarjeta(t, elemento) && limpiar(t.textContent)
            );
            if (titulo) return limpiar(titulo.textContent);
        }
        return 'General';
    };

    const tipoDe = (elemento) => {
        const destino = elemento.getAttribute('href') || '';
        if (/wa\.me|wa\.link|whatsapp\.com/.test(destino)) return 'WhatsApp';
        if (destino.startsWith('tel:')) return 'Llamada';
        if (destino.startsWith('mailto:')) return 'Correo';
        if (/[?&]proyecto=/.test(destino)) return 'Proyecto';
        if (/(^|\/)blog\/[^/]/.test(destino)) return 'Artículo';
        if (elemento.closest('[class*="vacancy"]')) return 'Vacante';
        if (elemento.matches('img')) return 'Imagen';
        if (elemento.matches('a')) return 'Enlace';
        return elemento.matches(PULSABLE) ? 'Botón' : 'Tarjeta';
    };

    /** Lo pulsable gana; si no hay, cuenta la imagen y después la tarjeta. */
    const elementoDelClic = (destino) =>
        destino.closest(PULSABLE) || destino.closest('img') || destino.closest(TARJETA);

    // En la fase de captura: hay componentes del sitio que detienen el clic
    document.addEventListener(
        'click',
        (e) => {
            if (!activa || !(e.target instanceof Element) || e.target.closest('#cookie-banner')) return;
            const elemento = elementoDelClic(e.target);
            if (!elemento) return;
            registrar(tipoDe(elemento), [nombreDe(elemento), seccionDe(elemento), rutaLimpia()].join(' · '));
        },
        true
    );

    window.GeoAnalitica = { activar, detener, registrar };
})();
