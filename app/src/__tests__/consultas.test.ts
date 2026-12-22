import { focusManager, onlineManager, QueryObserver } from '@tanstack/react-query';

import { ErrorApi } from '../api/cliente';
import { crearQueryClient, espera, reintentar } from '../consultas';

test('no hay recargas automáticas', () => {
  expect(crearQueryClient().getDefaultOptions().queries).toMatchObject({
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: false,
  });
});

test('perder y recuperar foco o red no vuelve a pedir nada', async () => {
  jest.useFakeTimers();
  const cliente = crearQueryClient();
  cliente.mount();
  const pedir = jest.fn(async () => 1);
  const soltar = new QueryObserver(cliente, { queryKey: ['x'], queryFn: pedir }).subscribe(() => {});
  await jest.advanceTimersByTimeAsync(10);

  focusManager.setFocused(false);
  focusManager.setFocused(true);
  onlineManager.setOnline(false);
  onlineManager.setOnline(true);
  await jest.advanceTimersByTimeAsync(60 * 60_000);

  expect(pedir).toHaveBeenCalledTimes(1);
  soltar();
  cliente.unmount();
  cliente.clear();
  jest.useRealTimers();
});

test('reintenta alrededor de un minuto mientras la base despierta, y luego para', async () => {
  jest.useFakeTimers();
  const cliente = crearQueryClient();
  const pedir = jest.fn(async () => {
    throw new ErrorApi(503, 'pausa');
  });
  const resultado = cliente.fetchQuery({ queryKey: ['y'], queryFn: pedir }).catch((e) => e);
  await jest.advanceTimersByTimeAsync(59_000);
  expect(pedir).toHaveBeenCalledTimes(5);
  await jest.advanceTimersByTimeAsync(1_000);
  expect(pedir).toHaveBeenCalledTimes(6);
  await expect(resultado).resolves.toBeInstanceOf(ErrorApi);
  cliente.clear();
  jest.useRealTimers();
});

test('solo reintenta red y servidor', () => {
  expect([0, 408, 429, 500, 503].every((e) => reintentar(0, new ErrorApi(e, '')))).toBe(true);
  expect([400, 401, 403, 404].some((e) => reintentar(0, new ErrorApi(e, '')))).toBe(false);
  expect(reintentar(0, new Error('otro'))).toBe(false);
  expect(reintentar(0, new ErrorApi(0, '', undefined, undefined, true))).toBe(false);
  expect([0, 1, 2, 3, 4].map(espera)).toEqual([2000, 4000, 8000, 16000, 30000]);
});
