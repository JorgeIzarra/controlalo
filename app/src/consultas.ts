import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';

import { ErrorApi } from './api/cliente';

// Nada despierta la base por su cuenta (PRD 7 y 9.6): sin eventos de foco ni de red.
focusManager.setEventListener(() => undefined);
onlineManager.setEventListener(() => undefined);
// Sin eventos, una pestaña oculta dejaría los reintentos en pausa para siempre.
focusManager.setFocused(true);

/** Red, tiempo agotado o servidor (base en pausa). Un 4xx no mejora repitiendo. */
export function reintentar(fallos: number, error: unknown) {
  if (!(error instanceof ErrorApi) || error.agotado) return false;
  const { estado } = error;
  return fallos < 5 && (estado === 0 || estado === 408 || estado === 429 || estado >= 500);
}

/** 2, 4, 8, 16 y 30 s: 60 s en total. */
export const espera = (intento: number) => Math.min(2000 * 2 ** intento, 30_000);

export function crearQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: reintentar,
        retryDelay: espera,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        refetchInterval: false,
      },
      // Las mutaciones no se reintentan: repetir un POST duplicaría un gasto.
    },
  });
}
