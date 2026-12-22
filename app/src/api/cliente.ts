import type * as T from './tipos';

export class ErrorApi extends Error {
  constructor(
    /** 0 = sin respuesta (red o tiempo agotado) */
    public estado: number,
    mensaje: string,
    public detalle?: string,
    /** Solo en el 403 de /me (PRD 9.4) */
    public sub?: string,
    /** Ya se esperó el máximo: no se reintenta. */
    public agotado = false,
  ) {
    super(mensaje);
    this.name = 'ErrorApi';
  }
}

export interface OpcionesApi {
  baseUrl: string;
  obtenerToken: (rechazado?: string) => Promise<string | null>;
  sesionVencida: () => void;
  fetch?: typeof fetch;
  /** La base en pausa tarda alrededor de un minuto (PRD 7). */
  esperaMaximaMs?: number;
}

type Consulta = Record<string, string | number | boolean | undefined>;

export function crearApi({ baseUrl, obtenerToken, sesionVencida, fetch: pedir, esperaMaximaMs = 70_000 }: OpcionesApi) {
  async function enviar(metodo: string, ruta: string, token: string | null, cuerpo?: unknown) {
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), esperaMaximaMs);
    const headers: Record<string, string> = { Accept: 'application/json, application/problem+json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
    try {
      const r = await (pedir ?? fetch)(`${baseUrl}/api${ruta}`, {
        method: metodo,
        headers,
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
        signal: control.signal,
      });
      return { ok: r.ok, estado: r.status, texto: await r.text() };
    } catch {
      throw new ErrorApi(0, 'No se pudo conectar con el servidor.', undefined, undefined, control.signal.aborted);
    } finally {
      clearTimeout(reloj);
    }
  }

  async function llamar(metodo: string, ruta: string, cuerpo?: unknown, publica = false): Promise<string> {
    const token = publica ? null : await obtenerToken();
    // Sin sesión no se sale a la red: un 401 tardío forzaría una renovación justo después de entrar.
    if (!publica && !token) throw new ErrorApi(401, 'Inicia sesión para continuar.');
    let r = await enviar(metodo, ruta, token, cuerpo);
    if (r.estado === 401 && token) {
      // Un 401 no llegó a ejecutar nada: se puede repetir una vez, también si es un POST.
      const nuevo = await obtenerToken(token);
      if (nuevo && nuevo !== token) r = await enviar(metodo, ruta, nuevo, cuerpo);
      if (r.estado === 401) sesionVencida();
    }
    if (!r.ok) throw errorDe(r.estado, r.texto);
    return r.texto;
  }

  async function json<R>(metodo: string, ruta: string, cuerpo?: unknown, publica?: boolean): Promise<R> {
    const texto = await llamar(metodo, ruta, cuerpo, publica);
    if (!texto) return undefined as R;
    try {
      return JSON.parse(texto) as R;
    } catch {
      throw new ErrorApi(200, 'El servidor respondió algo que no se pudo leer.');
    }
  }

  const q = (params: Consulta) => {
    const pares = Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`);
    return pares.length ? `?${pares.join('&')}` : '';
  };

  return {
    salud: () => json<void>('GET', '/health', undefined, true),
    yo: () => json<T.Cuenta>('GET', '/me'),
    resumen: (mes: string) => json<T.Resumen>('GET', `/resumen${q({ mes })}`),

    movimientos: (filtro: T.FiltroMovimientos = {}) =>
      json<T.Pagina<T.Movimiento>>('GET', `/movimientos${q({ ...filtro })}`),
    crearMovimiento: (m: T.MovimientoNuevo) => json<T.Movimiento>('POST', '/movimientos', m),
    editarMovimiento: (id: number, c: T.CambioMovimiento) => json<T.Movimiento>('PATCH', `/movimientos/${id}`, c),
    editarMovimientos: (c: T.CambioLote) => json<void>('PATCH', '/movimientos', c),
    borrarMovimiento: (id: number) => json<void>('DELETE', `/movimientos/${id}`),

    categorias: () => json<T.Categoria[]>('GET', '/categorias'),
    crearCategoria: (c: T.CategoriaNueva) => json<T.Categoria>('POST', '/categorias', c),
    editarCategoria: (c: T.Categoria) => json<T.Categoria>('PUT', '/categorias', c),
    borrarCategoria: (id: number) => json<void>('DELETE', `/categorias/${id}`),

    presupuestos: (mes: string) => json<T.Presupuesto[]>('GET', `/presupuestos${q({ mes })}`),
    guardarPresupuesto: (p: T.Presupuesto) => json<void>('PUT', '/presupuestos', p),

    reglas: () => json<T.Regla[]>('GET', '/reglas'),
    crearRegla: (r: T.ReglaNueva) => json<T.Regla>('POST', '/reglas', r),
    vistaPreviaRegla: (r: T.ReglaNueva) => json<T.VistaPreviaRegla>('POST', '/reglas/vista-previa', r),
    borrarRegla: (id: number) => json<void>('DELETE', `/reglas/${id}`),

    avisos: () => json<T.Aviso[]>('GET', '/avisos'),
    resolverAviso: (id: number) => json<void>('POST', `/avisos/${id}/resolver`),

    /** Devuelve el archivo tal cual (CSV o JSON). */
    exportar: (formato: 'csv' | 'json') => llamar('GET', `/exportar${q({ formato })}`),
  };
}

export type Api = ReturnType<typeof crearApi>;

// Errores en application/problem+json; si no lo son (HTML de un 503), queda el código.
function errorDe(estado: number, texto: string) {
  let p: { title?: string; detail?: string; sub?: string } = {};
  try {
    p = JSON.parse(texto) ?? {};
  } catch {}
  return new ErrorApi(estado, p.title ?? `Error del servidor (${estado}).`, p.detail, p.sub);
}
