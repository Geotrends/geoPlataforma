/**
 * Banner de cookies: carga el HTML, lo muestra y guarda la elección en una cookie.
 * Incluir este script en las páginas donde quieras el aviso (junto con cookie-banner.css).
 */

(function () {
  'use strict';

  var COOKIE_NAME = 'geo_cookie_consent';
  var COOKIE_MAX_AGE_DAYS = 365;
  var BANNER_ID = 'cookie-banner';
  var GA4_MEASUREMENT_ID = 'G-2N3W909JPC';
  var GA4_LOADED_FLAG = '__geo_ga4_loaded__';
  var volverA = null; // a dónde regresa el foco cuando el aviso se abre desde el pie

  /** Páginas EN: <html lang="en">, ruta /en/... en el servidor, o carpeta html/en en local */
  function isEnglishPage() {
    var lang = (document.documentElement.lang || '').toLowerCase();
    if (lang.indexOf('en') === 0) return true;
    var path = window.location.pathname || '';
    if (path === '/en' || path.indexOf('/en/') === 0 || path.indexOf('/preview/en/') === 0) return true;
    if (path.indexOf('/html/en/') !== -1) return true;
    return false;
  }

  function esc(texto) {
    return String(texto).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function getBannerMarkup() {
    var en = isEnglishPage();
    // En la vista previa del CMS el sitio cuelga de /preview
    var prefijo = /^\/preview(\/|$)/.test(window.location.pathname || '') ? '/preview' : '';
    var policyHref = prefijo + (en ? '/en/politicas-privacidad' : '/politicas-privacidad');
    var t = window.GEO_TEXTOS;
    return (
      '<div id="cookie-banner" class="cookie-banner" role="dialog" aria-label="' + esc(t.cookiesEtiqueta) + '" aria-modal="true" hidden>' +
      '  <div class="cookie-banner-backdrop" aria-hidden="true"></div>' +
      '  <div class="cookie-banner-dialog">' +
      '    <div class="cookie-banner-header">' +
      '      <span class="cookie-banner-icon" aria-hidden="true">' +
      '        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" width="28" height="28">' +
      '          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1.5 6c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5-1.5-.67-1.5-1.5.67-1.5 1.5-1.5zm4.5 4c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5-1.5-.67-1.5-1.5.67-1.5 1.5-1.5zm-6 2c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5S6.5 16.33 6.5 15.5 7.17 14 8 14zm3 4c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5-1.5-.67-1.5-1.5.67-1.5 1.5-1.5zm.5-14c-.28 0-.5.22-.5.5V5h-.5c-.28 0-.5.22-.5.5s.22.5.5.5h.5v.5c0 .28.22.5.5.5s.5-.22.5-.5V6h.5c.28 0 .5-.22.5-.5s-.22-.5-.5-.5H12V4.5c0-.28-.22-.5-.5-.5z"/>' +
      '        </svg>' +
      '      </span>' +
      '      <h2 class="cookie-banner-title">' + esc(t.cookiesTitulo) + '</h2>' +
      '    </div>' +
      '    <p class="cookie-banner-text">' +
      '      ' + esc(t.cookiesTexto) + ' ' +
      '      <a href="' + policyHref + '" class="cookie-banner-link">' + esc(t.cookiesEnlace) + '</a>.' +
      '    </p>' +
      '    <div class="cookie-banner-actions">' +
      '      <button type="button" class="cookie-banner-btn cookie-banner-btn-accept" id="cookie-banner-accept">' + esc(t.cookiesAceptar) + '</button>' +
      '      <button type="button" class="cookie-banner-btn cookie-banner-btn-reject" id="cookie-banner-reject">' + esc(t.cookiesRechazar) + '</button>' +
      '    </div>' +
      '  </div>' +
      '</div>'
    );
  }

  /** Mide solo quien aceptó: Google Analytics y la analítica propia (js/analitica.js). */
  function activarMedicion() {
    loadGa4IfNeeded();
    if (window.GeoAnalitica) window.GeoAnalitica.activar();
  }

  function detenerMedicion() {
    window['ga-disable-' + GA4_MEASUREMENT_ID] = true; // si ya había cargado, deja de enviar
    clearGaCookies();
    if (window.GeoAnalitica) window.GeoAnalitica.detener();
  }

  function loadGa4IfNeeded() {
    try {
      if (!GA4_MEASUREMENT_ID) return;
      window['ga-disable-' + GA4_MEASUREMENT_ID] = false;
      if (window[GA4_LOADED_FLAG]) return;
      window[GA4_LOADED_FLAG] = true;

      window.dataLayer = window.dataLayer || [];
      function gtag() {
         
        window.dataLayer.push(arguments);
      }
      window.gtag = window.gtag || gtag;

      // Cargar gtag.js (GA4) dinámicamente
      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA4_MEASUREMENT_ID);
      document.head.appendChild(s);

      // Inicializar configuración (se cola en dataLayer incluso si el script aún no cargó)
      window.gtag('js', new Date());
      window.gtag('config', GA4_MEASUREMENT_ID);
    } catch (e) {
      // Si falla, no rompemos el sitio ni el banner
    }
  }

  function getConsent() {
    var match = document.cookie.match(new RegExp('(?:^|; )' + COOKIE_NAME + '=([^;]*)'));
    return match ? match[1] : null;
  }

  function setConsent(value) {
    var maxAge = COOKIE_MAX_AGE_DAYS * 24 * 60 * 60;
    document.cookie = COOKIE_NAME + '=' + encodeURIComponent(value) + '; path=/; max-age=' + maxAge + '; SameSite=Lax';
  }

  /** Borra cookies de GA4 cuando el usuario rechaza */
  function clearGaCookies() {
    var host = window.location.hostname || '';
    var domain = host === 'localhost' ? '' : '; domain=.' + host.split('.').slice(-2).join('.');
    var expire = '; path=/; max-age=0';
    var names = ['_ga', '_gid', '_ga_' + GA4_MEASUREMENT_ID.replace('G-', '')];
    for (var i = 0; i < names.length; i++) {
      document.cookie = names[i] + '=x' + expire;
      if (domain) document.cookie = names[i] + '=x' + expire + domain;
    }
  }

  function hideBanner() {
    var banner = document.getElementById(BANNER_ID);
    if (banner) {
      banner.setAttribute('aria-hidden', 'true');
      banner.hidden = true;
      document.removeEventListener('keydown', trapFocus, true);
      if (volverA) volverA.focus();
      volverA = null;
    }
  }

  /** El aviso cubre toda la pantalla (aria-modal): el foco se queda dentro hasta decidir. */
  function trapFocus(e) {
    if (e.key !== 'Tab') return;
    var banner = document.getElementById(BANNER_ID);
    if (!banner || banner.hidden) return;
    var list = banner.querySelectorAll('a[href], button:not([disabled])');
    if (!list.length) return;
    var first = list[0];
    var last = list[list.length - 1];
    if (!banner.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    } else if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function showBanner() {
    var banner = document.getElementById(BANNER_ID);
    if (banner) {
      banner.removeAttribute('aria-hidden');
      banner.hidden = false;
      document.addEventListener('keydown', trapFocus, true);
      var accept = banner.querySelector('#cookie-banner-accept');
      if (accept) setTimeout(function () { accept.focus(); }, 50);
    }
  }

  function bindButtons() {
    var banner = document.getElementById(BANNER_ID);
    if (!banner) return;

    var acceptBtn = banner.querySelector('#cookie-banner-accept');
    var rejectBtn = banner.querySelector('#cookie-banner-reject');
    var policyLink = banner.querySelector('.cookie-banner-link');

    if (acceptBtn) {
      acceptBtn.addEventListener('click', function () {
        setConsent('accepted');
        activarMedicion();
        hideBanner();
      });
    }
    if (rejectBtn) {
      rejectBtn.addEventListener('click', function () {
        setConsent('rejected');
        detenerMedicion();
        hideBanner();
      });
    }
    if (policyLink) {
      policyLink.addEventListener('click', function (e) {
        var path = window.location.pathname || '';
        var isPolicyPage = path.indexOf('politicas-privacidad') !== -1;
        if (isPolicyPage) {
          e.preventDefault();
          hideBanner();
        }
      });
    }
  }

  /** Enlace en el pie, junto a la política, para cambiar la decisión cuando se quiera. */
  function agregarPreferencias() {
    var politica = document.querySelector('footer a[href*="politicas-privacidad"]');
    if (!politica) return;
    var boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'cookie-preferencias';
    boton.textContent = window.GEO_TEXTOS.cookiesPreferencias;
    boton.addEventListener('click', function () {
      volverA = boton;
      showBanner();
    });
    var fila = document.createElement('li');
    fila.appendChild(boton);
    politica.closest('li').after(fila);
  }

  function injectBanner() {
    if (document.getElementById(BANNER_ID)) return;

    var wrap = document.createElement('div');
    wrap.innerHTML = getBannerMarkup();
    var banner = wrap.firstElementChild;
    if (!banner) return;

    document.body.appendChild(banner);
    bindButtons();
    if (getConsent() !== null) {
      hideBanner();
    } else {
      showBanner();
    }
  }

  function init() {
    var consent = getConsent();
    agregarPreferencias();
    if (consent === 'accepted') activarMedicion();

    if (consent !== null) {
      injectBanner();
      hideBanner();
      return;
    }

    injectBanner();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
