import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Modal, View } from 'react-native';
import { Surface, Text } from 'react-native-paper';

import { sesion } from '.';
import { config } from '../config';
import { leerToken, MARGEN_MS } from './gestor';
import { BotonGoogle } from './google';

export const useSesion = () => useSyncExternalStore(sesion.suscribir, sesion.estado, sesion.estado);

/**
 * El inicio de sesión se muestra ENCIMA del navegador: la pantalla actual no se desmonta
 * ni cambia de ruta cuando la sesión vence.
 */
export function PuertaSesion() {
  const { cargando, token } = useSesion();
  const consultas = useQueryClient();
  const cuenta = useRef<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    void sesion.cargar();
  }, []);

  useEffect(() => {
    if (!token) return;
    const { correo, vence } = leerToken(token);
    // Otra cuenta no debe ver datos de la anterior.
    if (cuenta.current && cuenta.current !== correo) void consultas.resetQueries();
    cuenta.current = correo;
    // Renueva antes de que venza aunque no haya peticiones. No toca la API.
    const reloj = setTimeout(() => void sesion.obtenerToken(), Math.max(vence - Date.now() - MARGEN_MS + 1000, 0));
    return () => clearTimeout(reloj);
  }, [token, consultas]);

  const alEntrar = useCallback(
    (nuevo: string) => {
      setError('');
      // Se recuperan las consultas que fallaron sin sesión.
      void sesion.guardar(nuevo).then(() => consultas.invalidateQueries());
    },
    [consultas],
  );
  const alFallar = useCallback(() => setError('No se pudo iniciar sesión con Google. Inténtalo de nuevo.'), []);

  return (
    <Modal visible={!config.modoSimulado && !cargando && !token} animationType="fade">
      <Surface style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <View style={{ alignItems: 'center', gap: 16 }}>
          <Text variant="headlineMedium">Controlalo</Text>
          <Text variant="bodyLarge">Inicia sesión para ver tus gastos.</Text>
          <BotonGoogle alEntrar={alEntrar} alFallar={alFallar} />
          {error ? <Text accessibilityRole="alert">{error}</Text> : null}
        </View>
      </Surface>
    </Modal>
  );
}
