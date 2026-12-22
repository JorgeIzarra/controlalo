import { useSyncExternalStore } from 'react';

import { sesion } from '.';

export const useSesion = () => useSyncExternalStore(sesion.suscribir, sesion.estado, sesion.estado);
