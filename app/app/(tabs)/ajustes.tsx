import { useQueryClient } from '@tanstack/react-query';
import { Button, Text } from 'react-native-paper';

import { Pantalla } from '../../src/componentes/Pantalla';
import { config } from '../../src/config';
import { sesion } from '../../src/sesion';
import { leerToken } from '../../src/sesion/gestor';
import { cerrarGoogle } from '../../src/sesion/google';
import { useSesion } from '../../src/sesion/PuertaSesion';

// Relleno (T7): solo la cuenta y cerrar sesión.
export default function Ajustes() {
  const { token } = useSesion();
  const consultas = useQueryClient();

  async function cerrar() {
    await sesion.expirar();
    await consultas.resetQueries();
    await cerrarGoogle();
  }

  return (
    <Pantalla>
      <Text variant="bodyLarge">
        {config.modoSimulado ? 'Modo simulado: sin cuenta.' : token ? leerToken(token).correo : 'Sin sesión.'}
      </Text>
      {token ? (
        <Button mode="outlined" onPress={cerrar}>
          Cerrar sesión
        </Button>
      ) : null}
    </Pantalla>
  );
}
