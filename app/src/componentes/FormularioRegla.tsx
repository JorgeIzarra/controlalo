import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Button, SegmentedButtons, Text, TextInput } from 'react-native-paper';

import { api } from '../api';
import { ErrorApi } from '../api/cliente';
import type { AccionRegla, Categoria, Regla, ReglaNueva, TipoCoincidencia, TipoMovimiento } from '../api/tipos';
import { espera, reintentar } from '../consultas';
import { useGuardar } from '../datos';
import { diaPanama, dinero } from '../formato';
import { ANCHO_AMPLIO, useColores } from '../tema';
import { BotonPeligro, Casilla, ElegirCategoria, TextoError } from './Campos';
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

  const falta = !patron.trim() ? 'Escribe el texto del comercio.' : accion === 'Categoria' && categoriaId === null ? 'Elige una categoría.' : null;
  const nueva: ReglaNueva = {
    patron: patron.trim(),
    tipoCoincidencia,
    accion,
    categoriaId: accion === 'Categoria' ? categoriaId : null,
    motivoExclusion: accion === 'Excluir' ? motivo.trim() || null : null,
  };

  function crear() {
    setInvalido(falta);
    if (falta) return;
    guardar(() => api.crearRegla({ ...nueva, aplicarAExistentes }));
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
      <Casilla
        texto="Aplicar también a los movimientos que ya tengo (no toca los cambiados a mano)"
        estado={aplicarAExistentes ? 'checked' : 'unchecked'}
        alAlternar={() => setAplicar(!aplicarAExistentes)}
      />
      {amplio ? <VistaPrevia regla={falta ? null : nueva} aplicar={aplicarAExistentes} categorias={categorias} /> : null}
      <TextoError texto={invalido ?? error} />
      <Button mode="contained" loading={ocupado} disabled={ocupado} onPress={crear}>
        Guardar
      </Button>
    </Hoja>
  );
}

/** Una mutación y no una consulta: solo el botón llama a la API (cuota de la base, 9.6). `regla` null = formulario incompleto. */
function VistaPrevia({ regla, aplicar, categorias }: { regla: ReglaNueva | null; aplicar: boolean; categorias: Categoria[] }) {
  const c = useColores();
  const previa = useMutation({ mutationFn: api.vistaPreviaRegla, retry: reintentar, retryDelay: espera });
  // Si el formulario cambió, el resultado anterior ya no vale.
  const vigente = previa.variables !== undefined && JSON.stringify(previa.variables) === JSON.stringify(regla);
  const noDisponible = previa.error instanceof ErrorApi && previa.error.estado === 404;
  const data = vigente ? previa.data : undefined;
  const clase = (tipo: TipoMovimiento, id: number | null) => (tipo === 'Excluido' ? 'Excluido' : categorias.find((x) => x.id === id)?.nombre ?? 'Sin categoría');

  return (
    <View style={{ gap: 8 }}>
      <Button mode="outlined" icon="eye-outline" disabled={!regla || previa.isPending} onPress={() => previa.mutate(regla!)}>
        Ver qué cambiaría
      </Button>
      {vigente && noDisponible ? <Text accessibilityRole="alert">Vista previa no disponible. Puedes guardar la regla igual.</Text> : null}
      {vigente && !noDisponible ? <Estado consulta={{ data: previa.data, error: previa.error, isFetching: previa.isPending, refetch: () => previa.mutate(regla!) }} /> : null}
      {data ? (
        <View style={{ gap: 6 }}>
          <Text variant="titleSmall" accessibilityLiveRegion="polite">
            {data.total === 0 ? 'Ningún movimiento cambiaría.' : data.total === 1 ? '1 movimiento cambiaría' : `${data.total} movimientos cambiarían`}
          </Text>
          {data.manualesSinTocar ? (
            <Text variant="bodyMedium">
              {data.manualesSinTocar === 1 ? '1 cambiado a mano coincide y no se toca.' : `${data.manualesSinTocar} cambiados a mano coinciden y no se tocan.`}
            </Text>
          ) : null}
          {!aplicar && data.total > 0 ? (
            <Text variant="bodySmall" style={{ color: c.onSurfaceVariant }}>
              Solo cambian si marcas «Aplicar también»; si no, la regla vale para las próximas compras.
            </Text>
          ) : null}
          {data.cambios.map((m) => (
            <Text key={m.id} variant="bodyMedium">
              {diaPanama(m.fechaUtc)} · {m.comercio} · {dinero(m.monto)}: {clase(m.tipoAntes, m.categoriaIdAntes)} → {clase(m.tipoDespues, m.categoriaIdDespues)}
              {m.motivoExclusionDespues ? ` (${m.motivoExclusionDespues})` : ''}
            </Text>
          ))}
          {data.total > data.cambios.length ? <Text variant="bodySmall">Y {data.total - data.cambios.length} más.</Text> : null}
        </View>
      ) : null}
    </View>
  );
}
