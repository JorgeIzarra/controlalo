import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { almacen } from '../sesion/almacen';
import { crearGestor, leerToken } from '../sesion/gestor';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => 'seguro'),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));

const falso = () => {
  const datos = new Map<string, string>();
  return {
    getItem: jest.fn((k: string) => datos.get(k) ?? null),
    setItem: jest.fn((k: string, v: string) => void datos.set(k, v)),
    removeItem: jest.fn((k: string) => void datos.delete(k)),
  };
};

const usar = (os: 'web' | 'android') => jest.replaceProperty(Platform, 'OS', os);
afterEach(() => jest.restoreAllMocks());

test('en la web usa sessionStorage y nunca localStorage', async () => {
  usar('web');
  const sessionStorage = falso();
  const localStorage = falso();
  Object.assign(globalThis, { sessionStorage, localStorage });
  await almacen.guardar('abc');
  await expect(almacen.leer()).resolves.toBe('abc');
  await almacen.borrar();
  await expect(almacen.leer()).resolves.toBeNull();
  for (const f of Object.values(localStorage)) expect(f).not.toHaveBeenCalled();
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
});

test('en Android usa expo-secure-store', async () => {
  usar('android');
  await almacen.guardar('abc');
  await expect(almacen.leer()).resolves.toBe('seguro');
  await almacen.borrar();
  expect(SecureStore.setItemAsync).toHaveBeenCalledWith('controlalo.idToken', 'abc');
  expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('controlalo.idToken');
});

// Token inventado y sin firma.
const token = (segundos: number, marca = '') =>
  `x.${btoa(JSON.stringify({ email: 'persona@ejemplo.test', exp: Math.floor(Date.now() / 1000) + segundos, marca }))}.y`;

function preparar(guardado: string | null, renovar: () => Promise<string | null>) {
  let valor = guardado;
  const memoria = {
    leer: async () => valor,
    guardar: async (t: string) => void (valor = t),
    borrar: async () => void (valor = null),
  };
  const google = jest.fn(renovar);
  return { gestor: crearGestor(memoria, google), google, guardado: () => valor };
}

test('usa el token vigente sin renovar', async () => {
  const t = token(3600);
  const { gestor, google } = preparar(t, async () => null);
  await expect(gestor.obtenerToken()).resolves.toBe(t);
  expect(google).not.toHaveBeenCalled();
  expect(leerToken(t).correo).toBe('persona@ejemplo.test');
});

test('renueva antes de que venza, una sola vez para peticiones simultáneas', async () => {
  const nuevo = token(3600, 'nuevo');
  const { gestor, google, guardado } = preparar(token(60), async () => nuevo);
  await expect(Promise.all([gestor.obtenerToken(), gestor.obtenerToken()])).resolves.toEqual([nuevo, nuevo]);
  expect(google).toHaveBeenCalledTimes(1);
  expect(guardado()).toBe(nuevo);
});

test('si la renovación falla pero el token aún sirve, lo conserva', async () => {
  const t = token(60);
  const { gestor } = preparar(t, async () => {
    throw new Error('sin red');
  });
  await expect(gestor.obtenerToken()).resolves.toBe(t);
});

test('vencido y sin poder renovar, cierra la sesión', async () => {
  const { gestor, guardado } = preparar(token(-10), async () => null);
  await expect(gestor.obtenerToken()).resolves.toBeNull();
  expect(gestor.estado()).toEqual({ cargando: false, token: null });
  expect(guardado()).toBeNull();
});

test('una renovación en vuelo no revive una sesión cerrada, y sin sesión no se renueva', async () => {
  let soltar!: (t: string) => void;
  const { gestor, google, guardado } = preparar(token(60), () => new Promise((r) => (soltar = r)));
  const pendiente = gestor.obtenerToken();
  await new Promise((r) => setTimeout(r, 0));
  await gestor.expirar();
  soltar(token(3600));
  await expect(pendiente).resolves.toBeNull();
  await expect(gestor.obtenerToken()).resolves.toBeNull();
  expect(google).toHaveBeenCalledTimes(1);
  expect(guardado()).toBeNull();
});

test('un token rechazado que ya se cambió no abre otra renovación', async () => {
  const actual = token(3600);
  const { gestor, google } = preparar(actual, async () => null);
  await expect(gestor.obtenerToken('token-anterior')).resolves.toBe(actual);
  expect(google).not.toHaveBeenCalled();
});

test('un fallo del almacenamiento no rechaza ninguna promesa', async () => {
  const fallar = async () => {
    throw new Error('lleno');
  };
  const gestor = crearGestor({ leer: fallar, guardar: fallar, borrar: fallar }, async () => null);
  await expect(gestor.guardar(token(3600))).resolves.toBeUndefined();
  await expect(gestor.expirar()).resolves.toBeUndefined();
  expect(gestor.estado().token).toBeNull();
});

test('si la renovación falla, pide el inicio de sesión al vencer aunque no haya peticiones', async () => {
  jest.useFakeTimers();
  const t = token(600);
  const { gestor, google } = preparar(t, async () => null);
  await gestor.cargar();
  const soltar = gestor.vigilar(t);
  await jest.advanceTimersByTimeAsync(302_000);
  expect(google).toHaveBeenCalledTimes(1);
  expect(gestor.estado().token).toBe(t);
  await jest.advanceTimersByTimeAsync(300_000);
  expect(gestor.estado().token).toBeNull();
  soltar();
  jest.useRealTimers();
});

test('si no se puede borrar la sesión guardada, se avisa', async () => {
  const gestor = crearGestor(
    { leer: async () => null, guardar: async () => {}, borrar: async () => Promise.reject(new Error('lleno')) },
    async () => null,
  );
  await gestor.expirar();
  expect(gestor.estado()).toMatchObject({ token: null, aviso: expect.stringContaining('No se pudo borrar') });
});
