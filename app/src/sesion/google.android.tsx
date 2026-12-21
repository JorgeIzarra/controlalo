// Android: inicio de sesión nativo. No funciona en Expo Go: necesita una development build (ver README).
import { Button } from 'react-native-paper';

import { config } from '../config';

// Carga diferida: en Expo Go el módulo nativo no existe y el modo simulado debe seguir abriendo.
type Libreria = typeof import('@react-native-google-signin/google-signin');
let lib: Libreria | null = null;
function google() {
  if (!lib) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    lib = require('@react-native-google-signin/google-signin') as Libreria;
    // webClientId define el `aud` del token (PRD 10.1). Sin scopes adicionales.
    lib.GoogleSignin.configure({ webClientId: config.googleWebClientId });
  }
  return lib.GoogleSignin;
}

export async function renovarConGoogle(_tarde: (token: string) => void): Promise<string | null> {
  const r = await google().signInSilently();
  return r.type === 'success' ? r.data.idToken : null;
}

export async function cerrarGoogle() {
  await google().signOut();
}

export function BotonGoogle({ alEntrar, alFallar }: { alEntrar: (token: string) => void; alFallar: (e: unknown) => void }) {
  async function entrar() {
    try {
      await google().hasPlayServices();
      const r = await google().signIn();
      if (r.type === 'success' && r.data.idToken) alEntrar(r.data.idToken);
    } catch (e) {
      alFallar(e);
    }
  }
  return (
    <Button mode="contained" icon="google" onPress={entrar}>
      Iniciar sesión con Google
    </Button>
  );
}
