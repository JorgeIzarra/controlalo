import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, View } from 'react-native';
import { Button, Surface, Text } from 'react-native-paper';

import { sesion } from '.';
import { api, ErrorApi } from '../api';
import { config } from '../config';
import { useCerrarSesion } from './cerrar';
import { leerToken } from './gestor';
import { BotonGoogle } from './google';
import { useSesion } from './useSesion';


/**
 * El inicio de sesión se muestra ENCIMA del navegador: la pantalla actual no se desmonta
 * ni cambia de ruta cuando la sesión vence.
 */
export function PuertaSesion() {
  const { cargando, token, aviso } = useSesion();
  const correo = token ? leerToken(token).correo : '';
  // Una vez por cuenta: el 403 trae el `sub` que hay que permitir (PRD 9.4).
  const yo = useQuery({ queryKey: ['yo', correo], queryFn: () => api.yo(), enabled: !!token && !config.modoSimulado, staleTime: Infinity });
  const sinAcceso = !!token && yo.error instanceof ErrorApi && yo.error.estado === 403 ? yo.error : null;
  const cerrar = useCerrarSesion();
  const consultas = useQueryClient();
  const cuenta = useRef<string | null>(null);
  const [error, setError] = useState('');
  // La política de privacidad se lee sin sesión.
  const publica = usePathname() === '/privacidad';

  useEffect(() => {
    void sesion.cargar();
  }, []);

  useEffect(() => {
    if (!token) return;
    const { correo } = leerToken(token);
    // Otra cuenta no debe ver datos de la anterior.
    if (cuenta.current && cuenta.current !== correo) void consultas.resetQueries();
    cuenta.current = correo;
    // No toca la API.
    return sesion.vigilar(token);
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
    <>
      {sinAcceso ? (
        <Modal animationType="fade">
          <Surface style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 16 }}>
            <Text variant="headlineSmall">Esta cuenta no tiene acceso</Text>
            <Text variant="bodyLarge" style={{ textAlign: 'center' }}>
              Si esta es tu instalación, agrega este identificador a ALLOWED_GOOGLE_SUBS en la API:
            </Text>
            <Text variant="titleMedium" selectable>
              {sinAcceso.sub ?? '(la API no lo envió)'}
            </Text>
            <Button mode="contained" onPress={() => void cerrar()}>
              Cerrar sesión
            </Button>
            <Button onPress={() => void consultas.resetQueries()}>Volver a comprobar</Button>
          </Surface>
        </Modal>
      ) : null}
      <Modal visible={!config.modoSimulado && !cargando && !token && !publica} animationType="fade">
        <Surface style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
          <View style={{ alignItems: 'center', gap: 16 }}>
            <Text variant="headlineMedium">Controlalo</Text>
            <Text variant="bodyLarge">Inicia sesión para ver tus gastos.</Text>
            <BotonGoogle alEntrar={alEntrar} alFallar={alFallar} />
            {error || aviso ? <Text accessibilityRole="alert">{error || aviso}</Text> : null}
            <Button onPress={() => router.push('/privacidad')}>Privacidad y datos</Button>
          </View>
        </Surface>
      </Modal>
    </>
  );
}
