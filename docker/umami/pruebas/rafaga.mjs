// 600 visitas, 30 a la vez, directo a Umami (sin el límite por visitante de Traefik). Falla si alguna se pierde.
const cuerpo = JSON.stringify({
    type: 'event',
    payload: { website: process.env.UMAMI_SITIO_ID, hostname: 'geotrends.co', url: '/', language: 'es', screen: '1x1' },
});
const NAVEGADOR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0';
let faltan = 600;

const visitar = async () => {
    while (faltan-- > 0) {
        const ip = `181.49.176.${faltan % 250}`;
        const headers = { 'content-type': 'application/json', 'user-agent': NAVEGADOR, 'x-real-ip': ip };
        const opciones = { method: 'POST', headers, body: cuerpo, signal: AbortSignal.timeout(10000) };
        const r = await fetch('http://127.0.0.1:3000/api/send', opciones);
        if (!r.ok) throw new Error(`Umami respondió ${r.status}`);
    }
};
await Promise.all(Array.from({ length: 30 }, visitar));
