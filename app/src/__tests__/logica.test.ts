import type { Movimiento } from '../api/tipos';
import { cambiosDe, diaValido, parsearMonto, type Formulario } from '../logica';

test('montos: coma o punto, hasta 2 decimales, mayores que 0', () => {
  expect(parsearMonto(' 12,50 ')).toBe(12.5);
  expect(parsearMonto('500')).toBe(500);
  for (const malo of ['', '0', '-1', '1.234', '1,234.50', 'abc', '1e3']) expect(parsearMonto(malo)).toBeNull();
  expect(parsearMonto('0', true)).toBe(0);
});

test('solo días que existen', () => {
  expect(diaValido('2028-02-29')).toBe(true);
  for (const malo of ['2026-02-29', '2026-13-01', '1999-01-01', '2026-1-1', '']) expect(diaValido(malo)).toBe(false);
});

const manual: Movimiento = {
  id: 1, fuente: 'manual', fechaUtc: '2026-03-10T21:30:00Z', comercio: 'Puesto inventado', monto: 5, moneda: 'USD',
  ultimos4: null, tipoCompra: null, estadoBanco: null, textoFechaBanco: null, tipo: 'Gasto', categoriaId: 1,
  motivoExclusion: null, clasificacionManual: false, porRevisar: false, nota: null,
};
const igual: Formulario = { monto: 5, comercio: 'Puesto inventado', dia: '2026-03-10', categoriaId: 1, tipo: 'Gasto', nota: '', aplicarAlComercio: false };

test('sin cambios no hay PATCH, y la hora original se conserva', () => {
  expect(cambiosDe(manual, igual)).toBeNull();
  expect(cambiosDe(manual, { ...igual, nota: 'x' })).toEqual({ nota: 'x' });
  expect(cambiosDe(manual, { ...igual, dia: '2026-03-09' })).toEqual({ fechaUtc: '2026-03-09T17:00:00Z' });
});

test('un automático no envía monto, comercio ni fecha', () => {
  const banco: Movimiento = { ...manual, fuente: 'bac', nota: 'antes' };
  const form = { ...igual, monto: 9, comercio: 'otro', dia: '2026-01-01', categoriaId: 2, nota: ' ', aplicarAlComercio: true };
  expect(cambiosDe(banco, form)).toEqual({ categoriaId: 2, nota: null, aplicarAlComercio: true });
});

test('"aplicar al comercio" sin cambio de categoría no se envía', () => {
  const banco: Movimiento = { ...manual, fuente: 'bac' };
  expect(cambiosDe(banco, { ...igual, tipo: 'Excluido', aplicarAlComercio: true })).toEqual({ tipo: 'Excluido' });
});
