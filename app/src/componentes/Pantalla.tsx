import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';
import { useTheme } from 'react-native-paper';

export function Pantalla({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      {children}
    </ScrollView>
  );
}
