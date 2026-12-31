import type { ContentManagerPlugin } from '@strapi/content-manager/strapi-admin';
import { ChartCircle, Rocket, User } from '@strapi/icons';
import type { StrapiApp } from '@strapi/strapi/admin';
import './marca.css';
import favicon from './marca/favicon-32.png';
import isotipo from './marca/isotipo-verde.webp';
import logo from './marca/logo-positivo.webp';
import { PaginaAnalitica } from './analitica';
import { PanelEnElSitio } from './en-el-sitio';
import { PanelHistorial } from './historial';
import { PaginaPersonas } from './personas';
import { PaginaPublicar } from './publicar';
import { tema } from './tema';
import { traducciones } from './traducciones';

// Strapi arranca en inglés. Cada persona puede cambiarlo en su perfil.
if (!localStorage.getItem('strapi-admin-language')) localStorage.setItem('strapi-admin-language', 'es');

/**
 * Con un solo inicio de sesión (Authelia), la pantalla de contraseña de Strapi no se usa. Cuando el panel quiere
 * mostrarla, se va a la salida, que cierra ambas sesiones; si la sesión ya había vencido, se vuelve a entrar al panel.
 */
const usarUnSoloLogin = () => {
  if (!document.cookie.split('; ').includes('acceso_unico=1')) return;
  localStorage.removeItem('jwtToken');
  let vencida = false;
  const irAlLogin = () => location.replace(vencida ? '/admin' : '/admin/acceso/salir');

  // Cuando vence la sesión, Authelia responde 401 (y no una redirección, que el panel no puede seguir) gracias a la
  // cabecera; su respuesta se pasa al formato de Strapi para que el panel la reconozca y cierre.
  const pedir = window.fetch.bind(window);
  window.fetch = async (recurso, opciones) => {
    const url = new URL(recurso instanceof Request ? recurso.url : recurso, location.href);
    if (url.origin !== location.origin) return pedir(recurso, opciones);
    const peticion = new Request(recurso, opciones);
    peticion.headers.set('X-Requested-With', 'XMLHttpRequest');
    const respuesta = await pedir(peticion);
    const deStrapi = respuesta.headers.get('content-type')?.includes('json');
    if (respuesta.status === 401 && !deStrapi) vencida = true;
    // Strapi cierra solo en sus páginas (avisa si hay cambios sin guardar); en las nuestras hay que hacerlo aquí
    if (
      respuesta.status === 401 &&
      url.pathname === '/admin/access-token' &&
      /^\/admin\/(publicar-sitio|personas|analitica)/.test(location.pathname)
    )
      irAlLogin();
    if (respuesta.status !== 401 || deStrapi) return respuesta;
    const error = { status: 401, name: 'UnauthorizedError', message: 'La sesión venció', details: {} };
    return Response.json({ data: null, error }, { status: 401 });
  };

  // Con la sesión vencida tampoco cargan las partes del panel que se piden sobre la marcha
  window.addEventListener('vite:preloadError', async () => {
    await window.fetch('/admin/init');
    if (vencida) irAlLogin();
  });

  for (const metodo of ['pushState', 'replaceState'] as const) {
    const original = history[metodo].bind(history);
    history[metodo] = (datos, titulo, url) => {
      if (url && new URL(url, location.href).pathname.startsWith('/admin/auth/login')) return irAlLogin();
      return original(datos, titulo, url);
    };
  }
};
usarUnSoloLogin();

/** Pestaña del navegador: el nombre de la marca en vez de «Strapi» y el ícono de Geotrends. */
const marcarPestana = () => {
  const NOMBRE = 'Geotrends CMS';
  let icono = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!icono) {
    icono = document.createElement('link');
    icono.rel = 'icon';
    document.head.appendChild(icono);
  }
  icono.type = 'image/png';
  icono.href = favicon;
  const poner = () => {
    const titulo = document.title.replace(/\bStrapi( Admin| Dashboard)?\s*$/i, NOMBRE);
    if (titulo !== document.title) document.title = titulo;
  };
  poner();
  new MutationObserver(poner).observe(document.head, { childList: true, subtree: true, characterData: true });
};
marcarPestana();

/**
 * La estructura (tipos y campos) se cambia en el código. En producción el constructor de tipos es de solo lectura, así
 * que no se ofrece en el menú (ni el enlace al marketplace). Con `strapi develop` sí aparece, para poder diseñar.
 */
if (process.env.NODE_ENV === 'production') {
  const estilo = document.createElement('style');
  estilo.textContent = `nav a[href='/admin/plugins/content-type-builder'], nav a[href^='https://market.strapi.io'] { display: none !important; }`;
  document.head.appendChild(estilo);
}

/** Con un solo inicio de sesión, las personas se gestionan solo en «Personas»: se quita la otra entrada. */
if (document.cookie.split('; ').includes('acceso_unico=1')) {
  const estilo = document.createElement('style');
  estilo.textContent = `a[href='/admin/settings/users'] { display: none !important; }`;
  document.head.appendChild(estilo);
}

export default {
  config: {
    locales: ['es'],
    translations: { es: traducciones },
    theme: tema,
    auth: { logo },
    menu: { logo: isotipo },
    head: { favicon },
    tutorials: false,
    notifications: { releases: false },
  },
  bootstrap(app: StrapiApp) {
    const { addEditViewSidePanel } = app.getPlugin('content-manager').apis as ContentManagerPlugin['config']['apis'];
    addEditViewSidePanel([PanelEnElSitio, PanelHistorial]);
    app.addMenuLink({
      to: '/publicar-sitio',
      icon: Rocket,
      intlLabel: { id: 'publicar.menu', defaultMessage: 'Publicar sitio' },
      Component: async () => ({ default: PaginaPublicar }),
      permissions: [],
    });
    app.addMenuLink({
      to: '/analitica',
      icon: ChartCircle,
      intlLabel: { id: 'analitica.menu', defaultMessage: 'Analítica' },
      Component: async () => ({ default: PaginaAnalitica }),
      permissions: [],
    });
    app.addMenuLink({
      to: '/personas',
      icon: User,
      intlLabel: { id: 'personas.menu', defaultMessage: 'Personas' },
      Component: async () => ({ default: PaginaPersonas }),
      permissions: [],
    });
  },
};
