import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';

const PESTANAS: { name: string; title: string; icono: ComponentProps<typeof MaterialCommunityIcons>['name'] }[] = [
  { name: 'index', title: 'Inicio', icono: 'home' },
  { name: 'movimientos', title: 'Movimientos', icono: 'format-list-bulleted' },
  { name: 'presupuestos', title: 'Presupuestos', icono: 'wallet' },
  { name: 'ajustes', title: 'Ajustes', icono: 'cog' },
];

export default function Pestanas() {
  return (
    <Tabs>
      {PESTANAS.map(({ name, title, icono }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            tabBarIcon: ({ color, size }) => (
              <MaterialCommunityIcons name={icono} color={color as string} size={size} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
