/**
 * Formulario de contacto — Envío vía Web3Forms (https://web3forms.com)
 *
 * Web3Forms recibe el POST, valida con la access_key y reenvía el mensaje
 * al correo configurado al crear esa key (info@geotrends.co).
 *
 * Importante para producción:
 * - La access_key se pega abajo en WEB3FORMS_ACCESS_KEY.
 * - Es seguro exponerla en frontend: Web3Forms solo entrega correos al destino
 *   asociado a la key, no a destinos arbitrarios.
 * - Cómo obtenerla: https://web3forms.com → "Create your Access Key" → usar
 *   info@geotrends.co → copiar la key y reemplazar el placeholder de abajo.
 */

(function () {
    'use strict';

    // Access key de Web3Forms asociada a info@geotrends.co.
    // Para rotarla: https://web3forms.com → genera una nueva y reemplaza aquí.
    const WEB3FORMS_ACCESS_KEY = '50a593c2-5c32-4aa0-aa9f-6a0a7a8ad126';

    const WEB3FORMS_ENDPOINT = 'https://api.web3forms.com/submit';

    const form = document.querySelector('.contacto-form');
    if (!form) return;

    const submitBtn = form.querySelector('.contacto-submit');
    const mensajeBox = form.querySelector('.contacto-form-mensaje');

    const t = window.GEO_TEXTOS;

    const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function showMessage(type, text) {
        if (!mensajeBox) {
            alert(text);
            return;
        }
        // La región aria-live ya está en el DOM (no usa hidden): al cambiar el texto se anuncia
        mensajeBox.classList.remove('contacto-form-mensaje-success', 'contacto-form-mensaje-error');
        mensajeBox.classList.add(type === 'success' ? 'contacto-form-mensaje-success' : 'contacto-form-mensaje-error');
        mensajeBox.textContent = text;
        mensajeBox.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center' });
    }

    function hideMessage() {
        if (!mensajeBox) return;
        mensajeBox.textContent = '';
        mensajeBox.classList.remove('contacto-form-mensaje-success', 'contacto-form-mensaje-error');
    }

    /** Muestra el error junto al campo y lo enlaza con aria-describedby / aria-invalid. */
    function setFieldError(name, text) {
        const input = form.elements[name];
        const err = document.getElementById('contacto-' + name + '-error');
        if (!input || !err) return;
        err.textContent = text;
        err.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', err.id);
    }

    function clearFieldErrors() {
        ['nombre', 'email', 'autorizacion'].forEach(function (name) {
            const input = form.elements[name];
            const err = document.getElementById('contacto-' + name + '-error');
            if (input) {
                input.removeAttribute('aria-invalid');
                input.removeAttribute('aria-describedby');
            }
            if (err) {
                err.textContent = '';
                err.hidden = true;
            }
        });
    }

    function setLoading(isLoading) {
        if (!submitBtn) return;
        submitBtn.disabled = isLoading;
        submitBtn.textContent = isLoading ? t.contactoEnviando : t.contactoEnviar;
        submitBtn.setAttribute('aria-busy', isLoading ? 'true' : 'false');
    }

    /** RFC 5322 simplificado: suficiente para evitar typos comunes sin falsos negativos. */
    function isValidEmail(value) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    }

    form.addEventListener('submit', async function (e) {
        e.preventDefault();
        hideMessage();

        if (!WEB3FORMS_ACCESS_KEY || WEB3FORMS_ACCESS_KEY === 'TU_ACCESS_KEY_DE_WEB3FORMS') {
            console.error('[contacto] Falta configurar WEB3FORMS_ACCESS_KEY en contacto.js');
            showMessage('error', t.contactoSinConfigurar);
            return;
        }

        const nombre = (form.elements['nombre']?.value || '').trim();
        const email = (form.elements['email']?.value || '').trim();
        const mensaje = (form.elements['mensaje']?.value || '').trim();

        clearFieldErrors();
        let firstInvalid = null;
        if (!nombre) {
            setFieldError('nombre', t.contactoFaltaNombre);
            firstInvalid = firstInvalid || form.elements['nombre'];
        }
        if (!email) {
            setFieldError('email', t.contactoFaltaCorreo);
            firstInvalid = firstInvalid || form.elements['email'];
        } else if (!isValidEmail(email)) {
            setFieldError('email', t.contactoCorreoInvalido);
            firstInvalid = firstInvalid || form.elements['email'];
        }
        const autorizacion = form.elements['autorizacion'];
        if (!autorizacion.checked) {
            setFieldError('autorizacion', t.contactoFaltaAutorizacion);
            firstInvalid = firstInvalid || autorizacion;
        }
        if (firstInvalid) {
            // Resumen en la región aria-live y foco al primer campo con error
            showMessage('error', t.contactoRevisa);
            firstInvalid.focus({ preventScroll: false });
            return;
        }

        // Honeypot (botcheck): si trae valor → es un bot, abortamos sin avisar.
        if ((form.elements['botcheck']?.value || '').trim() !== '') {
            return;
        }

        const formData = new FormData(form);
        formData.set('access_key', WEB3FORMS_ACCESS_KEY);
        formData.set('subject', `${t.contactoAsunto} — ${nombre}`);
        formData.set('from_name', 'Geotrends · Web');
        formData.set('replyto', email);
        // Constancia de la autorización: el texto que la persona aceptó, tal como lo vio
        formData.set('autorizacion', autorizacion.labels[0].textContent.replace(/\s+/g, ' ').trim());
        // Mensaje vacío opcional → ponemos placeholder para que no quede en blanco
        if (!mensaje) {
            formData.set('mensaje', t.contactoSinMensaje);
        }

        setLoading(true);
        try {
            const response = await fetch(WEB3FORMS_ENDPOINT, {
                method: 'POST',
                body: formData,
            });
            const data = await response.json().catch(() => ({}));

            if (response.ok && data && data.success) {
                showMessage('success', t.contactoExito);
                // Solo el hecho de enviarlo: nunca lo que se escribió
                if (window.GeoAnalitica) window.GeoAnalitica.registrar('Formulario enviado', 'Formulario de contacto');
                form.reset();
            } else {
                console.error('[contacto] Web3Forms error:', data);
                showMessage('error', t.contactoError);
            }
        } catch (err) {
            console.error('[contacto] Network error:', err);
            showMessage('error', t.contactoSinConexion);
        } finally {
            setLoading(false);
        }
    });
})();
