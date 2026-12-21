'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { leerPatrones, reglas } = require('./filtraciones.js');

// Los valores se arman por partes para que este archivo no se detecte a sí mismo.
const tarjeta = ['4111', '1111', '1111', '1111'];
const patrones = leerPatrones('\uFEFF# comentario\r\n\r\nPersona Inventada\r\n0000\r\n');

test('lista privada: palabra completa y dígitos aislados', () => {
  assert.deepEqual(reglas('hola PERSONA INVENTADA.', patrones), ['lista privada']);
  assert.deepEqual(reglas('tarjeta x0000', patrones), ['lista privada']);
  assert.deepEqual(reglas('Persona Inventadas 10000', patrones), []);
});

test('Luhn y marcas de tiempo', () => {
  for (const sep of ['', ' ', '-']) assert.equal(reglas(tarjeta.join(sep), []).length, 1);
  assert.equal(reglas('4111' + '111111111112', []).length, 0); // no pasa Luhn
  assert.equal(reglas('1700000' + '000009', []).length, 0); // pasa Luhn, pero es una marca de tiempo
});

test('los decimales no son tarjetas', () => {
  const n = tarjeta.join('');
  assert.equal(reglas('t<.' + n, []).length, 0);
  assert.equal(reglas('x=0.' + n, []).length, 0);
  assert.equal(reglas('No.' + n, []).length, 1);
});

test('prefijos de claves', () => {
  assert.equal(reglas('ghp_' + 'a1B2'.repeat(9), []).length, 1);
  assert.equal(reglas('task-de-ejemplo', []).length, 0);
});
