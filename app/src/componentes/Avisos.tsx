import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { Button, Text } from 'react-native-paper';

import { api } from '../api';
import { useGuardar } from '../datos';
import { diaPanama, etiquetaDia } from '../formato';
import { TextoError } from './Campos';
import { Estado } from './Estado';
import { Hoja } from './Hoja';

/** Avisos del banco que no se pudieron leer (RF-03, RF-19). */
export function Avisos({ alCerrar }: { alCerrar: () => void }) {
  const consulta = useQuery({ queryKey: ['avisos'], queryFn: api.avisos });
  const { guardar, ocupado, error } = useGuardar(api.resolverAviso);
  const pendientes = consulta.data?.filter((a) => !a.resuelto);
  return (
    <Hoja titulo="Avisos sin registrar" ocupado={ocupado} alCerrar={alCerrar}>
      <Text variant="bodyMedium">No se pudieron leer. Revisa el correo del banco, agrega el gasto a mano y márcalo como resuelto.</Text>
      <Estado consulta={consulta} />
      {pendientes?.length === 0 ? <Text variant="bodyLarge">No quedan avisos pendientes.</Text> : null}
      {pendientes?.map((a) => (
        <View key={a.id} style={{ gap: 4 }}>
          <Text variant="titleMedium">{a.asunto}</Text>
          <Text variant="bodySmall">
            {etiquetaDia(diaPanama(a.fechaUtc))}, {a.motivo === 'Rechazado' ? 'datos rechazados' : 'formato desconocido'}
          </Text>
          <Button mode="outlined" disabled={ocupado} onPress={() => guardar(a.id)}>
            Marcar como resuelto
          </Button>
        </View>
      ))}
      <TextoError texto={error} />
    </Hoja>
  );
}
