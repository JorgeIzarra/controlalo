import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const CLAVE = 'controlalo.idToken';

// Web: sessionStorage, nunca localStorage (PRD 10.3). Android: expo-secure-store.
export const almacen = {
  async leer(): Promise<string | null> {
    if (Platform.OS !== 'web') return SecureStore.getItemAsync(CLAVE);
    return globalThis.sessionStorage?.getItem(CLAVE) ?? null;
  },
  async guardar(token: string): Promise<void> {
    if (Platform.OS !== 'web') return SecureStore.setItemAsync(CLAVE, token);
    globalThis.sessionStorage?.setItem(CLAVE, token);
  },
  async borrar(): Promise<void> {
    if (Platform.OS !== 'web') return SecureStore.deleteItemAsync(CLAVE);
    globalThis.sessionStorage?.removeItem(CLAVE);
  },
};

export type Almacen = typeof almacen;
