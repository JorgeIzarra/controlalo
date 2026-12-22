// Cuándo se consulta (PRD 7): al abrir, al enfocar la pantalla, al deslizar y tras un cambio propio.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { ErrorApi } from './api/cliente';

export function useRecargar(claves: string[]) {
  const consultas = useQueryClient();
  const [deslizando, setDeslizando] = useState(false);
  const montada = useRef(false);
  const lista = claves.join();

  const recargar = useCallback(
    () => Promise.all(lista.split(',').map((k) => consultas.refetchQueries({ queryKey: [k], type: 'active' }))),
    [consultas, lista],
  );

  useFocusEffect(
    useCallback(() => {
      // Al montar ya consulta useQuery.
      if (montada.current) void recargar();
      montada.current = true;
    }, [recargar]),
  );

  const alDeslizar = () => {
    setDeslizando(true);
    void recargar().finally(() => setDeslizando(false));
  };

  return { deslizando, alDeslizar };
}

export function mensajeDe(error: unknown) {
  if (!(error instanceof ErrorApi)) return 'Algo salió mal.';
  return error.detalle ? `${error.message} ${error.detalle}` : error.message;
}

/** Escritura en la API: al terminar bien, todo lo mostrado queda viejo. */
export function useGuardar<V>(accion: (v: V) => Promise<unknown>, alTerminar?: () => void) {
  const consultas = useQueryClient();
  const m = useMutation({
    mutationFn: accion,
    onSuccess: () => alTerminar?.(),
    onSettled: (_, error) => {
      // Sin respuesta, quizá sí se guardó: lo mostrado también puede estar viejo.
      if (!error || (error instanceof ErrorApi && error.estado === 0)) void consultas.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'yo' });
    },
  });
  const sinRespuesta = m.error instanceof ErrorApi && m.error.estado === 0;
  return {
    guardar: m.mutate,
    ocupado: m.isPending,
    error: m.error ? mensajeDe(m.error) + (sinRespuesta ? ' Puede que sí se haya guardado: revisa antes de repetir.' : '') : null,
  };
}
