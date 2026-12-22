import { crearApi, ErrorApi, type OpcionesApi } from '../api/cliente';

const respuesta = (status: number, cuerpo: string) =>
  ({ ok: status < 300, status, text: async () => cuerpo }) as Response;

function preparar(...respuestas: Response[]) {
  const pedir = jest.fn(async (_url: string, _init: RequestInit) => respuestas.shift()!);
  const obtenerToken = jest.fn(async (rechazado?: string) => (rechazado ? 'nuevo' : 'viejo'));
  const sesionVencida = jest.fn();
  const api = crearApi({
    baseUrl: 'https://api.ejemplo.test',
    obtenerToken,
    sesionVencida,
    fetch: pedir as unknown as OpcionesApi['fetch'],
  });
  return { api, pedir, obtenerToken, sesionVencida };
}

const cabeceras = (init: RequestInit) => init.headers as Record<string, string>;

test('arma la ruta, la consulta y el token', async () => {
  const { api, pedir } = preparar(respuesta(200, '{"elementos":[]}'));
  await api.movimientos({ mes: '2026-03', q: 'a & b', categoriaId: undefined });
  const [url, init] = pedir.mock.calls[0];
  expect(url).toBe('https://api.ejemplo.test/api/movimientos?mes=2026-03&q=a%20%26%20b');
  expect(cabeceras(init).Authorization).toBe('Bearer viejo');
});

test('/health no manda token y un DELETE sin cuerpo no falla', async () => {
  const { api, pedir, obtenerToken } = preparar(respuesta(200, ''), respuesta(204, ''));
  await api.salud();
  expect(obtenerToken).not.toHaveBeenCalled();
  await expect(api.borrarMovimiento(3)).resolves.toBeUndefined();
  expect(pedir.mock.calls[1][1].body).toBeUndefined();
});

test('convierte problem+json en ErrorApi, con el sub del 403', async () => {
  const problema = JSON.stringify({ title: 'Cuenta no permitida', detail: 'x', sub: '123' });
  const { api, sesionVencida } = preparar(respuesta(403, problema));
  await expect(api.yo()).rejects.toMatchObject({ estado: 403, message: 'Cuenta no permitida', detalle: 'x', sub: '123' });
  expect(sesionVencida).not.toHaveBeenCalled();
});

test('un error que no es problem+json conserva el código', async () => {
  const { api } = preparar(respuesta(503, '<html>caído</html>'));
  await expect(api.categorias()).rejects.toMatchObject({ estado: 503 });
});

test('ante un 401 renueva y repite una sola vez', async () => {
  const { api, pedir, obtenerToken, sesionVencida } = preparar(respuesta(401, ''), respuesta(200, '[]'));
  await expect(api.categorias()).resolves.toEqual([]);
  expect(cabeceras(pedir.mock.calls[1][1]).Authorization).toBe('Bearer nuevo');
  expect(obtenerToken).toHaveBeenLastCalledWith('viejo');
  expect(sesionVencida).not.toHaveBeenCalled();
});

test('si sigue el 401, marca la sesión como vencida', async () => {
  const { api, pedir, sesionVencida } = preparar(respuesta(401, ''), respuesta(401, ''));
  await expect(api.categorias()).rejects.toBeInstanceOf(ErrorApi);
  expect(pedir).toHaveBeenCalledTimes(2);
  expect(sesionVencida).toHaveBeenCalled();
});

test('un fallo de red es estado 0', async () => {
  const api = crearApi({
    baseUrl: '',
    obtenerToken: async () => null,
    sesionVencida: () => {},
    fetch: async () => {
      throw new TypeError('red');
    },
  });
  await expect(api.salud()).rejects.toMatchObject({ estado: 0, agotado: false });
});

test('corta una petición que no responde', async () => {
  const api = crearApi({
    baseUrl: '',
    obtenerToken: async () => null,
    sesionVencida: () => {},
    esperaMaximaMs: 5,
    fetch: ((_u: string, init: RequestInit) =>
      new Promise((_r, rechazar) => init.signal!.addEventListener('abort', () => rechazar(new Error('abort'))))) as unknown as typeof fetch,
  });
  await expect(api.salud()).rejects.toMatchObject({ estado: 0, agotado: true });
});

test('sin sesión no sale a la red', async () => {
  const pedir = jest.fn();
  const api = crearApi({ baseUrl: '', obtenerToken: async () => null, sesionVencida: () => {}, fetch: pedir });
  await expect(api.categorias()).rejects.toMatchObject({ estado: 401 });
  expect(pedir).not.toHaveBeenCalled();
});

test('un 200 que no es JSON es un ErrorApi en español', async () => {
  const { api } = preparar(respuesta(200, '<html>portal</html>'));
  await expect(api.categorias()).rejects.toMatchObject({ name: 'ErrorApi', estado: 200 });
});
