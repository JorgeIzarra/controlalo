import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { SectionList, useWindowDimensions, View } from 'react-native';
import { Chip, FAB, IconButton, Menu, Searchbar, Text } from 'react-native-paper';

import { api, type Categoria, type Movimiento, type TipoMovimiento } from '../../src/api';
import { Titulo } from '../../src/componentes/Titulo';
import { diaPanama, dinero, etiquetaDia, moverMes, nombreMes } from '../../src/formato';
import { mesActual } from '../../src/mes';
import { ANCHO_AMPLIO, useColores } from '../../src/tema';

export default function Movimientos() {
  const c = useColores();
  const amplio = useWindowDimensions().width >= ANCHO_AMPLIO;
  const [mes, setMes] = useState(mesActual);
  const [q, setQ] = useState('');
  const [categoriaId, setCategoria] = useState<number>();
  const [tipo, setTipo] = useState<TipoMovimiento>();
  const filtro = { mes, q, categoriaId, tipo, tamano: 100 };
  const { data, error } = useQuery({ queryKey: ['movimientos', filtro], queryFn: () => api.movimientos(filtro), placeholderData: keepPreviousData });
  const categorias = useQuery({ queryKey: ['categorias'], queryFn: () => api.categorias() }).data ?? [];

  const dias = new Map<string, Movimiento[]>();
  for (const m of data?.elementos ?? []) {
    const dia = diaPanama(m.fechaUtc);
    dias.set(dia, [...(dias.get(dia) ?? []), m]);
  }
  const secciones = [...dias].map(([dia, datos]) => ({ dia, data: datos }));
  const columna = { width: '100%' as const, maxWidth: 760, alignSelf: 'center' as const };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={[columna, { paddingHorizontal: 16, gap: 8, paddingBottom: 8 }]}>
        <Titulo texto="Movimientos" />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <IconButton icon="chevron-left" accessibilityLabel="Mes anterior" onPress={() => setMes(moverMes(mes, -1))} />
          <Text variant="titleMedium">{nombreMes(mes)}</Text>
          <IconButton icon="chevron-right" accessibilityLabel="Mes siguiente" onPress={() => setMes(moverMes(mes, 1))} />
        </View>
        <Searchbar placeholder="Buscar comercio" value={q} onChangeText={setQ} elevation={0} style={{ backgroundColor: c.surface }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Filtro nombre="Categoría" valor={categoriaId} alElegir={setCategoria} opciones={categorias.map((x) => ({ valor: x.id, texto: x.nombre }))} />
          <Filtro nombre="Tipo" valor={tipo} alElegir={setTipo} opciones={[{ valor: 'Gasto', texto: 'Gasto' }, { valor: 'Excluido', texto: 'Excluido' }]} />
        </View>
      </View>
      <SectionList
        sections={secciones}
        keyExtractor={(m) => String(m.id)}
        contentContainerStyle={[columna, { paddingHorizontal: 16, paddingBottom: 96 }]}
        renderSectionHeader={({ section }) => (
          <Text variant="labelLarge" accessibilityRole="header" style={{ color: c.onSurfaceVariant, backgroundColor: c.background, paddingVertical: 8 }}>
            {etiquetaDia(section.dia)}
          </Text>
        )}
        renderItem={({ item, index, section }) => <Fila m={item} categorias={categorias} primera={index === 0} ultima={index === section.data.length - 1} />}
        ListEmptyComponent={<Text variant="bodyLarge">{error ? error.message : data ? 'No hay movimientos.' : 'Cargando…'}</Text>}
      />
      <FAB icon="plus" label="Agregar gasto" onPress={() => {}} style={{ position: 'absolute', right: amplio ? 32 : 16, bottom: amplio ? 32 : 16, backgroundColor: c.primary }} color={c.onPrimary} />
    </View>
  );
}

function Filtro<V extends string | number>({ nombre, valor, opciones, alElegir }: { nombre: string; valor?: V; opciones: { valor: V; texto: string }[]; alElegir: (v?: V) => void }) {
  const [abierto, setAbierto] = useState(false);
  const elegir = (v?: V) => {
    setAbierto(false);
    alElegir(v);
  };
  return (
    <Menu
      visible={abierto}
      onDismiss={() => setAbierto(false)}
      anchor={
        <Chip icon="menu-down" mode={valor === undefined ? 'outlined' : 'flat'} selected={valor !== undefined} onPress={() => setAbierto(true)}>
          {opciones.find((o) => o.valor === valor)?.texto ?? nombre}
        </Chip>
      }>
      <Menu.Item title="Todos" onPress={() => elegir(undefined)} />
      {opciones.map((o) => (
        <Menu.Item key={o.valor} title={o.texto} onPress={() => elegir(o.valor)} />
      ))}
    </Menu>
  );
}

function Fila({ m, categorias, primera, ultima }: { m: Movimiento; categorias: Categoria[]; primera: boolean; ultima: boolean }) {
  const c = useColores();
  const categoria = categorias.find((x) => x.id === m.categoriaId);
  const excluido = m.tipo === 'Excluido';
  const detalle = excluido ? `Excluido: ${m.motivoExclusion ?? 'a mano'}` : `${categoria?.nombre ?? ''}${m.fuente === 'manual' ? ', manual' : ''}`;
  const icono = (excluido ? 'cancel' : categoria?.icono ?? 'help-circle') as React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 12,
        backgroundColor: c.surface,
        borderTopWidth: primera ? 0 : 1,
        borderTopColor: c.outlineVariant,
        borderTopLeftRadius: primera ? 16 : 0,
        borderTopRightRadius: primera ? 16 : 0,
        borderBottomLeftRadius: ultima ? 16 : 0,
        borderBottomRightRadius: ultima ? 16 : 0,
      }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: excluido ? c.surfaceVariant : c.primaryContainer }}>
        <MaterialCommunityIcons name={icono} size={20} color={excluido ? c.onSurfaceVariant : c.onPrimaryContainer} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyLarge" numberOfLines={1}>{m.comercio}</Text>
        <Text variant="bodySmall" numberOfLines={1} style={{ color: c.onSurfaceVariant }}>{detalle}</Text>
        {m.porRevisar ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: c.avisoContenedor, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
            <MaterialCommunityIcons name="eye-check-outline" size={14} color={c.sobreAviso} />
            <Text variant="labelSmall" style={{ color: c.sobreAviso }}>Por revisar</Text>
          </View>
        ) : null}
      </View>
      <Text variant="titleMedium" style={{ fontVariant: ['tabular-nums'], color: excluido ? c.onSurfaceVariant : c.onSurface, textDecorationLine: excluido ? 'line-through' : 'none' }}>
        {dinero(m.monto, m.moneda)}
      </Text>
    </View>
  );
}
