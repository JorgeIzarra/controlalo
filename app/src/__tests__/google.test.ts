import { cerrarGoogle, renovarConGoogle } from '../sesion/google';

type Credencial = { credential: string; select_by?: string };

// GIS y DOM simulados: un solo callback global, como el real.
let entregar: (r: Credencial) => void;
const id = {
  initialize: (o: { callback: typeof entregar }) => void (entregar = o.callback),
  prompt: jest.fn(),
  disableAutoSelect: jest.fn(),
  cancel: jest.fn(),
};
Object.assign(globalThis, {
  google: { accounts: { id } },
  document: { createElement: () => ({}), head: { appendChild: (s: { onload: () => void }) => s.onload() } },
});

afterEach(() => jest.useRealTimers());

test('tras cerrar sesión, una renovación en vuelo no entrega su credencial', async () => {
  jest.useFakeTimers();
  const tarde = jest.fn();
  const recibido = jest.fn();
  void renovarConGoogle(tarde).then(recibido);
  await jest.advanceTimersByTimeAsync(0);

  await cerrarGoogle();

  entregar({ credential: 'token-inventado', select_by: 'auto' });
  await jest.advanceTimersByTimeAsync(10_000);
  entregar({ credential: 'token-inventado', select_by: 'fedcm_auto' });
  expect(recibido).toHaveBeenCalledWith(null);
  expect(tarde).not.toHaveBeenCalled();

  // El botón sí vuelve a entrar.
  entregar({ credential: 'token-nuevo', select_by: 'btn' });
  expect(tarde).toHaveBeenCalledWith('token-nuevo');
  expect(id.cancel).toHaveBeenCalled();
});

test('cerrar sesión mientras carga Google no llega a abrir el prompt', async () => {
  id.prompt.mockClear();
  const pendiente = renovarConGoogle(() => {});
  await cerrarGoogle();
  await expect(pendiente).resolves.toBeNull();
  expect(id.prompt).not.toHaveBeenCalled();
});
