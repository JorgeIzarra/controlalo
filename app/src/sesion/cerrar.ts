import { useQueryClient } from '@tanstack/react-query';

import { sesion } from '.';
import { cerrarGoogle } from './google';

export function useCerrarSesion() {
  const consultas = useQueryClient();
  return async () => {
    // Google primero: una renovación en vuelo no debe reabrir la sesión.
    try {
      await cerrarGoogle();
    } catch {
      // La sesión local se cierra igual.
    } finally {
      await sesion.expirar();
      consultas.getMutationCache().clear();
      await consultas.resetQueries();
    }
  };
}
