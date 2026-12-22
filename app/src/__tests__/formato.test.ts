import { avanceDelMes, diaPanama, dinero, etiquetaDia, moverMes, nombreMes } from '../formato';

test('montos en USD con miles, decimales y negativos', () => {
  expect(dinero(0)).toBe('USD 0.00');
  expect(dinero(1234567.5)).toBe('USD 1,234,567.50');
  expect(dinero(-20)).toBe('−USD 20.00');
  expect(dinero(15, 'EUR')).toBe('EUR 15.00');
});

test('el día cambia a las 05:00Z, también de mes', () => {
  expect(diaPanama('2026-04-01T04:59:59Z')).toBe('2026-03-31');
  expect(diaPanama('2026-04-01T05:00:00Z')).toBe('2026-04-01');
});

test('etiquetas de día y de mes', () => {
  const ahora = Date.parse('2026-03-02T03:00:00Z'); // 1 de marzo en Panamá
  expect(etiquetaDia('2026-03-01', ahora)).toBe('Hoy');
  expect(etiquetaDia('2026-02-28', ahora)).toBe('Ayer');
  expect(etiquetaDia('2026-02-14', ahora)).toBe('sábado 14 de febrero');
  expect(nombreMes('2026-12')).toBe('Diciembre 2026');
  expect(moverMes('2026-12', 1)).toBe('2027-01');
  expect(moverMes('2026-01', -1)).toBe('2025-12');
});

test('la marca de hoy solo existe en el mes actual', () => {
  const ahora = Date.parse('2026-04-15T12:00:00Z');
  expect(avanceDelMes('2026-04', ahora)).toBe(0.5);
  expect(avanceDelMes('2026-03', ahora)).toBeNull();
});
