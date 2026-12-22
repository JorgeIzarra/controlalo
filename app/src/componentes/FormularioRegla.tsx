import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Button, Checkbox, SegmentedButtons, Text, TextInput } from 'react-native-paper';

import { api } from '../api';
import type { AccionRegla, Categoria, Movimiento, Regla, TipoCoincidencia } from '../api/tipos';
import { useGuardar } from '../datos';
import { diaPanama, dinero } from '../formato';
import { coincidentes } from '../logica';
import { ANCHO_AMPLIO, useColores } from '../tema';
import { BotonPeligro, ElegirCategoria, TextoError } from './Campos';
import { Estado } from './Estado';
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
  const amplio = useWindowDimensions().width >= ANCHO_AMPLIO;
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
      <TextInput mode="outlined" label="Comercio" aria-label="Comercio" value={patron} onChangeText={setPatron} maxLength={200} autoCapitalize="characters" />
      <SegmentedButtons value={tipoCoincidencia} onValueChange={setCoincidencia} buttons={[{ value: 'Contiene', label: 'Contiene' }, { value: 'Exacto', label: 'Es igual' }]} />
      <SegmentedButtons value={accion} onValueChange={setAccion} buttons={[{ value: 'Categoria', label: 'Categorizar' }, { value: 'Excluir', label: 'Excluir' }]} />
      {accion === 'Categoria' ? (
        <ElegirCategoria categorias={categorias} valor={categoriaId} alElegir={setCategoria} />
      ) : (
        <TextInput mode="outlined" label="Motivo (opcional)" aria-label="Motivo (opcional)" value={motivo} onChangeText={setMotivo} maxLength={100} />
      )}
      <Checkbox.Item
        label="Aplicar también a los movimientos que ya tengo (no toca los cambiados a mano)"
        status={aplicarAExistentes ? 'checked' : 'unchecked'}
        onPress={() => setAplicar(!aplicarAExistentes)}
        position="leading"
        labelStyle={{ textAlign: 'left' }}
      />
      {amplio ? <VistaPrevia patron={patron.trim()} tipo={tipoCoincidencia} aplicar={aplicarAExistentes} categorias={categorias} /> : null}
      <TextoError texto={invalido ?? error} />
      <Button mode="contained" loading={ocupado} disabled={ocupado} onPress={crear}>
        Guardar
      </Button>
    </Hoja>
  );
}

/** Todas las páginas de la búsqueda, sin filtro de mes: la regla alcanza a todo el historial. */
async function buscarTodos(q: string) {
  const todos: Movimiento[] = [];
  for (let pagina = 1; ; pagina++) {
    const r = await api.movimientos({ q, pagina, tamano: 200 });
    todos.push(...r.elementos);
    if (todos.length >= r.total || r.elementos.length === 0) return todos;
  }
}

const MAXIMO_VISIBLE = 50;

/** Se consulta al pulsar el botón, no en cada tecla (cuota de la base, 9.6). */
function VistaPrevia({ patron, tipo, aplicar, categorias }: { patron: string; tipo: TipoCoincidencia; aplicar: boolean; categorias: Categoria[] }) {
  const c = useColores();
  const [buscado, buscar] = useState('');
  const vigente = patron !== '' && buscado === patron;
  const consulta = useQuery({ queryKey: ['vistaPrevia', buscado], queryFn: () => buscarTodos(buscado), enabled: vigente });
  const lista = vigente && consulta.data ? coincidentes(consulta.data, patron, tipo) : null;
  const manuales = lista?.filter((m) => m.clasificacionManual).length ?? 0;

  return (
    <View style={{ gap: 8 }}>
      <Button mode="outlined" icon="eye-outline" disabled={!patron} onPress={() => (vigente ? void consulta.refetch() : buscar(patron))}>
        Ver movimientos que coinciden
      </Button>
      {vigente ? <Estado consulta={consulta} /> : null}
      {lista ? (
        <View style={{ gap: 6 }}>
          <Text variant="titleSmall" accessibilityLiveRegion="polite">
            {lista.length === 0 ? 'Ningún movimiento coincide.' : lista.length === 1 ? '1 movimiento coincide' : `${lista.length} movimientos coinciden`}
            {manuales === 1 ? ' (1 cambiado a mano: no se toca)' : manuales ? ` (${manuales} cambiados a mano: no se tocan)` : ''}
          </Text>
          <Text variant="bodySmall" style={{ color: c.onSurfaceVariant }}>
            {aplicar
              ? 'Otra regla con más prioridad (una exclusión o un texto más largo) puede ganar en algunos.'
              : 'Sin «Aplicar también», no cambia ninguno: la regla vale para las próximas compras.'}
          </Text>
          {lista.slice(0, MAXIMO_VISIBLE).map((m) => (
            <Text key={m.id} variant="bodyMedium">
              {diaPanama(m.fechaUtc)} · {m.comercio} · {dinero(m.monto, m.moneda)} ·{' '}
              {m.tipo === 'Excluido' ? 'Excluido' : categorias.find((x) => x.id === m.categoriaId)?.nombre}
              {m.clasificacionManual ? ' · cambiado a mano' : ''}
            </Text>
          ))}
          {lista.length > MAXIMO_VISIBLE ? <Text variant="bodySmall">Y {lista.length - MAXIMO_VISIBLE} más.</Text> : null}
        </View>
      ) : null}
    </View>
  );
}
