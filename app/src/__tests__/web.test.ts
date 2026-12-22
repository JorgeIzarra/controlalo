import type { Movimiento } from '../api/tipos';
import { apiSimulada } from '../api/simulado';
import { loteDe } from '../logica';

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

test('en modo simulado, al guardar cambia justo lo que anunció la vista previa', async () => {
  const regla = { patron: 'ejemplo', tipoCoincidencia: 'Contiene', accion: 'Categoria', categoriaId: 9, motivoExclusion: null } as const;
  const antes = await apiSimulada.vistaPreviaRegla(regla);
  expect(antes.total).toBeGreaterThan(0);
  await apiSimulada.crearRegla({ ...regla, aplicarAExistentes: true });
  expect((await apiSimulada.vistaPreviaRegla(regla)).total).toBe(0);
});
