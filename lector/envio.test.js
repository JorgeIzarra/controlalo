const test = require("node:test");
const assert = require("node:assert/strict");
const { crearEnvio } = require("./envio.js");

test("guarda los IDs repartidos sin pasar el límite de cada propiedad", () => {
  const datos = new Map();
  const propiedades = { obtener: (k) => datos.get(k) ?? null, guardar: (k, v) => datos.set(k, v) };
  const envio = crearEnvio({ propiedades, limiteBytesPropiedad: 120 });
  const ids = Array.from({ length: 30 }, (_, i) => `msg-${i}`);
  envio.registrarIdsAceptados(ids, new Date("2026-05-18T10:00:00Z"));

  assert.ok(datos.size > 1);
  for (const valor of datos.values()) assert.ok(Buffer.byteLength(valor) <= 120);
  assert.deepStrictEqual(Object.keys(envio.leerIdsAceptados()).sort(), [...ids].sort());
});
