// Web: Google Identity Services. Android usa google.android.ts.
import { useEffect, useRef } from 'react';

import { config } from '../config';

interface Momento {
  isSkippedMoment(): boolean;
  isDismissedMoment(): boolean;
  getDismissedReason(): string;
}

interface Gis {
  initialize(o: { client_id: string; auto_select: boolean; callback: (r: { credential: string }) => void }): void;
  prompt(f: (m: Momento) => void): void;
  renderButton(el: unknown, o: Record<string, string>): void;
  disableAutoSelect(): void;
}

const gis = () => (globalThis as { google?: { accounts: { id: Gis } } }).google?.accounts.id;

let carga: Promise<Gis> | null = null;
let recibir: (token: string) => void = () => {};

function cargar() {
  return (carga ??= new Promise<Gis>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => {
      const g = gis()!;
      // Sin scopes adicionales: solo la identidad del ID token.
      g.initialize({ client_id: config.googleWebClientId, auto_select: true, callback: (r) => recibir(r.credential) });
      resolve(g);
    };
    s.onerror = () => {
      carga = null;
      s.remove();
      reject(new Error('No se pudo cargar el inicio de sesión de Google.'));
    };
    document.head.appendChild(s);
  }));
}

/** `tarde` recibe el token si el usuario elige la cuenta después de la espera. */
export async function renovarConGoogle(tarde: (token: string) => void): Promise<string | null> {
  const g = await cargar();
  return new Promise((resolve) => {
    let resuelto = false;
    const terminar = (token: string | null) => {
      if (resuelto) return;
      resuelto = true;
      clearTimeout(reloj);
      resolve(token);
    };
    const reloj = setTimeout(() => terminar(null), 10_000);
    recibir = (token) => (resuelto ? tarde(token) : terminar(token));
    g.prompt((m) => {
      if (m.isSkippedMoment() || (m.isDismissedMoment() && m.getDismissedReason() !== 'credential_returned')) {
        terminar(null);
      }
    });
  });
}

export async function cerrarGoogle() {
  gis()?.disableAutoSelect();
}

export function BotonGoogle({ alEntrar, alFallar }: { alEntrar: (token: string) => void; alFallar: (e: unknown) => void }) {
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    cargar().then((g) => {
      recibir = alEntrar;
      g.renderButton(caja.current, { theme: 'outline', size: 'large', text: 'signin_with', locale: 'es' });
    }, alFallar);
  }, [alEntrar, alFallar]);
  return <div ref={caja} />;
}
