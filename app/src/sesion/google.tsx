// Web: Google Identity Services. Android usa google.android.tsx.
import { useEffect, useRef } from 'react';

import { config } from '../config';

interface Momento {
  isSkippedMoment(): boolean;
  isDismissedMoment(): boolean;
  getDismissedReason(): string;
}

interface Credencial {
  credential: string;
  /** 'btn…' = el usuario pulsó el botón. */
  select_by?: string;
}

interface Gis {
  initialize(o: { client_id: string; auto_select: boolean; callback: (r: Credencial) => void }): void;
  prompt(f: (m: Momento) => void): void;
  renderButton(el: unknown, o: Record<string, string>): void;
  disableAutoSelect(): void;
  cancel(): void;
}

const gis = () => (globalThis as { google?: { accounts: { id: Gis } } }).google?.accounts.id;

let carga: Promise<Gis> | null = null;
let recibir: (token: string) => void = () => {};
// El callback de GIS es uno solo: tras cerrar sesión, solo el botón puede volver a entrar.
let cierres = 0;
let cerrado = false;

function alRecibir({ credential, select_by }: Credencial) {
  if (cerrado && !select_by?.startsWith('btn')) return;
  cerrado = false;
  recibir(credential);
}

function cargar() {
  return (carga ??= new Promise<Gis>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => {
      const g = gis()!;
      // Sin scopes adicionales: solo la identidad del ID token.
      g.initialize({ client_id: config.googleWebClientId, auto_select: true, callback: alRecibir });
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
  const antes = cierres;
  const g = await cargar();
  if (antes !== cierres) return null;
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
  cierres++;
  cerrado = true;
  gis()?.disableAutoSelect();
  gis()?.cancel();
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
