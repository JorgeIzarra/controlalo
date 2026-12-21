const test = require("node:test");
const assert = require("node:assert/strict");
const { crearPrincipal } = require("./principal.js");
const { crearEnvio } = require("./envio.js");

function crearPropiedades(inicial = {}) {
  const datos = new Map(Object.entries(inicial));
  return {
    obtener(clave) {
      return datos.has(clave) ? datos.get(clave) : null;
    },
    guardar(clave, valor) {
      datos.set(clave, String(valor));
    },
  };
}

test("importarDesde usa la fecha dada y separa movimientos de no leídos", async () => {
  const llamadas = [];
  const fetch = async (url, opciones) => {
    llamadas.push({ url, body: JSON.parse(opciones.body) });
    return { ok: true, status: 200, json: async () => ({ recibidos: 1, rechazados: [] }) };
  };
  const envio = crearEnvio({
    fetch,
    propiedades: crearPropiedades({
      CONTROLALO_API_BASE_URL: "https://api.ejemplo.test/api",
      CONTROLALO_INGEST_KEY: "clave-prueba",
    }),
    reloj: () => new Date("2026-03-11T00:00:00.000Z"),
  });
  const gmail = {
    buscar(consulta) {
      assert.match(consulta, /after:2026\/03\/01/);
      return [
        {
          getId: () => "m1",
          getDate: () => new Date("2026-03-10T19:20:12Z"),
          getSubject: () => "Transaccion Realizada",
          getPlainBody: () => "texto bac",
        },
        {
          getId: () => "m2",
          getDate: () => new Date("2026-03-10T19:21:12Z"),
          getSubject: () => "Transaccion Realizada",
          getPlainBody: () => "texto raro",
        },
      ];
    },
  };
  const principal = crearPrincipal({
    gmail,
    envio,
    leerAvisoBac(texto) {
      if (texto === "texto bac") {
        return {
          merchant: "RESTAURANTE EJEMPLO",
          amount: 8.4,
          currency: "USD",
          cardLast4: "1234",
          purchaseType: "Tarjeta Presente",
          status: "Aprobada",
          bankTimeText: "2026/03/10-13:20:05",
        };
      }
      return null;
    },
    reloj: () => new Date("2026-03-11T00:00:00.000Z"),
    logger: { info() {} },
  });

  const resultado = await principal.importarDesde("2026-03-01");

  assert.equal(resultado.movimientos.length, 1);
  assert.equal(resultado.noLeidos.length, 1);
  assert.equal(resultado.noLeidos[0].id, "m2");
  assert.deepStrictEqual(llamadas.map((c) => c.url), [
    "https://api.ejemplo.test/api/ingest/no-leidos",
    "https://api.ejemplo.test/api/ingest/bac",
  ]);
  assert.equal(llamadas[1].body[0].messageId, "m1");
  assert.equal(llamadas[1].body[0].receivedAt, "2026-03-10T19:20:12.000Z");
});

test("ejecutar revisa desde un día antes de la última marca", async () => {
  const consultas = [];
  const envio = {
    obtenerUltimaFechaProcesada() {
      return "2026-03-10T12:00:00.000Z";
    },
    async procesarLote(arg) {
      return arg;
    },
  };
  const principal = crearPrincipal({
    gmail: { buscar(consulta) { consultas.push(consulta); return []; } },
    envio,
    leerAvisoBac() { return null; },
    reloj: () => new Date("2026-03-11T00:00:00.000Z"),
    logger: { info() {} },
  });

  await principal.ejecutar();

  assert.equal(consultas.length, 1);
  assert.match(consultas[0], /after:2026\/03\/09/);
});

test("capturarEjemplo anonimiza nombre y tarjeta antes de registrar", () => {
  let salida = "";
  const principal = crearPrincipal({
    gmail: {
      obtenerMensaje(id) {
        assert.equal(id, "abc123");
        return {
          getId: () => "abc123",
          getDate: () => new Date("2026-03-10T19:20:12Z"),
          getSubject: () => "Transaccion Realizada",
          getPlainBody: () => "Estimado/a: NOMBRE REAL\nterminada en 9876\nUSD 1.00",
        };
      },
    },
    envio: {},
    leerAvisoBac() { return null; },
    logger: { info(msg) { salida += String(msg); } },
  });

  const ejemplo = principal.capturarEjemplo("abc123");

  assert.match(ejemplo.textoPlanoAnonimizado, /Estimado\/a: \[REDACTADO\]/);
  assert.match(ejemplo.textoPlanoAnonimizado, /terminada en XXXX/);
  assert.doesNotMatch(salida, /NOMBRE REAL/);
  assert.doesNotMatch(salida, /9876/);
});
