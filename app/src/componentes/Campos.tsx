import { useState } from 'react';
import { View } from 'react-native';
import { Button, Chip, HelperText, Text } from 'react-native-paper';

import type { Categoria } from '../api/tipos';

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
