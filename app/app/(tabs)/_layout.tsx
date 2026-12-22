import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

import { ANCHO_AMPLIO, useColores } from '../../src/tema';

const PESTANAS: { name: string; title: string; icono: ComponentProps<typeof MaterialCommunityIcons>['name'] }[] = [
  { name: 'index', title: 'Inicio', icono: 'home' },
  { name: 'movimientos', title: 'Movimientos', icono: 'format-list-bulleted' },
  { name: 'presupuestos', title: 'Presupuestos', icono: 'wallet' },
  { name: 'ajustes', title: 'Ajustes', icono: 'cog' },
];

export default function Pestanas() {
  const amplio = useWindowDimensions().width >= ANCHO_AMPLIO;
  const c = useColores();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // El gris por defecto no llega al contraste AA (4.5:1).
        tabBarInactiveTintColor: c.onSurfaceVariant,
        tabBarPosition: amplio ? 'left' : 'bottom',
        // En web la barra por defecto (49 px) recorta las etiquetas; en Android la altura depende del área segura.
        tabBarStyle: amplio ? { minWidth: 220, paddingTop: 16 } : Platform.OS === 'web' ? { height: 62 } : undefined,
      }}>
      {PESTANAS.map(({ name, title, icono }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            // Sin esto, el lector de pantalla lee también el carácter del icono.
            tabBarAccessibilityLabel: title,
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name={icono} color={color as string} size={size} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
