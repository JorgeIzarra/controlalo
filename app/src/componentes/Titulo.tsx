import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function Titulo({ texto, children }: { texto: string; children?: ReactNode }) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: top + 12, minHeight: top + 56 }}>
      <Text variant="headlineSmall" accessibilityRole="header" style={{ fontWeight: '700' }}>
        {texto}
      </Text>
      {children}
    </View>
  );
}
