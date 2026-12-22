import { useMutation } from '@tanstack/react-query';
import { View } from 'react-native';
import { Button, Text } from 'react-native-paper';

import { api } from '../api';
import { mensajeDe } from '../datos';
import { diaPanama } from '../formato';
import { TextoError } from './Campos';

/** Solo web: usa `document`. El archivo llega con la sesión en la cabecera, por eso no vale un enlace directo. */
async function descargar(formato: 'csv' | 'json') {
  const texto = await api.exportar(formato);
  // La marca BOM hace que Excel lea bien los acentos del CSV.
  const tipo = formato === 'csv' ? 'text/csv;charset=utf-8' : 'application/json';
  const url = URL.createObjectURL(new Blob([formato === 'csv' ? '\uFEFF' : '', texto], { type: tipo }));
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `controlalo-${diaPanama(Date.now())}.${formato}`;
  enlace.click();
  // Algunos navegadores leen la URL después del clic.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function Exportar() {
  const { mutate, isPending, variables, error, isSuccess } = useMutation({ mutationFn: descargar });
  const boton = (formato: 'csv' | 'json', texto: string) => (
    <Button mode={formato === 'json' ? 'contained' : 'outlined'} icon="download" disabled={isPending} loading={isPending && variables === formato} onPress={() => mutate(formato)}>
      {texto}
    </Button>
  );
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
      <Text variant="bodyMedium">Descarga tus datos para respaldo. El archivo tiene datos privados: guárdalo en un lugar seguro.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {boton('json', 'JSON (copia completa)')}
        {boton('csv', 'CSV (solo movimientos)')}
      </View>
      {isSuccess ? <Text accessibilityLiveRegion="polite">Descarga iniciada.</Text> : null}
      <TextoError texto={error ? mensajeDe(error) : null} />
    </View>
  );
}
