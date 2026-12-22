import { useState } from 'react';
import { Button, Text } from 'react-native-paper';

import { api } from '../api';
import type { Categoria, Movimiento } from '../api/tipos';
import { useGuardar } from '../datos';
import { loteDe } from '../logica';
import { ElegirCategoria, TextoError } from './Campos';
import { Hoja } from './Hoja';

export type AccionLote = 'categoria' | 'Excluido' | 'Gasto';

const TITULOS = { categoria: 'Cambiar categoría', Excluido: 'Excluir', Gasto: 'Contar como gasto' };

/** Confirmación de la edición en lote (RF-10). Sin borrado: los automáticos no se borran (RF-08). */
export function FormularioLote({ accion, seleccion, categorias, alCerrar, alGuardar }: { accion: AccionLote; seleccion: Movimiento[]; categorias: Categoria[]; alCerrar: () => void; alGuardar: () => void }) {
  const [categoriaId, setCategoria] = useState<number | null>(null);
  const { guardar, ocupado, error } = useGuardar(api.editarMovimientos, alGuardar);
  const elegida = accion !== 'categoria' || categoriaId !== null;
  const lote = !elegida ? null : loteDe(seleccion, accion === 'categoria' ? { categoriaId: categoriaId! } : { tipo: accion });
  const cambian = lote?.ids.length ?? 0;
  const demasiados = cambian > 1000;

  return (
    <Hoja titulo={TITULOS[accion]} ocupado={ocupado} alCerrar={alCerrar}>
      {accion === 'categoria' ? <ElegirCategoria categorias={categorias} valor={categoriaId} alElegir={setCategoria} /> : null}
      {elegida ? (
        <Text variant="bodyLarge" accessibilityLiveRegion="polite">
          {cambian === 0 ? 'Ninguno de los seleccionados cambiaría.' : `Cambiarán ${cambian} de ${seleccion.length} seleccionados.`}
          {accion === 'Gasto' && cambian === 0 && seleccion.some((m) => m.porRevisar && m.tipo === 'Gasto') ? ' Los «por revisar» ya cuentan como gasto: se confirman desde cada movimiento.' : ''}
          {accion === 'Gasto' && seleccion.some((m) => m.moneda !== 'USD') ? ' Los que no son en USD no pueden contar como gasto.' : ''}
        </Text>
      ) : null}
      <Text variant="bodySmall">Los que cambien quedan como cambiados a mano (las reglas ya no los tocan) y dejan de estar «por revisar».</Text>
      <TextoError texto={demasiados ? 'Se pueden cambiar 1000 como máximo a la vez.' : error} />
      <Button mode="contained" loading={ocupado} disabled={ocupado || !lote || demasiados} onPress={() => lote && guardar(lote)}>
        Guardar
      </Button>
    </Hoja>
  );
}
