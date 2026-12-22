import { useState } from 'react';
import { View } from 'react-native';
import { Button, IconButton, Text, TextInput } from 'react-native-paper';

import { api } from '../api';
import type { Categoria } from '../api/tipos';
import { useGuardar } from '../datos';
import { SIN_CATEGORIA } from '../logica';
import { TextoError } from './Campos';
import { Hoja } from './Hoja';

const ICONOS: [string, string][] = [
  ['food', 'Comida'], ['cart', 'Carrito'], ['car', 'Auto'], ['movie-open', 'Cine'], ['shopping', 'Bolsa'],
  ['flash', 'Electricidad'], ['medical-bag', 'Salud'], ['school', 'Escuela'], ['home', 'Casa'], ['paw', 'Mascota'],
  ['gift', 'Regalo'], ['airplane', 'Viaje'], ['dots-horizontal', 'Otros'],
];

export function FormularioCategoria({ categoria, alCerrar }: { categoria: Categoria | null; alCerrar: () => void }) {
  const [nombre, setNombre] = useState(categoria?.nombre ?? '');
  const [icono, setIcono] = useState(categoria?.icono ?? 'dots-horizontal');
  const [invalido, setInvalido] = useState<string | null>(null);
  const { guardar, ocupado, error } = useGuardar((accion: () => Promise<unknown>) => accion(), alCerrar);

  function enviar(activa: boolean) {
    const limpio = nombre.trim();
    setInvalido(limpio ? null : 'Escribe un nombre.');
    if (!limpio) return;
    // Sin `orden`, la API la pone al final.
    guardar(() =>
      categoria ? api.editarCategoria({ ...categoria, nombre: limpio, icono, activa }) : api.crearCategoria({ nombre: limpio, icono }),
    );
  }

  return (
    <Hoja titulo={categoria ? 'Editar categoría' : 'Nueva categoría'} ocupado={ocupado} alCerrar={alCerrar}>
      <TextInput mode="outlined" label="Nombre" aria-label="Nombre" value={nombre} onChangeText={setNombre} maxLength={50} />
      <Text variant="labelLarge">Icono</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {ICONOS.map(([valor, texto]) => (
          <IconButton key={valor} icon={valor} mode={valor === icono ? 'contained' : undefined} selected={valor === icono} accessibilityLabel={`Icono ${texto}`} onPress={() => setIcono(valor)} />
        ))}
      </View>
      <TextoError texto={invalido ?? error} />
      <Button mode="contained" loading={ocupado} disabled={ocupado} onPress={() => enviar(categoria?.activa ?? true)}>
        Guardar
      </Button>
      {categoria && categoria.id !== SIN_CATEGORIA ? (
        <>
          <Button disabled={ocupado} onPress={() => enviar(!categoria.activa)}>
            {categoria.activa ? 'Desactivar categoría' : 'Volver a activar'}
          </Button>
          {categoria.activa ? <Text variant="bodySmall">Los gastos que ya la usan la conservan.</Text> : null}
        </>
      ) : null}
    </Hoja>
  );
}
