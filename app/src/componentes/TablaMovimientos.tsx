import { useState, type ReactElement } from 'react';
import { FlatList, View, type RefreshControlProps, type ViewStyle } from 'react-native';
import { Button, Checkbox, Text, TouchableRipple } from 'react-native-paper';

import type { Categoria, Movimiento } from '../api/tipos';
import { diaPanama, dinero } from '../formato';
import { useColores } from '../tema';
import { FormularioLote, type AccionLote } from './FormularioLote';

const ANCHOS = { casilla: 40, fecha: 90, monto: 116 };
/** Las columnas de texto se reparten lo que quede: el diseño ancho empieza en 900 px. */
const FLEX = { comercio: { flex: 2, minWidth: 0 }, categoria: { flex: 1.3, minWidth: 0 }, estado: { flex: 1.3, minWidth: 0 } };

interface Props {
  elementos: Movimiento[];
  categorias: Categoria[];
  alAbrir: (m: Movimiento) => void;
  estilo: ViewStyle;
  cabecera: ReactElement;
  pie: ReactElement | undefined;
  vacio: ReactElement | undefined;
  refresco: ReactElement<RefreshControlProps>;
}

/** Movimientos en el diseño ancho, con selección. Se monta de nuevo al cambiar el filtro. */
export function TablaMovimientos({ elementos, categorias, alAbrir, estilo, cabecera, pie, vacio, refresco }: Props) {
  const c = useColores();
  const [marcados, marcar] = useState<ReadonlySet<number>>(new Set());
  const [accion, pedir] = useState<AccionLote>();
  const seleccion = elementos.filter((m) => marcados.has(m.id));
  const todos = elementos.length > 0 && seleccion.length === elementos.length;
  const alternar = (id: number) => {
    const s = new Set(marcados);
    if (!s.delete(id)) s.add(id);
    marcar(s);
  };
  const fila = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, paddingHorizontal: 8, minHeight: 48, borderTopWidth: 1, borderTopColor: c.outlineVariant, backgroundColor: c.surface };
  const titulo = { color: c.onSurfaceVariant, fontWeight: '700' as const };

  return (
    <View style={[estilo, { flex: 1, paddingHorizontal: 16 }]}>
      {seleccion.length ? (
        <View role="toolbar" aria-label="Edición en lote" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: 8, paddingLeft: 16, borderRadius: 12, backgroundColor: c.secondaryContainer, marginBottom: 8 }}>
          <Text variant="titleSmall" accessibilityLiveRegion="polite" style={{ color: c.onSecondaryContainer, flex: 1 }}>
            {seleccion.length === 1 ? '1 seleccionado' : `${seleccion.length} seleccionados`}
          </Text>
          <Button mode="contained" icon="shape-outline" onPress={() => pedir('categoria')}>Cambiar categoría</Button>
          <Button mode="outlined" icon="cancel" onPress={() => pedir('Excluido')}>Excluir</Button>
          <Button mode="outlined" icon="check" onPress={() => pedir('Gasto')}>Contar como gasto</Button>
          <Button onPress={() => marcar(new Set())}>Quitar selección</Button>
        </View>
      ) : null}
      <FlatList
        role={elementos.length ? 'table' : undefined}
        aria-label="Movimientos"
        data={elementos}
        keyExtractor={(m) => String(m.id)}
        extraData={marcados}
        refreshControl={refresco}
        ListHeaderComponent={
          <>
            {cabecera}
            {elementos.length ? (
              <View role="row" style={[fila, { borderTopWidth: 0, borderTopLeftRadius: 16, borderTopRightRadius: 16 }]}>
                <View role="columnheader" style={{ width: ANCHOS.casilla }}>
                  <Casilla
                    etiqueta={`Seleccionar los ${elementos.length} movimientos cargados`}
                    estado={todos ? 'checked' : seleccion.length ? 'indeterminate' : 'unchecked'}
                    alAlternar={() => marcar(new Set(todos ? [] : elementos.map((m) => m.id)))}
                  />
                </View>
                <Text role="columnheader" variant="labelLarge" style={[titulo, { width: ANCHOS.fecha }]}>Fecha</Text>
                <Text role="columnheader" variant="labelLarge" style={[titulo, FLEX.comercio]}>Comercio</Text>
                <Text role="columnheader" variant="labelLarge" style={[titulo, FLEX.categoria]}>Categoría</Text>
                <Text role="columnheader" variant="labelLarge" style={[titulo, FLEX.estado]}>Estado</Text>
                <Text role="columnheader" variant="labelLarge" style={[titulo, { width: ANCHOS.monto, textAlign: 'right' }]}>Monto</Text>
              </View>
            ) : null}
          </>
        }
        ListFooterComponent={pie}
        ListEmptyComponent={vacio}
        contentContainerStyle={{ paddingBottom: 24 }}
        renderItem={({ item: m }) => {
          const marcado = marcados.has(m.id);
          const excluido = m.tipo === 'Excluido';
          const estado = [m.porRevisar ? 'Por revisar' : '', excluido ? `Excluido: ${m.motivoExclusion ?? 'a mano'}` : '', m.fuente === 'manual' ? 'Manual' : ''].filter(Boolean).join(' · ');
          return (
            <View role="row" style={[fila, marcado && { backgroundColor: c.primaryContainer }]}>
              {/* Casilla y botón de abrir son celdas hermanas: anidarlos rompe el teclado. */}
              <View role="cell" style={{ width: ANCHOS.casilla }}>
                <Casilla etiqueta={`Seleccionar ${m.comercio}, ${dinero(m.monto, m.moneda)}`} estado={marcado ? 'checked' : 'unchecked'} alAlternar={() => alternar(m.id)} />
              </View>
              <Text role="cell" variant="bodyMedium" style={{ width: ANCHOS.fecha }}>{diaPanama(m.fechaUtc)}</Text>
              <View role="cell" style={FLEX.comercio}>
                <TouchableRipple accessibilityRole="button" accessibilityHint="Abre el movimiento" onPress={() => alAbrir(m)} style={{ paddingVertical: 12 }}>
                  <Text variant="bodyLarge" numberOfLines={1} style={{ color: c.primary }}>{m.comercio}</Text>
                </TouchableRipple>
              </View>
              <Text role="cell" variant="bodyMedium" numberOfLines={1} style={FLEX.categoria}>{categorias.find((x) => x.id === m.categoriaId)?.nombre ?? '—'}</Text>
              <Text role="cell" variant="bodyMedium" numberOfLines={2} style={[FLEX.estado, { color: m.porRevisar ? c.aviso : c.onSurfaceVariant }]}>{estado}</Text>
              <Text role="cell" variant="titleSmall" style={{ width: ANCHOS.monto, textAlign: 'right', fontVariant: ['tabular-nums'], color: excluido ? c.onSurfaceVariant : c.onSurface, textDecorationLine: excluido ? 'line-through' : 'none' }}>
                {dinero(m.monto, m.moneda)}
              </Text>
            </View>
          );
        }}
      />
      {accion ? (
        <FormularioLote
          accion={accion}
          seleccion={seleccion}
          categorias={categorias}
          alCerrar={() => pedir(undefined)}
          alGuardar={() => {
            pedir(undefined);
            marcar(new Set());
          }}
        />
      ) : null}
    </View>
  );
}

/** En la web, Paper no expone el estado de la casilla ni la alterna con la barra espaciadora. */
function Casilla({ etiqueta, estado, alAlternar }: { etiqueta: string; estado: 'checked' | 'unchecked' | 'indeterminate'; alAlternar: () => void }) {
  const teclado = {
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if (e.key !== ' ') return;
      e.preventDefault(); // que no desplace la página
      alAlternar();
    },
  };
  return (
    <View {...(teclado as object)}>
      <Checkbox.Android accessibilityLabel={etiqueta} aria-checked={estado === 'indeterminate' ? 'mixed' : estado === 'checked'} status={estado} onPress={alAlternar} />
    </View>
  );
}
