import { useState } from 'react';
import { View } from 'react-native';
import { Button, Checkbox, Chip, HelperText, Text, TouchableRipple } from 'react-native-paper';

import type { Categoria } from '../api/tipos';
import { useColores } from '../tema';

/** Solo se ofrecen las activas; la ya elegida se conserva aunque esté desactivada. */
export function ElegirCategoria({ categorias, valor, alElegir }: { categorias: Categoria[]; valor: number | null; alElegir: (id: number) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="labelLarge">Categoría</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {categorias
          .filter((c) => c.activa || c.id === valor)
          .map((c) => (
            <Chip key={c.id} mode={c.id === valor ? 'flat' : 'outlined'} selected={c.id === valor} showSelectedCheck onPress={() => alElegir(c.id)}>
              {c.nombre}
            </Chip>
          ))}
      </View>
    </View>
  );
}

export function TextoError({ texto }: { texto: string | null }) {
  return texto ? (
    <HelperText type="error" accessibilityRole="alert" style={{ paddingHorizontal: 0 }}>
      {texto}
    </HelperText>
  ) : null;
}

/** Borrar pide una segunda pulsación (Alert no existe en la web). */
export function BotonPeligro({ texto, ocupado, alConfirmar }: { texto: string; ocupado?: boolean; alConfirmar: () => void }) {
  const [seguro, setSeguro] = useState(false);
  return (
    <Button mode={seguro ? 'contained' : 'text'} buttonColor={seguro ? '#A8261D' : undefined} textColor={seguro ? '#FFFFFF' : undefined} disabled={ocupado} onPress={() => (seguro ? alConfirmar() : setSeguro(true))}>
      {seguro ? `Sí, ${texto.toLowerCase()}` : texto}
    </Button>
  );
}

/**
 * En la web, Paper no expone el estado de la casilla ni la alterna con la barra espaciadora.
 * Con `texto` es una fila con la misma forma que `Checkbox.Item` en posición inicial.
 */
export function Casilla({ estado, alAlternar, etiqueta, texto }: { estado: 'checked' | 'unchecked' | 'indeterminate'; alAlternar: () => void; etiqueta?: string; texto?: string }) {
  const c = useColores();
  const marcado = estado === 'indeterminate' ? ('mixed' as const) : estado === 'checked';
  const teclado = {
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if (e.key !== ' ') return;
      e.preventDefault(); // que no desplace la página
      alAlternar();
    },
  };
  return (
    <View {...(teclado as object)}>
      {texto === undefined ? (
        <Checkbox.Android accessibilityLabel={etiqueta} aria-checked={marcado} status={estado} onPress={alAlternar} />
      ) : (
        <TouchableRipple accessibilityRole="checkbox" accessibilityLabel={texto} accessibilityState={{ checked: marcado }} aria-checked={marcado} onPress={alAlternar}>
          <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: 16 }}>
            <Checkbox status={estado} />
            <Text variant="bodyLarge" maxFontSizeMultiplier={1.5} style={{ flexShrink: 1, flexGrow: 1, color: c.onSurface, textAlign: 'left' }}>
              {texto}
            </Text>
          </View>
        </TouchableRipple>
      )}
    </View>
  );
}
