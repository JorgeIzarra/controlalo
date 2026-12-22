import { useState } from 'react';
import { Button, Checkbox, SegmentedButtons, Text, TextInput } from 'react-native-paper';

import { api } from '../api';
import type { AccionRegla, Categoria, Regla, TipoCoincidencia } from '../api/tipos';
import { useGuardar } from '../datos';
import { BotonPeligro, ElegirCategoria, TextoError } from './Campos';
import { Hoja } from './Hoja';

/** Alta, o borrado de una existente (la API no edita reglas). */
export function FormularioRegla({ regla, descripcion, categorias, alCerrar }: { regla: Regla | null; descripcion: string; categorias: Categoria[]; alCerrar: () => void }) {
  const [patron, setPatron] = useState('');
  const [tipoCoincidencia, setCoincidencia] = useState<TipoCoincidencia>('Contiene');
  const [accion, setAccion] = useState<AccionRegla>('Categoria');
  const [categoriaId, setCategoria] = useState<number | null>(null);
  const [motivo, setMotivo] = useState('');
  const [aplicarAExistentes, setAplicar] = useState(false);
  const [invalido, setInvalido] = useState<string | null>(null);
  const { guardar, ocupado, error } = useGuardar((accionApi: () => Promise<unknown>) => accionApi(), alCerrar);

  if (regla)
    return (
      <Hoja titulo={regla.patron} ocupado={ocupado} alCerrar={alCerrar}>
        <Text variant="bodyLarge">{descripcion}</Text>
        <Text variant="bodyMedium">Borrarla no cambia los movimientos que ya están clasificados.</Text>
        <TextoError texto={error} />
        <BotonPeligro texto="Borrar regla" ocupado={ocupado} alConfirmar={() => guardar(() => api.borrarRegla(regla.id))} />
      </Hoja>
    );

  function crear() {
    const falta = !patron.trim() ? 'Escribe el texto del comercio.' : accion === 'Categoria' && categoriaId === null ? 'Elige una categoría.' : null;
    setInvalido(falta);
    if (falta) return;
    guardar(() =>
      api.crearRegla({
        patron: patron.trim(),
        tipoCoincidencia,
        accion,
        categoriaId: accion === 'Categoria' ? categoriaId : null,
        motivoExclusion: accion === 'Excluir' ? motivo.trim() || null : null,
        aplicarAExistentes,
      }),
    );
  }

  return (
    <Hoja titulo="Nueva regla" ocupado={ocupado} alCerrar={alCerrar}>
      <TextInput mode="outlined" label="Comercio" value={patron} onChangeText={setPatron} maxLength={200} autoCapitalize="characters" />
      <SegmentedButtons value={tipoCoincidencia} onValueChange={setCoincidencia} buttons={[{ value: 'Contiene', label: 'Contiene' }, { value: 'Exacto', label: 'Es igual' }]} />
      <SegmentedButtons value={accion} onValueChange={setAccion} buttons={[{ value: 'Categoria', label: 'Categorizar' }, { value: 'Excluir', label: 'Excluir' }]} />
      {accion === 'Categoria' ? (
        <ElegirCategoria categorias={categorias} valor={categoriaId} alElegir={setCategoria} />
      ) : (
        <TextInput mode="outlined" label="Motivo (opcional)" value={motivo} onChangeText={setMotivo} maxLength={100} />
      )}
      <Checkbox.Item
        label="Aplicar también a los movimientos que ya tengo (no toca los cambiados a mano)"
        status={aplicarAExistentes ? 'checked' : 'unchecked'}
        onPress={() => setAplicar(!aplicarAExistentes)}
        position="leading"
        labelStyle={{ textAlign: 'left' }}
      />
      <TextoError texto={invalido ?? error} />
      <Button mode="contained" loading={ocupado} disabled={ocupado} onPress={crear}>
        Guardar
      </Button>
    </Hoja>
  );
}
