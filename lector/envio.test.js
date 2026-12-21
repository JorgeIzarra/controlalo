const test = require("node:test");
const assert = require("node:assert/strict");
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
    dump() {
      return Object.fromEntries(datos.entries());
    },
  };
}

function crearReloj(iso) {
  return () => new Date(iso);
}

test("no llama a la API si no hay IDs nuevos", async () => {
  let llamadas = 0;
  const fetch = async () => {
    llamadas += 1;
    return { ok: true, status: 200, json: async () => ({ recibidos: 0, rechazados: [] }) };
  };
  const propiedades = crearPropiedades({
    CONTROLALO_API_BASE_URL: "https://api.ejemplo.test/api",
    CONTROLALO_INGEST_KEY: "clave-prueba",
    "controlalo.idsAceptados": JSON.stringify({ "msg-1": "2026-03-10T00:00:00.000Z" }),
  });
  const envio = crearEnvio({ fetch, propiedades, reloj: crearReloj("2026-03-11T00:00:00.000Z") });

  const resultado = await envio.procesarLote({
    movimientos: [{ messageId: "msg-1", amount: 1 }],
    noLeidos: [],
    fechaProcesadaHasta: "2026-03-11T00:00:00.000Z",
  });

  assert.equal(llamadas, 0);
  assert.equal(resultado.llamadoApi, false);
  assert.equal(propiedades.obtener("controlalo.ultimaFechaProcesada"), "2026-03-11T00:00:00.000Z");
});

test("envía solo IDs nuevos y marca los aceptados", async () => {
  const cuerpos = [];
  const fetch = async (url, opciones) => {
    cuerpos.push({ url, opciones: JSON.parse(opciones.body), headers: opciones.headers });
    return { ok: true, status: 200, json: async () => ({ recibidos: 1, rechazados: [] }) };
  };
  const propiedades = crearPropiedades({
    CONTROLALO_API_BASE_URL: "https://api.ejemplo.test/api/",
    CONTROLALO_INGEST_KEY: "clave-prueba",
    "controlalo.idsAceptados": JSON.stringify({ "msg-1": "2026-03-10T00:00:00.000Z" }),
  });
  const envio = crearEnvio({ fetch, propiedades, reloj: crearReloj("2026-03-11T00:00:00.000Z") });

  const resultado = await envio.procesarLote({
    movimientos: [
      { messageId: "msg-1", amount: 1 },
      { messageId: "msg-2", amount: 2 },
    ],
    noLeidos: [],
    fechaProcesadaHasta: "2026-03-11T00:00:00.000Z",
  });

  assert.equal(cuerpos.length, 1);
  assert.equal(cuerpos[0].url, "https://api.ejemplo.test/api/ingest/bac");
  assert.equal(cuerpos[0].headers["X-Ingest-Key"], "clave-prueba");
  assert.deepStrictEqual(cuerpos[0].opciones, [{ messageId: "msg-2", amount: 2 }]);
  assert.deepStrictEqual(resultado.movimientos.idsAceptados, ["msg-2"]);
  const ids = JSON.parse(propiedades.obtener("controlalo.idsAceptados"));
  assert.deepStrictEqual(Object.keys(ids).sort(), ["msg-1", "msg-2"]);
});

test("parte movimientos en lotes de hasta 50", async () => {
  const tamanos = [];
  const fetch = async (_url, opciones) => {
    const cuerpo = JSON.parse(opciones.body);
    tamanos.push(cuerpo.length);
    return { ok: true, status: 200, json: async () => ({ recibidos: cuerpo.length, rechazados: [] }) };
  };
  const propiedades = crearPropiedades({
    CONTROLALO_API_BASE_URL: "https://api.ejemplo.test/api",
    CONTROLALO_INGEST_KEY: "clave-prueba",
  });
  const envio = crearEnvio({ fetch, propiedades, reloj: crearReloj("2026-03-11T00:00:00.000Z") });

  const movimientos = Array.from({ length: 51 }, (_, i) => ({ messageId: `m-${i + 1}`, amount: i + 1 }));
  const resultado = await envio.procesarLote({ movimientos, noLeidos: [], fechaProcesadaHasta: "2026-03-11T00:00:00.000Z" });

  assert.deepStrictEqual(tamanos, [50, 1]);
  assert.equal(resultado.movimientos.lotes, 2);
});

test("si la API falla no avanza la marca ni guarda IDs", async () => {
  const fetch = async () => ({ ok: false, status: 500, json: async () => ({ detail: "fallo" }) });
  const propiedades = crearPropiedades({
    CONTROLALO_API_BASE_URL: "https://api.ejemplo.test/api",
    CONTROLALO_INGEST_KEY: "clave-prueba",
  });
  const envio = crearEnvio({ fetch, propiedades, reloj: crearReloj("2026-03-11T00:00:00.000Z") });

  await assert.rejects(() =>
    envio.procesarLote({
      movimientos: [{ messageId: "msg-1", amount: 1 }],
      noLeidos: [],
      fechaProcesadaHasta: "2026-03-11T00:00:00.000Z",
    })
  );

  assert.equal(propiedades.obtener("controlalo.ultimaFechaProcesada"), null);
  assert.equal(propiedades.obtener("controlalo.idsAceptados"), null);
});

test("si la API tarda no avanza la marca ni guarda IDs", async () => {
  const fetch = (_url, opciones) =>
    new Promise((_resolve, reject) => {
      opciones.signal.addEventListener("abort", () => reject(new Error("aborted")));
    });
  const propiedades = crearPropiedades({
    CONTROLALO_API_BASE_URL: "https://api.ejemplo.test/api",
    CONTROLALO_INGEST_KEY: "clave-prueba",
  });
  const envio = crearEnvio({ fetch, propiedades, reloj: crearReloj("2026-03-11T00:00:00.000Z"), tiempoMaximoMs: 10 });

  await assert.rejects(() =>
    envio.procesarLote({
      movimientos: [{ messageId: "msg-1", amount: 1 }],
      noLeidos: [],
      fechaProcesadaHasta: "2026-03-11T00:00:00.000Z",
    })
  );

  assert.equal(propiedades.obtener("controlalo.ultimaFechaProcesada"), null);
  assert.equal(propiedades.obtener("controlalo.idsAceptados"), null);
});

test("envía avisos no leídos solo con id, fecha y asunto", async () => {
  const cuerpos = [];
  const fetch = async (url, opciones) => {
    cuerpos.push({ url, body: JSON.parse(opciones.body) });
    return { ok: true, status: 200, json: async () => ({ recibidos: 1, rechazados: [] }) };
  };
  const propiedades = crearPropiedades({
    CONTROLALO_API_BASE_URL: "https://api.ejemplo.test/api",
    CONTROLALO_INGEST_KEY: "clave-prueba",
  });
  const envio = crearEnvio({ fetch, propiedades, reloj: crearReloj("2026-03-11T00:00:00.000Z") });

  await envio.procesarLote({
    movimientos: [],
    noLeidos: [{ id: "nl-1", fecha: "2026-03-11T00:00:00.000Z", asunto: "Aviso", cuerpo: "NO DEBE IR" }],
    fechaProcesadaHasta: "2026-03-11T00:00:00.000Z",
  });

  assert.equal(cuerpos.length, 1);
  assert.equal(cuerpos[0].url, "https://api.ejemplo.test/api/ingest/no-leidos");
  assert.deepStrictEqual(cuerpos[0].body, [
    { id: "nl-1", fecha: "2026-03-11T00:00:00.000Z", asunto: "Aviso" },
  ]);
});

test("poda IDs aceptados mayores a 3 días al guardar", async () => {
  const propiedades = crearPropiedades({
    CONTROLALO_API_BASE_URL: "https://api.ejemplo.test/api",
    CONTROLALO_INGEST_KEY: "clave-prueba",
    "controlalo.idsAceptados": JSON.stringify({
      viejo: "2026-03-01T00:00:00.000Z",
      reciente: "2026-03-10T12:00:00.000Z",
    }),
  });
  const fetch = async () => ({ ok: true, status: 200, json: async () => ({ recibidos: 1, rechazados: [] }) });
  const envio = crearEnvio({ fetch, propiedades, reloj: crearReloj("2026-03-11T00:00:00.000Z") });

  await envio.procesarLote({
    movimientos: [{ messageId: "nuevo", amount: 2 }],
    noLeidos: [],
    fechaProcesadaHasta: "2026-03-11T00:00:00.000Z",
  });

  const guardado = JSON.parse(propiedades.obtener("controlalo.idsAceptados"));
  assert.deepStrictEqual(Object.keys(guardado).sort(), ["nuevo", "reciente"]);
  assert.equal(guardado.viejo, undefined);
});
