import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { Text, TouchableRipple } from 'react-native-paper';

import { api, type Resumen } from '../../src/api';
import { Avisos } from '../../src/componentes/Avisos';
import { Barra } from '../../src/componentes/Barra';
import { ComparacionMeses } from '../../src/componentes/ComparacionMeses';
import { Estado } from '../../src/componentes/Estado';
import { Titulo } from '../../src/componentes/Titulo';
import { useRecargar } from '../../src/datos';
import { avanceDelMes, dinero, nombreMes } from '../../src/formato';
import { mesActual } from '../../src/mes';
import { ANCHO_AMPLIO, useColores } from '../../src/tema';

type Icono = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const cifra = { fontVariant: ['tabular-nums' as const] };

export default function Inicio() {
  const mes = mesActual();
  const c = useColores();
  const amplio = useWindowDimensions().width >= ANCHO_AMPLIO;
  const consulta = useQuery({ queryKey: ['resumen', mes], queryFn: () => api.resumen(mes) });
  const { data } = consulta;
  const { deslizando, alDeslizar } = useRecargar(['resumen']);
  const [viendoAvisos, verAvisos] = useState(false);

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      refreshControl={<RefreshControl refreshing={deslizando} onRefresh={alDeslizar} />}
      contentContainerStyle={{ padding: 16, gap: 16, width: '100%', maxWidth: 1040, alignSelf: 'center' }}>
      <Titulo texto={nombreMes(mes)} />
      <Estado consulta={consulta} />
      {data ? (
        <View style={{ flexDirection: amplio ? 'row' : 'column', gap: 16, alignItems: amplio ? 'flex-start' : 'stretch' }}>
          <View style={{ flex: amplio ? 1 : undefined, gap: 12 }}>
            <Restante r={data} />
            <Pendientes r={data} alVerAvisos={() => verAvisos(true)} />
          </View>
          <Categorias r={data} estilo={amplio ? { flex: 1 } : undefined} />
        </View>
      ) : null}
      {amplio ? <ComparacionMeses mes={mes} /> : null}
      {viendoAvisos ? <Avisos alCerrar={() => verAvisos(false)} /> : null}
    </ScrollView>
  );
}

function Restante({ r }: { r: Resumen }) {
  const c = useColores();
  const marca = avanceDelMes(r.mes);
  const tenue = { color: c.sobreHeroe, opacity: 0.85 };
  const excedido = r.restante !== null && r.restante < 0;
  const grande = dinero(Math.abs(r.restante ?? r.gastado));
  // adjustsFontSizeToFit no existe en la web: se achica según el largo, sin recortar nunca.
  const tamano = grande.length <= 10 ? 46 : grande.length <= 14 ? 36 : 28;
  return (
    <View style={{ backgroundColor: c.heroe, borderRadius: 24, padding: 20, gap: 12 }}>
      <View>
        <Text variant="titleMedium" style={tenue}>
          {r.presupuesto === null ? 'Llevas gastado' : excedido ? 'Te pasaste por' : 'Te queda'}
        </Text>
        <Text style={[cifra, { color: c.sobreHeroe, fontSize: tamano, lineHeight: tamano + 10, fontWeight: '800', letterSpacing: -1 }]}>
          {grande}
        </Text>
        <Text variant="bodyMedium" style={tenue}>
          {r.presupuesto === null ? 'Define tu presupuesto en la pestaña Presupuestos.' : `de ${dinero(r.presupuesto)} · gastado ${dinero(r.gastado)}`}
        </Text>
      </View>
      {r.presupuesto !== null ? (
        <View style={{ gap: 8 }}>
          <Barra porcentaje={r.porcentajeUsado ?? (r.alertas.some((a) => a.categoriaId === null && a.nivel === 100) ? 100 : 0)} textoMarca="hoy" color={excedido ? '#FF9C91' : '#9BE3EC'} fondo="rgba(255,255,255,0.22)" alto={14} marca={marca} colorMarca={c.sobreHeroe} etiqueta="Presupuesto usado" />
          <Text variant="labelLarge" style={{ color: c.sobreHeroe }}>{r.porcentajeUsado === null ? '' : `${Math.floor(r.porcentajeUsado)}% usado`}</Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 16, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.25)', paddingTop: 12 }}>
        <Dato titulo="Promedio diario" valor={r.promedioDiario === null ? '—' : dinero(r.promedioDiario)} />
        <Dato titulo="Proyección del mes" valor={r.proyeccion === null ? '—' : dinero(r.proyeccion)} />
      </View>
    </View>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  const c = useColores();
  return (
    <View style={{ flex: 1 }}>
      <Text variant="labelMedium" style={{ color: c.sobreHeroe, opacity: 0.85 }}>{titulo}</Text>
      <Text variant="titleLarge" style={[cifra, { color: c.sobreHeroe }]}>{valor}</Text>
    </View>
  );
}

/** Avisos del 80% y 100% (RF-18), por revisar y no leídos (RF-19). */
function Pendientes({ r, alVerAvisos }: { r: Resumen; alVerAvisos: () => void }) {
  const c = useColores();
  const rojo = { fondo: c.errorContainer, texto: c.onErrorContainer };
  const ambar = { fondo: c.avisoContenedor, texto: c.sobreAviso };
  const neutro = { fondo: c.secondaryContainer, texto: c.onSecondaryContainer };
  const nombre = (id: number | null) => (id === null ? 'El mes' : r.categorias.find((x) => x.categoriaId === id)?.nombre ?? 'Una categoría');
  const filas: { clave: string; icono: Icono; texto: string; tono: typeof rojo; ir?: () => void }[] = [
    ...[...r.alertas].sort((a, b) => b.nivel - a.nivel).map((a) => ({
      clave: `a${a.categoriaId}`,
      icono: (a.nivel === 100 ? 'alert-octagon' : 'alert') as Icono,
      texto: `${nombre(a.categoriaId)} ${a.nivel === 100 ? 'llegó al 100%' : 'llegó al 80%'} ${a.categoriaId === null ? 'del presupuesto' : 'de su límite'}`,
      tono: a.nivel === 100 ? rojo : ambar,
    })),
  ];
  if (r.porRevisar)
    filas.push({ clave: 'revisar', icono: 'eye-check-outline', texto: r.porRevisar === 1 ? '1 movimiento por revisar' : `${r.porRevisar} movimientos por revisar`, tono: neutro, ir: () => router.navigate({ pathname: '/movimientos', params: { porRevisar: String(Date.now()) } }) });
  if (r.avisosNoLeidos)
    filas.push({ clave: 'leidos', icono: 'email-alert-outline', texto: r.avisosNoLeidos === 1 ? '1 aviso del banco no se pudo leer' : `${r.avisosNoLeidos} avisos del banco no se pudieron leer`, tono: neutro, ir: alVerAvisos });

  return (
    <View style={{ gap: 6 }}>
      {filas.map(({ clave, icono, texto, tono, ir }) => (
        <TouchableRipple key={clave} disabled={!ir} onPress={ir} accessibilityRole={ir ? 'button' : undefined} style={{ backgroundColor: tono.fondo, borderRadius: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
            <MaterialCommunityIcons name={icono} size={22} color={tono.texto} />
            <Text variant="bodyLarge" style={{ color: tono.texto, flex: 1 }}>{texto}</Text>
            {ir ? <MaterialCommunityIcons name="chevron-right" size={22} color={tono.texto} /> : null}
          </View>
        </TouchableRipple>
      ))}
    </View>
  );
}

function Categorias({ r, estilo }: { r: Resumen; estilo?: { flex: number } }) {
  const c = useColores();
  return (
    <View style={[{ backgroundColor: c.surface, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 8 }, estilo]}>
      <Text variant="titleMedium" accessibilityRole="header" style={{ paddingVertical: 8, fontWeight: '700' }}>Por categoría</Text>
      {r.categorias.length === 0 ? <Text variant="bodyMedium" style={{ paddingBottom: 8 }}>Aún no hay gastos este mes. Agrégalos en Movimientos.</Text> : null}
      {r.categorias.map((x) => {
        const nivel = r.alertas.find((a) => a.categoriaId === x.categoriaId)?.nivel;
        const color = nivel === 100 ? c.error : nivel === 80 ? c.barraAviso : c.primary;
        return (
          <View key={x.categoriaId} style={{ flexDirection: 'row', gap: 12, paddingVertical: 10 }}>
            <MaterialCommunityIcons name={x.icono as Icono} size={22} color={c.onSurfaceVariant} />
            <View style={{ flex: 1, gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text variant="bodyLarge" numberOfLines={1} style={{ flex: 1 }}>{x.nombre}</Text>
                <Text variant="bodyLarge" style={[cifra, { fontWeight: '600' }]}>{dinero(x.gastado)}</Text>
              </View>
              {x.limite !== null ? (
                <>
                  <Barra porcentaje={x.porcentajeUsado ?? (nivel === 100 ? 100 : 0)} color={color} fondo={c.surfaceVariant} etiqueta={`Límite de ${x.nombre}`} />
                  <Text variant="bodySmall" style={{ color: nivel === 100 ? c.error : nivel === 80 ? c.aviso : c.onSurfaceVariant }}>
                    {x.porcentajeUsado === null ? '' : `${Math.floor(x.porcentajeUsado)}% `}de {dinero(x.limite)}
                  </Text>
                </>
              ) : (
                <Text variant="bodySmall" style={{ color: c.onSurfaceVariant }}>Sin límite</Text>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}
