import { DarkTheme, DefaultTheme } from 'expo-router';
import { useColorScheme } from 'react-native';
import { MD3DarkTheme, MD3LightTheme } from 'react-native-paper';

/** Tema de Paper y el de navegación (pestañas y cabeceras) a juego, según el sistema. */
export function useTema() {
  const oscuro = useColorScheme() === 'dark';
  const paper = oscuro ? MD3DarkTheme : MD3LightTheme;
  const base = oscuro ? DarkTheme : DefaultTheme;
  const c = paper.colors;
  return {
    paper,
    navegacion: {
      ...base,
      colors: {
        primary: c.primary,
        background: c.background,
        card: c.elevation.level2,
        text: c.onSurface,
        border: c.outlineVariant,
        notification: c.error,
      },
    },
  };
}
