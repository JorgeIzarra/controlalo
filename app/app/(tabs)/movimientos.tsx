import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { RefreshControl, SectionList, useWindowDimensions, View } from 'react-native';
import { Button, Chip, FAB, IconButton, Menu, Searchbar, Text, TouchableRipple } from 'react-native-paper';

import { api, type Categoria, type Movimiento, type TipoMovimiento } from '../../src/api';
import { Estado } from '../../src/componentes/Estado';
import { FormularioMovimiento } from '../../src/componentes/FormularioMovimiento';
import { TablaMovimientos } from '../../src/componentes/TablaMovimientos';
import { Titulo } from '../../src/componentes/Titulo';
import { mensajeDe, useRecargar } from '../../src/datos';
import { diaPanama, dinero, etiquetaDia, moverMes, nombreMes } from '../../src/formato';
import { mesActual } from '../../src/mes';
import { ANCHO_AMPLIO, useColores } from '../../src/tema';

export default function Movimientos() {
  const c = useColores();
  const amplio = useWindowDimensions().width >= ANCHO_AMPLIO;
  /** '' = apagado; '1' = el chip; otro valor = se acaba de tocar la fila de Inicio. */
  const parametro = useLocalSearchParams<{ porRevisar?: string }>().porRevisar ?? '';
  const porRevisar = parametro !== '';
  const [mes, setMes] = useState(mesActual);
  const [texto, setTexto] = useState('');
  const [q, setQ] = useState('');
  const [categoriaId, setCategoria] = useState<number>();
  const [tipo, setTipo] = useState<TipoMovimiento>();
  /** undefined = cerrado; null = gasto nuevo. */
  const [abierto, abrir] = useState<Movimiento | null>();

  // Sin una petición por tecla.
  useEffect(() => {
    const reloj = setTimeout(() => setQ(texto.trim()), 400);
    return () => clearTimeout(reloj);
  }, [texto]);

  // Desde Inicio: los del mes actual, sin otros filtros. Cada toque trae un valor distinto.
  const [visto, setVisto] = useState('');
  if (parametro !== visto) {
    setVisto(parametro);
    if (parametro !== '' && parametro !== '1') {
      setMes(mesActual());
      setTexto('');
      setQ('');
      setCategoria(undefined);
      setTipo(undefined);
    }
  }

  const filtro = { mes, q, categoriaId, tipo, porRevisar: porRevisar || undefined, tamano: 50 };
  const consulta = useInfiniteQuery({
    queryKey: ['movimientos', filtro],
    queryFn: ({ pageParam }) => api.movimientos({ ...filtro, pagina: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (p) => (p.pagina * p.tamano < p.total ? p.pagina + 1 : undefined),
  });
  const consultaCategorias = useQuery({ queryKey: ['categorias'], queryFn: api.categorias });
  const categorias = consultaCategorias.data ?? [];
  const { deslizando, alDeslizar } = useRecargar(['movimientos', 'categorias']);
  const elementos = consulta.data?.pages.flatMap((p) => p.elementos) ?? [];
  const cargarMas = () => {
    if (consulta.hasNextPage && !consulta.isFetching) void consulta.fetchNextPage();
  };
  const filtrando = !!(q || categoriaId || tipo || porRevisar);

  const dias = new Map<string, Movimiento[]>();
  for (const m of elementos) {
    const dia = diaPanama(m.fechaUtc);
    dias.set(dia, [...(dias.get(dia) ?? []), m]);
  }
  const secciones = [...dias].map(([dia, datos]) => ({ dia, data: datos }));
  const columna = { width: '100%' as const, maxWidth: amplio ? 1200 : 760, alignSelf: 'center' as const };

  const cabecera = (
    <>
            {consultaCategorias.error ? <Estado consulta={consultaCategorias} /> : null}
            {/* El fallo de "Cargar más" se muestra al pie, donde está el botón. */}
            {consulta.isFetchNextPageError ? null : <Estado consulta={consulta} />}
          </>
  );
  const pie = consulta.hasNextPage ? (
            <View style={{ paddingTop: 8, gap: 4 }}>
              {consulta.isFetchNextPageError ? (
                <Text accessibilityRole="alert" style={{ color: c.error, textAlign: 'center' }}>
                  No se pudieron cargar más movimientos. {mensajeDe(consulta.error)}
                </Text>
              ) : null}
              <Button onPress={cargarMas} loading={consulta.isFetchingNextPage}>
                {consulta.isFetchNextPageError ? 'Reintentar' : 'Cargar más'}
              </Button>
            </View>
          ) : undefined;
  const vacio = consulta.data ? (
            <Text variant="bodyLarge" style={{ textAlign: 'center', paddingVertical: 32 }}>
              {filtrando ? 'Nada coincide con estos filtros.' : 'No hay movimientos este mes. Usa "Agregar gasto" para anotar uno.'}
            </Text>
          ) : undefined;
  const refresco = <RefreshControl refreshing={deslizando} onRefresh={alDeslizar} />;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={[columna, { paddingHorizontal: 16, gap: 8, paddingBottom: 8 }]}>
        <Titulo texto="Movimientos">
          {amplio ? (
            <Button mode="contained" icon="plus" onPress={() => abrir(null)}>
              Agregar gasto
            </Button>
          ) : null}
        </Titulo>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: amplio ? 'flex-start' : 'space-between' }}>
          <IconButton icon="chevron-left" accessibilityLabel="Mes anterior" onPress={() => setMes(moverMes(mes, -1))} />
          <Text variant="titleMedium">{nombreMes(mes)}</Text>
          <IconButton icon="chevron-right" accessibilityLabel="Mes siguiente" onPress={() => setMes(moverMes(mes, 1))} />
        </View>
        <Searchbar placeholder="Buscar comercio o nota" aria-label="Buscar comercio o nota" value={texto} onChangeText={setTexto} searchAccessibilityLabel="Buscar" clearAccessibilityLabel="Borrar búsqueda" elevation={0} style={{ backgroundColor: c.surface }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Filtro nombre="Categoría" valor={categoriaId} alElegir={setCategoria} opciones={categorias.map((x) => ({ valor: x.id, texto: x.nombre }))} />
          <Chip icon="eye-check-outline" mode={porRevisar ? 'flat' : 'outlined'} selected={porRevisar} onPress={() => router.setParams({ porRevisar: porRevisar ? '' : '1' })}>
            Por revisar
          </Chip>
          <Filtro nombre="Tipo" valor={tipo} alElegir={setTipo} opciones={[{ valor: 'Gasto', texto: 'Gasto' }, { valor: 'Excluido', texto: 'Excluido' }]} />
        </View>
      </View>
      {amplio ? (
        <TablaMovimientos
          key={JSON.stringify(filtro)}
          elementos={elementos}
          categorias={categorias}
          alAbrir={abrir}
          estilo={columna}
          cabecera={cabecera}
          pie={pie}
          vacio={vacio}
          refresco={refresco}
        />
      ) : (
        <>
      <SectionList
        sections={secciones}
        keyExtractor={(m) => String(m.id)}
        refreshControl={refresco}
        // Tras un error no se reintenta solo al desplazarse: lo decide el usuario con el botón.
        onEndReached={() => {
          if (!consulta.error) cargarMas();
        }}
        // Margen para que el botón flotante no tape el último movimiento.
        contentContainerStyle={[columna, { paddingHorizontal: 16, paddingBottom: 112 }]}
        ListHeaderComponent={cabecera}
        ListFooterComponent={pie}
        renderSectionHeader={({ section }) => (
          <Text variant="labelLarge" accessibilityRole="header" style={{ color: c.onSurfaceVariant, backgroundColor: c.background, paddingVertical: 8 }}>
            {etiquetaDia(section.dia)}
          </Text>
        )}
        renderItem={({ item, index, section }) => (
          <Fila m={item} categorias={categorias} primera={index === 0} ultima={index === section.data.length - 1} alAbrir={() => abrir(item)} />
        )}
        ListEmptyComponent={vacio}
      />
      <FAB icon="plus" label="Agregar gasto" onPress={() => abrir(null)} style={{ position: 'absolute', right: amplio ? 32 : 16, bottom: amplio ? 32 : 16, backgroundColor: c.primary }} color={c.onPrimary} />
        </>
      )}
      {abierto !== undefined ? <FormularioMovimiento movimiento={abierto} categorias={categorias} alCerrar={() => abrir(undefined)} /> : null}
    </View>
  );
}

function Filtro<V extends string | number>({ nombre, valor, opciones, alElegir }: { nombre: string; valor?: V; opciones: { valor: V; texto: string }[]; alElegir: (v?: V) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [usado, setUsado] = useState(0);
  const elegir = (v?: V) => {
    setAbierto(false);
    alElegir(v);
  };
  const chip = (
    <Chip
      icon="menu-down"
      mode={valor === undefined ? 'outlined' : 'flat'}
      selected={valor !== undefined}
      onPress={() => {
        setUsado(usado + 1);
        setAbierto(true);
      }}>
      {opciones.find((o) => o.valor === valor)?.texto ?? nombre}
    </Chip>
  );
  // El Menu de Paper enfoca su ancla al montarse cerrado: se monta al primer uso.
  // Uno nuevo por apertura: si se reabre durante la animación de cierre, el anterior se desmonta y ya no abre.
  if (!usado) return chip;
  return (
    <Menu key={usado} visible={abierto} onDismiss={() => setAbierto(false)} overlayAccessibilityLabel="Cerrar menú" anchor={chip}>
      <Menu.Item title="Todos" onPress={() => elegir(undefined)} />
      {opciones.map((o) => (
        <Menu.Item key={o.valor} title={o.texto} onPress={() => elegir(o.valor)} />
      ))}
    </Menu>
  );
}

function Fila({ m, categorias, primera, ultima, alAbrir }: { m: Movimiento; categorias: Categoria[]; primera: boolean; ultima: boolean; alAbrir: () => void }) {
  const c = useColores();
  const categoria = categorias.find((x) => x.id === m.categoriaId);
  const excluido = m.tipo === 'Excluido';
  const detalle = excluido ? `Excluido: ${m.motivoExclusion ?? 'a mano'}` : `${categoria?.nombre ?? ''}${m.fuente === 'manual' ? ', manual' : ''}`;
  const icono = (excluido ? 'cancel' : categoria?.icono ?? 'help-circle') as React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  return (
    <TouchableRipple
      accessibilityRole="button"
      onPress={alAbrir}
      style={{
        padding: 12,
        backgroundColor: c.surface,
        borderTopWidth: primera ? 0 : 1,
        borderTopColor: c.outlineVariant,
        borderTopLeftRadius: primera ? 16 : 0,
        borderTopRightRadius: primera ? 16 : 0,
        borderBottomLeftRadius: ultima ? 16 : 0,
        borderBottomRightRadius: ultima ? 16 : 0,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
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
    </TouchableRipple>
  );
}
