import { View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';

import { mensajeDe } from '../datos';
import { useColores } from '../tema';

interface Consulta {
  data: unknown;
  error: unknown;
  isFetching: boolean;
  refetch: () => unknown;
}

/** Carga y error. Con datos ya mostrados, un fallo se avisa sin borrarlos. */
export function Estado({ consulta: { data, error, isFetching, refetch } }: { consulta: Consulta }) {
  const c = useColores();
  if (error && !isFetching)
    return (
      <View accessibilityRole="alert" style={{ backgroundColor: c.errorContainer, borderRadius: 12, padding: 14, gap: 8 }}>
        <Text variant="bodyLarge" style={{ color: c.onErrorContainer }}>
          {data === undefined ? '' : 'No se pudo actualizar. '}
          {mensajeDe(error)}
        </Text>
        <Button mode="outlined" textColor={c.onErrorContainer} onPress={() => void refetch()}>
          Reintentar
        </Button>
      </View>
    );
  if (data !== undefined) return null;
  return (
    <View style={{ alignItems: 'center', gap: 12, paddingVertical: 32 }}>
      <ActivityIndicator accessibilityLabel="Cargando" />
      <Text variant="bodyLarge" style={{ textAlign: 'center' }}>
        Cargando… La primera vez puede tardar un minuto.
      </Text>
    </View>
  );
}
