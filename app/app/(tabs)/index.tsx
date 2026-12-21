import { useQuery } from '@tanstack/react-query';
import { Text } from 'react-native-paper';

import { api } from '../../src/api';
import { Pantalla } from '../../src/componentes/Pantalla';
import { config } from '../../src/config';
import { mesActual } from '../../src/mes';

// Relleno: la pantalla real es de T7.
export default function Inicio() {
  const mes = mesActual();
  const { data, error } = useQuery({ queryKey: ['resumen', mes], queryFn: () => api.resumen(mes) });
  return (
    <Pantalla>
      {config.modoSimulado ? <Text>Modo simulado: datos de ejemplo.</Text> : null}
      <Text variant="headlineMedium">
        {data
          ? data.restante === null
            ? 'Define tu presupuesto'
            : `Te queda USD ${data.restante.toFixed(2)}`
          : error
            ? error.message
            : 'Cargando… la primera vez puede tardar un minuto.'}
      </Text>
    </Pantalla>
  );
}
