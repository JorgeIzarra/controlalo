import { View } from 'react-native';

interface Props {
  porcentaje: number;
  color: string;
  fondo: string;
  etiqueta: string;
  alto?: number;
  /** Posición de "hoy" en el mes, de 0 a 1. */
  marca?: number | null;
  colorMarca?: string;
}

export function Barra({ porcentaje, color, fondo, etiqueta, alto = 6, marca, colorMarca }: Props) {
  const lleno = Math.min(Math.max(porcentaje, 0), 100);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={etiqueta}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(lleno) }}
      style={{ justifyContent: 'center' }}>
      <View style={{ height: alto, borderRadius: alto / 2, backgroundColor: fondo, overflow: 'hidden' }}>
        <View style={{ width: `${lleno}%`, height: '100%', backgroundColor: color }} />
      </View>
      {marca != null ? (
        <View style={{ position: 'absolute', left: `${marca * 100}%`, width: 3, marginLeft: -1.5, height: alto + 10, borderRadius: 2, backgroundColor: colorMarca }} />
      ) : null}
    </View>
  );
}
