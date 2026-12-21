import { QueryClientProvider } from '@tanstack/react-query';
import { Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { PaperProvider, Text } from 'react-native-paper';

import { Pantalla } from '../src/componentes/Pantalla';
import { faltaConfig } from '../src/config';
import { crearQueryClient } from '../src/consultas';
import { PuertaSesion } from '../src/sesion/PuertaSesion';
import { useTema } from '../src/tema';

const consultas = crearQueryClient();

export default function Layout() {
  const tema = useTema();
  return (
    <QueryClientProvider client={consultas}>
      <PaperProvider theme={tema.paper}>
        <ThemeProvider value={tema.navegacion}>
          {faltaConfig ? (
            <Pantalla>
              <Text>
                Falta configuración: define EXPO_PUBLIC_API_URL y EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID, o
                EXPO_PUBLIC_MODO_SIMULADO=1. Ver app/README.md.
              </Text>
            </Pantalla>
          ) : (
            <>
              <Stack screenOptions={{ headerShown: false }} />
              <PuertaSesion />
            </>
          )}
          <StatusBar style="auto" />
        </ThemeProvider>
      </PaperProvider>
    </QueryClientProvider>
  );
}
