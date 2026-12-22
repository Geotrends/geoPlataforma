type Dato = any;

const ESPERA = 10000;

/** Cliente de Umami por la red interna. La clave y la sesión se quedan en el servidor: nunca llegan al navegador. */
export const crearUmami = ({ url, clave, sitio }: { url: string; clave: string; sitio: string }) => {
  let token: string | null = null;

  const entrar = async () => {
    const r = await fetch(`${url}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: clave }),
      signal: AbortSignal.timeout(ESPERA),
    });
    if (!r.ok) throw new Error(`Umami no aceptó la clave (${r.status})`);
    return ((await r.json()) as Dato).token as string;
  };

  const pedir = (ruta: string, parametros: Record<string, string | number>) => {
    const consulta = new URLSearchParams(parametros as Record<string, string>);
    return fetch(`${url}/api/websites/${sitio}/${ruta}?${consulta}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(ESPERA),
    });
  };

  return {
    entrar: async () => {
      token ??= await entrar();
    },
    /** Consulta del sitio. Si la sesión venció, entra de nuevo una vez. */
    consultar: async (ruta: string, parametros: Record<string, string | number>): Promise<Dato> => {
      let r = await pedir(ruta, parametros);
      if (r.status === 401) {
        token = await entrar();
        r = await pedir(ruta, parametros);
      }
      if (!r.ok) throw new Error(`Umami respondió ${r.status} en ${ruta}`);
      return r.json();
    },
  };
};

export type Umami = ReturnType<typeof crearUmami>;
