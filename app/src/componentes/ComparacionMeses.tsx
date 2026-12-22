import { useQueries } from '@tanstack/react-query';
import { View } from 'react-native';
import { Text } from 'react-native-paper';

import { api } from '../api';
import { dinero, moverMes, nombreMes } from '../formato';
import { useColores } from '../tema';
import { Estado } from './Estado';

/** Últimos 6 meses por categoría. Cada cifra es la de `/resumen` de ese mes: aquí no se calcula nada. */
export function ComparacionMeses({ mes }: { mes: string }) {
  const c = useColores();
  const meses = [-5, -4, -3, -2, -1, 0].map((n) => moverMes(mes, n));
  const consultas = useQueries({ queries: meses.map((m) => ({ queryKey: ['resumen', m], queryFn: () => api.resumen(m) })) });
  const listo = consultas.every((q) => q.data);
  const fallida = consultas.find((q) => q.error) ?? consultas.find((q) => !q.data);

  // Cada respuesta omite las categorías sin gasto ni límite: hay que unirlas.
  const categorias = new Map<number, string>();
  for (const q of consultas) for (const x of q.data?.categorias ?? []) if (x.gastado > 0) categorias.set(x.categoriaId, x.nombre);
  const gastado = (i: number, id: number) => consultas[i].data?.categorias.find((x) => x.categoriaId === id)?.gastado ?? 0;
  // Solo para el largo de las barras.
  const mayor = Math.max(1, ...consultas.flatMap((q) => q.data?.categorias.map((x) => x.gastado) ?? []));
  const derecha = { flex: 1, textAlign: 'right' as const, fontVariant: ['tabular-nums' as const] };
  // Sin "USD" en cada celda (va en el título): así caben los seis meses desde 900 px.
  const cifra = (n: number) => dinero(n).replace('USD ', '');
  const fila = { flexDirection: 'row' as const, gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.outlineVariant, alignItems: 'center' as const };

  return (
    <View style={{ backgroundColor: c.surface, borderRadius: 16, padding: 16, gap: 4 }}>
      <Text variant="titleMedium" accessibilityRole="header" style={{ fontWeight: '700', paddingBottom: 8 }}>
        Comparación de los últimos 6 meses (USD)
      </Text>
      {fallida ? <Estado consulta={fallida} /> : null}
      {listo && categorias.size === 0 ? <Text variant="bodyMedium">No hay gastos en estos seis meses.</Text> : null}
      {listo && categorias.size > 0 ? (
        <View role="table" aria-label="Gasto por categoría en los últimos 6 meses">
          <View role="row" style={[fila, { borderTopWidth: 0 }]}>
            <Text role="columnheader" variant="labelLarge" style={{ width: 130 }}>Categoría</Text>
            {meses.map((m) => (
              <Text role="columnheader" key={m} variant="labelLarge" style={[derecha, { color: c.onSurfaceVariant }]}>
                {nombreMes(m).replace(/ \d+$/, '')}
                {m === mes ? ' (en curso)' : ''}
              </Text>
            ))}
          </View>
          {[...categorias].map(([id, nombre]) => (
            <View role="row" key={id} style={fila}>
              <Text role="rowheader" variant="bodyMedium" style={{ width: 130 }}>{nombre}</Text>
              {meses.map((m, i) => (
                <View role="cell" key={m} style={{ flex: 1, gap: 4, alignItems: 'flex-end' }}>
                  <Text variant="bodyMedium" style={{ fontVariant: ['tabular-nums'] }}>{cifra(gastado(i, id))}</Text>
                  <View aria-hidden style={{ height: 6, borderRadius: 3, width: `${(gastado(i, id) / mayor) * 100}%`, backgroundColor: m === mes ? c.primary : c.outline }} />
                </View>
              ))}
            </View>
          ))}
          <View role="row" style={[fila, { borderTopWidth: 2, borderTopColor: c.outline }]}>
            <Text role="rowheader" variant="titleSmall" style={{ width: 130 }}>Total del mes</Text>
            {consultas.map((q, i) => (
              <Text role="cell" key={meses[i]} variant="titleSmall" style={derecha}>{cifra(q.data!.gastado)}</Text>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}
