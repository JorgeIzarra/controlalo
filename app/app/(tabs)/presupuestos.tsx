import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Button, List, Text, TextInput } from 'react-native-paper';

import { api } from '../../src/api';
import { TextoError } from '../../src/componentes/Campos';
import { Estado } from '../../src/componentes/Estado';
import { Hoja } from '../../src/componentes/Hoja';
import { Titulo } from '../../src/componentes/Titulo';
import { useGuardar, useRecargar } from '../../src/datos';
import { dinero, nombreMes } from '../../src/formato';
import { parsearMonto } from '../../src/logica';
import { mesActual } from '../../src/mes';
import { useColores } from '../../src/tema';

interface Fila {
  categoriaId: number | null;
  nombre: string;
  icono: string;
  monto: number | null;
}

export default function Presupuestos() {
  const c = useColores();
  const mes = mesActual();
  const presupuestos = useQuery({ queryKey: ['presupuestos', mes], queryFn: () => api.presupuestos(mes) });
  const categorias = useQuery({ queryKey: ['categorias'], queryFn: api.categorias });
  const { deslizando, alDeslizar } = useRecargar(['presupuestos', 'categorias']);
  const [editando, editar] = useState<Fila>();

  const montoDe = (id: number | null) => presupuestos.data?.find((p) => p.categoriaId === id)?.montoMensual ?? null;
  const fila = (f: Fila) => (
    <List.Item
      key={f.categoriaId ?? 0}
      title={f.nombre}
      accessibilityRole="button"
      onPress={() => editar(f)}
      left={(p) => <List.Icon {...p} icon={f.icono} />}
      right={() => (
        <Text variant="titleMedium" style={{ alignSelf: 'center', color: f.monto === null ? c.onSurfaceVariant : c.onSurface }}>
          {f.monto !== null ? dinero(f.monto) : f.categoriaId === null ? 'Sin definir' : 'Sin límite'}
        </Text>
      )}
    />
  );
  const caja = { backgroundColor: c.surface, borderRadius: 16 };

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      refreshControl={<RefreshControl refreshing={deslizando} onRefresh={alDeslizar} />}
      contentContainerStyle={{ padding: 16, gap: 12, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
      <Titulo texto="Presupuestos" />
      <Text variant="bodyMedium" style={{ color: c.onSurfaceVariant }}>
        Los cambios rigen desde {nombreMes(mes).toLowerCase()} y se mantienen hasta que vuelvas a cambiarlos.
      </Text>
      <Estado consulta={presupuestos} />
      {categorias.error || (presupuestos.data && !categorias.data) ? <Estado consulta={categorias} /> : null}
      {presupuestos.data && categorias.data ? (
        <>
          <View style={caja}>{fila({ categoriaId: null, nombre: 'Presupuesto del mes', icono: 'wallet', monto: montoDe(null) })}</View>
          <View style={caja}>
            <Text variant="titleMedium" accessibilityRole="header" style={{ padding: 16, paddingBottom: 4, fontWeight: '700' }}>
              Límites por categoría
            </Text>
            {/* Una desactivada con límite sigue en Inicio: hay que poder quitárselo. */}
            {categorias.data
              .filter((x) => x.activa || montoDe(x.id) !== null)
              .map((x) => fila({ categoriaId: x.id, nombre: x.activa ? x.nombre : `${x.nombre} (desactivada)`, icono: x.icono, monto: montoDe(x.id) }))}
          </View>
        </>
      ) : null}
      {editando ? <Editar fila={editando} alCerrar={() => editar(undefined)} /> : null}
    </ScrollView>
  );
}

function Editar({ fila, alCerrar }: { fila: Fila; alCerrar: () => void }) {
  const [texto, setTexto] = useState(fila.monto === null ? '' : String(fila.monto));
  const [invalido, setInvalido] = useState<string | null>(null);
  const { guardar, ocupado, error } = useGuardar(api.guardarPresupuesto, alCerrar);
  // Siempre desde el mes actual: reutilizar `vigenteDesde` reescribiría meses pasados.
  const enviar = (montoMensual: number | null) => guardar({ categoriaId: fila.categoriaId, montoMensual, vigenteDesde: mesActual() });

  return (
    <Hoja titulo={fila.nombre} ocupado={ocupado} alCerrar={alCerrar}>
      <TextInput mode="outlined" label="Monto mensual (USD)" aria-label="Monto mensual (USD)" value={texto} onChangeText={setTexto} keyboardType="decimal-pad" autoFocus />
      <TextoError texto={invalido ?? error} />
      <Button
        mode="contained"
        loading={ocupado}
        disabled={ocupado}
        onPress={() => {
          const monto = parsearMonto(texto, true);
          setInvalido(monto === null ? 'Escribe un monto, con 2 decimales como máximo.' : null);
          if (monto !== null) enviar(monto);
        }}>
        Guardar
      </Button>
      {fila.monto !== null ? (
        <Button disabled={ocupado} onPress={() => enviar(null)}>
          {fila.categoriaId === null ? 'Quitar presupuesto' : 'Quitar límite'}
        </Button>
      ) : null}
    </Hoja>
  );
}
