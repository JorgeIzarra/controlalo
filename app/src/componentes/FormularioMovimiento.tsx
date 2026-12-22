import { useState } from 'react';
import { View } from 'react-native';
import { Button, Checkbox, Switch, Text, TextInput } from 'react-native-paper';

import { api } from '../api';
import type { Categoria, Movimiento, TipoMovimiento } from '../api/tipos';
import { useGuardar } from '../datos';
import { diaPanama, dinero, etiquetaDia } from '../formato';
import { cambiosDe, diaValido, instanteDeDia, parsearMonto, SIN_CATEGORIA } from '../logica';
import { useColores } from '../tema';
import { BotonPeligro, ElegirCategoria, TextoError } from './Campos';
import { Hoja } from './Hoja';

/** Alta (sin `movimiento`) y edición. Un automático solo se recategoriza, excluye o anota (RF-08). */
export function FormularioMovimiento({ movimiento: m, categorias, alCerrar }: { movimiento: Movimiento | null; categorias: Categoria[]; alCerrar: () => void }) {
  const c = useColores();
  const manual = !m || m.fuente === 'manual';
  const [monto, setMonto] = useState(m ? String(m.monto) : '');
  const [comercio, setComercio] = useState(m?.comercio ?? '');
  const [dia, setDia] = useState(() => diaPanama(m?.fechaUtc ?? Date.now()));
  const [categoriaId, setCategoria] = useState(m?.categoriaId ?? null);
  const [tipo, setTipo] = useState<TipoMovimiento>(m?.tipo ?? 'Gasto');
  const [nota, setNota] = useState(m?.nota ?? '');
  const [aplicar, setAplicar] = useState(false);
  const [invalido, setInvalido] = useState<string | null>(null);

  const { guardar, ocupado, error } = useGuardar((accion: () => Promise<unknown>) => accion(), alCerrar);
  const cambioCategoria = !!m && categoriaId !== null && categoriaId !== m.categoriaId;
  const otraMoneda = !!m && m.moneda !== 'USD';

  /** `resolver` viene de los botones de "por revisar": se envía junto con lo demás que se cambió. */
  function enviar(resolver?: TipoMovimiento) {
    const valor = manual ? parsearMonto(monto) : m.monto;
    const falta =
      valor === null ? 'Escribe un monto mayor que 0, con 2 decimales como máximo.'
      : manual && !comercio.trim() ? 'Escribe el comercio o una descripción.'
      : manual && !diaValido(dia) ? 'Escribe la fecha como AAAA-MM-DD.'
      : null;
    setInvalido(falta);
    if (falta || valor === null) return;
    if (!m) {
      guardar(() =>
        api.crearMovimiento({ fechaUtc: instanteDeDia(dia), monto: valor, comercio: comercio.trim(), categoriaId: categoriaId ?? undefined, nota: nota.trim() || undefined }),
      );
      return;
    }
    const cambios = cambiosDe(m, { monto: valor, comercio, dia, categoriaId, tipo: resolver ?? tipo, nota, aplicarAlComercio: aplicar });
    // Un PATCH con tipo, aunque sea el mismo, quita la marca "por revisar" (D-13).
    const envio = resolver ? { ...cambios, tipo: resolver } : cambios;
    if (envio) guardar(() => api.editarMovimiento(m.id, envio));
    else alCerrar();
  }

  return (
    <Hoja titulo={!m ? 'Agregar gasto' : manual ? 'Editar gasto' : 'Movimiento del banco'} ocupado={ocupado} alCerrar={alCerrar}>
      {m?.porRevisar ? (
        <View style={{ backgroundColor: c.avisoContenedor, borderRadius: 12, padding: 14, gap: 8 }}>
          <Text variant="bodyLarge" style={{ color: c.sobreAviso }}>
            Por revisar. {m.tipo === 'Gasto' ? 'Cuenta como gasto hasta que lo confirmes o lo excluyas.' : 'No está contando en tus totales.'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button mode="contained" disabled={ocupado} onPress={() => enviar(m.tipo)}>
              {m.tipo === 'Gasto' ? 'Confirmar gasto' : 'Confirmar exclusión'}
            </Button>
            {m.tipo === 'Gasto' ? (
              <Button mode="outlined" textColor={c.sobreAviso} disabled={ocupado} onPress={() => enviar('Excluido')}>
                Excluir
              </Button>
            ) : null}
          </View>
        </View>
      ) : null}

      {manual ? (
        <>
          <TextInput mode="outlined" label="Monto (USD)" aria-label="Monto (USD)" value={monto} onChangeText={setMonto} keyboardType="decimal-pad" />
          <TextInput mode="outlined" label="Comercio o descripción" aria-label="Comercio o descripción" value={comercio} onChangeText={setComercio} maxLength={200} />
          <TextInput mode="outlined" label="Fecha (AAAA-MM-DD)" aria-label="Fecha (AAAA-MM-DD)" value={dia} onChangeText={setDia} maxLength={10} />
        </>
      ) : (
        <View style={{ gap: 2 }}>
          <Text variant="titleMedium">{m.comercio}</Text>
          <Text variant="headlineSmall">{dinero(m.monto, m.moneda)}</Text>
          <Text variant="bodyMedium" style={{ color: c.onSurfaceVariant }}>
            {etiquetaDia(diaPanama(m.fechaUtc))}
            {m.ultimos4 ? `, tarjeta ${m.ultimos4}` : ''}
            {m.motivoExclusion ? `. Excluido: ${m.motivoExclusion}` : ''}
          </Text>
        </View>
      )}

      <ElegirCategoria categorias={categorias} valor={categoriaId} alElegir={setCategoria} />
      {!m && categoriaId === null ? (
        <Text variant="bodySmall">Si no eliges, se asigna según tus reglas o queda en «{categorias.find((x) => x.id === SIN_CATEGORIA)?.nombre ?? 'Sin categoría'}».</Text>
      ) : null}
      {!manual && cambioCategoria ? (
        <Checkbox.Item
          label="Aplicar a este comercio: sus próximas compras irán a esta categoría, salvo que una regla de exclusión las excluya"
          status={aplicar ? 'checked' : 'unchecked'}
          onPress={() => setAplicar(!aplicar)}
          position="leading"
          labelStyle={{ textAlign: 'left' }}
        />
      ) : null}

      {m ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="bodyLarge">Cuenta como gasto</Text>
          <Switch accessibilityLabel="Cuenta como gasto" value={tipo === 'Gasto'} disabled={otraMoneda} onValueChange={(v) => setTipo(v ? 'Gasto' : 'Excluido')} />
        </View>
      ) : null}
      {otraMoneda ? <Text variant="bodySmall">Solo los movimientos en USD pueden contar como gasto.</Text> : null}

      <TextInput mode="outlined" label="Nota" aria-label="Nota" value={nota} onChangeText={setNota} multiline maxLength={1000} />
      <TextoError texto={invalido ?? error} />
      <Button mode="contained" loading={ocupado} disabled={ocupado} onPress={() => enviar()}>
        Guardar
      </Button>
      {m && manual ? <BotonPeligro texto="Borrar gasto" ocupado={ocupado} alConfirmar={() => guardar(() => api.borrarMovimiento(m.id))} /> : null}
    </Hoja>
  );
}
