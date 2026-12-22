import type { Movimiento } from '../api/tipos';
import { coincidentes, loteDe, normalizar } from '../logica';

const mov = (id: number, cambios: Partial<Movimiento> = {}) =>
  ({ id, comercio: 'TIENDA INVENTADA', monto: 1, moneda: 'USD', tipo: 'Gasto', categoriaId: 1, ...cambios }) as Movimiento;

const seleccion = [mov(1), mov(2, { categoriaId: 2 }), mov(3, { tipo: 'Excluido', categoriaId: null }), mov(4, { tipo: 'Excluido', moneda: 'EUR' })];

test('el lote lleva solo lo que cambia', () => {
  expect(loteDe(seleccion, { categoriaId: 2 })).toEqual({ ids: [1, 3, 4], categoriaId: 2 });
  expect(loteDe(seleccion, { tipo: 'Excluido' })).toEqual({ ids: [1, 2], tipo: 'Excluido' });
  expect(loteDe([mov(1)], { categoriaId: 1 })).toBeNull();
});

test('a gasto no va otra moneda: la API rechazaría el lote entero', () => {
  expect(loteDe(seleccion, { tipo: 'Gasto' })).toEqual({ ids: [3], tipo: 'Gasto' });
});

test('las coincidencias comparan el comercio normalizado', () => {
  expect(normalizar('  Café   &amp; Pan ')).toBe('CAFE & PAN');
  const lista = [mov(1, { comercio: 'Café Ficticio' }), mov(2, { comercio: 'CAFE FICTICIO 2' }), mov(3, { comercio: 'x', comercioNormalizado: 'CAFE FICTICIO' })];
  expect(coincidentes(lista, 'café ficticio', 'Contiene').map((m) => m.id)).toEqual([1, 2, 3]);
  expect(coincidentes(lista, 'café ficticio', 'Exacto').map((m) => m.id)).toEqual([1, 3]);
  expect(coincidentes(lista, '  ', 'Contiene')).toEqual([]);
});
