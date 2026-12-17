/* Dirección antigua: /blog-detalle?articulo=x ahora es /blog/x */
(function () {
    var base = document.documentElement.lang === 'en' ? '/en/blog' : '/blog';
    var articulo = new URLSearchParams(location.search).get('articulo') || '';
    location.replace(/^[a-z0-9-]+$/.test(articulo) ? base + '/' + articulo : base);
})();
