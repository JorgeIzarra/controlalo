import { DarkTheme, DefaultTheme } from 'expo-router';
import { useColorScheme } from 'react-native';
import { MD3DarkTheme, MD3LightTheme, useTheme } from 'react-native-paper';

// Azul petróleo para "cuánto queda", ámbar para el 80% y rojo para el 100%. Siempre con icono y texto.
const claro = {
  ...MD3LightTheme,
  colors: {
    ...MD3LightTheme.colors,
    primary: '#0B5563',
    onPrimary: '#FFFFFF',
    primaryContainer: '#CDE9EC',
    onPrimaryContainer: '#06333C',
    secondaryContainer: '#D5E6E8',
    onSecondaryContainer: '#0E2F36',
    background: '#F3F6F7',
    surface: '#FFFFFF',
    surfaceVariant: '#E3EAEC',
    onSurface: '#132428',
    onSurfaceVariant: '#4A5C61',
    outline: '#6F8388',
    outlineVariant: '#D3DDDF',
    error: '#A8261D',
    errorContainer: '#FBE0DD',
    onErrorContainer: '#6E120C',
    elevation: { ...MD3LightTheme.colors.elevation, level1: '#FFFFFF', level2: '#FFFFFF', level3: '#EAF0F1' },
    heroe: '#0B5563',
    sobreHeroe: '#FFFFFF',
    aviso: '#8A5300',
    avisoContenedor: '#FCEBC5',
    sobreAviso: '#503000',
    barraAviso: '#C27A00',
  },
};

const oscuro: typeof claro = {
  ...MD3DarkTheme,
  colors: {
    ...MD3DarkTheme.colors,
    primary: '#7FD1DC',
    onPrimary: '#00363F',
    primaryContainer: '#0F4A55',
    onPrimaryContainer: '#C8F0F5',
    secondaryContainer: '#1F454D',
    onSecondaryContainer: '#D5F0F3',
    background: '#0E1A1E',
    surface: '#152428',
    surfaceVariant: '#24363B',
    onSurface: '#E4EEF0',
    onSurfaceVariant: '#A9BEC3',
    outline: '#7E9499',
    outlineVariant: '#2B3F45',
    error: '#FF9C91',
    errorContainer: '#5C1C17',
    onErrorContainer: '#FFDAD5',
    elevation: { ...MD3DarkTheme.colors.elevation, level1: '#152428', level2: '#152428', level3: '#1D3035' },
    heroe: '#0F4A55',
    sobreHeroe: '#FFFFFF',
    aviso: '#F2BE5C',
    avisoContenedor: '#48350C',
    sobreAviso: '#FFE5B0',
    barraAviso: '#F2BE5C',
  },
};

export type Tema = typeof claro;
export const useColores = () => useTheme<Tema>().colors;

/** Desde este ancho: menú lateral y dos columnas. */
export const ANCHO_AMPLIO = 900;

/** Tema de Paper y el de navegación (pestañas y cabeceras) a juego, según el sistema. */
export function useTema() {
  const esOscuro = useColorScheme() === 'dark';
  const paper = esOscuro ? oscuro : claro;
  const base = esOscuro ? DarkTheme : DefaultTheme;
  const c = paper.colors;
  return {
    paper,
    navegacion: {
      ...base,
      colors: {
        primary: c.primary,
        background: c.background,
        card: c.surface,
        text: c.onSurface,
        border: c.outlineVariant,
        notification: c.error,
      },
    },
  };
}
