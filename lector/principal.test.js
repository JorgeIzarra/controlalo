// Carga los tres archivos como lo hace Apps Script: un solo ámbito global, sin `module`.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;
const T0 = Date.parse("2026-05-18T12:00:00Z");
const fixture = (nombre) => fs.readFileSync(path.join(__dirname, "fixtures", "bac", nombre), "utf8");
const COMPRA = fixture("compra-tarjeta-presente.txt");
const DESCONOCIDO = fixture("formato-desconocido.txt");
const plano = (valor) => JSON.parse(JSON.stringify(valor));

function mensaje(id, recibido = T0 - HORA, texto = COMPRA, asunto = "Transaccion Realizada") {
  return { id, recibido, texto, asunto };
}

function entorno({ mensajes = [], responder } = {}) {
  const e = { ahora: T0, mensajes, llamadas: [], logs: [], consultas: [], disparadores: [], props: new Map(), descargas: [], liberados: 0 };
  e.props.set("CONTROLALO_API_BASE_URL", "https://x.test/api/");
  e.props.set("CONTROLALO_INGEST_KEY", "clave-inventada");
  e.responder = responder || ((ruta, cuerpo) => ({ codigo: 200, texto: JSON.stringify({ recibidos: cuerpo.length, rechazados: [] }) }));
  const registrar = (...a) => e.logs.push(a.join(" "));
  class Reloj extends Date {
    constructor(...a) { super(...(a.length ? a : [e.ahora])); }
  }
  const contexto = vm.createContext({
    Date: Reloj,
    console: { info: registrar, log: registrar, warn: registrar, error: registrar },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => !e.ocupado,
        releaseLock: () => { e.liberados++; },
      }),
    },
    Gmail: { Users: { Messages: {
      list(_usuario, { q, maxResults, pageToken }) {
        e.consultas.push(q);
        e.ahora += e.duracionBusqueda || 0;
        const despues = Number((q.match(/after:(\d+)/) || [0, 0])[1]) * 1000;
        const todos = e.mensajes.filter((m) => m.recibido > despues).sort((a, b) => b.recibido - a.recibido);
        const desde = Number(pageToken || 0);
        if (e.cortarEnPagina && desde > 0) throw new Error("corte por tiempo");
        return {
          messages: todos.slice(desde, desde + maxResults).map((m) => ({ id: m.id })),
          nextPageToken: desde + maxResults < todos.length ? String(desde + maxResults) : undefined,
        };
      },
      get(_usuario, id) {
        e.descargas.push(id);
        const m = e.mensajes.find((x) => x.id === id);
        const bytes = Buffer.from(m.texto, "utf8");
        const data = m.comoBytes ? [...bytes] : bytes.toString("base64url");
        return {
          id,
          internalDate: String(m.recibido),
          payload: {
            mimeType: "multipart/alternative",
            headers: [{ name: "Subject", value: m.asunto }],
            parts: [{ mimeType: "text/plain", body: { data } }],
          },
        };
      },
    } } },
    Utilities: {
      base64DecodeWebSafe: (s) => [...Buffer.from(s, "base64url")],
      newBlob: (bytes) => ({ getDataAsString: () => Buffer.from(bytes).toString("utf8") }),
    },
    UrlFetchApp: {
      fetch(url, opciones) {
        const cuerpo = JSON.parse(opciones.payload);
        const ruta = url.replace("https://x.test/api", "");
        e.llamadas.push({ url, ruta, opciones: plano(opciones), cuerpo });
        const r = e.responder(ruta, cuerpo);
        return { getResponseCode: () => r.codigo, getContentText: () => r.texto };
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (e.props.has(k) ? e.props.get(k) : null),
        setProperty(k, v) {
          if (Buffer.byteLength(v) > 9 * 1024) throw new Error("Argument too large: value");
          e.props.set(k, v);
        },
      }),
    },
    ScriptApp: {
      getProjectTriggers: () => [...e.disparadores],
      deleteTrigger: (t) => { e.disparadores = e.disparadores.filter((x) => x !== t); },
      newTrigger: (funcion) => ({ timeBased: () => ({ everyMinutes: (minutos) => ({
        create: () => e.disparadores.push({ minutos, getHandlerFunction: () => funcion }),
      }) }) }),
    },
  });
  for (const archivo of ["lector-bac.js", "envio.js", "principal.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, archivo), "utf8"), contexto, { filename: archivo });
  }
  e.gas = contexto;
  e.marca = () => e.props.get("controlalo.ultimaFechaProcesada") ?? null;
  e.enviados = (ruta) => e.llamadas.filter((l) => l.ruta === ruta).map((l) => l.cuerpo.map((x) => x.messageId || x.id));
  return e;
}

const muchos = (n) => Array.from({ length: n }, (_, i) => mensaje(`m-${String(i).padStart(4, "0")}`));
const falla = (rutaMala) => (ruta, cuerpo) =>
  ruta === rutaMala
    ? { codigo: 500, texto: '{"detail":"detalle-secreto"}' }
    : { codigo: 200, texto: JSON.stringify({ recibidos: cuerpo.length }) };

test("ejecutar llama a UrlFetchApp con la forma de Apps Script", () => {
  const e = entorno({ mensajes: [mensaje("m1")] });
  e.gas.ejecutar();
  assert.equal(e.llamadas.length, 1);
  assert.equal(e.llamadas[0].url, "https://x.test/api/ingest/bac");
  const { payload, ...opciones } = e.llamadas[0].opciones;
  assert.deepStrictEqual(opciones, {
    method: "post",
    contentType: "application/json",
    headers: { "X-Ingest-Key": "clave-inventada" },
    muteHttpExceptions: true,
  });
  assert.deepStrictEqual(JSON.parse(payload), [{
    messageId: "m1",
    receivedAt: "2026-05-18T11:00:00.000Z",
    merchant: "RESTAURANTE EJEMPLO",
    amount: 8.4,
    currency: "USD",
    cardLast4: "1234",
    purchaseType: "Tarjeta Presente",
    status: "Aprobada",
    bankTimeText: "2026/03/10-13:20:05",
  }]);
});

test("el cuerpo se lee igual si body.data llega como bytes", () => {
  const e = entorno({ mensajes: [{ ...mensaje("m1"), comoBytes: true }] });
  e.gas.ejecutar();
  assert.equal(e.llamadas[0].cuerpo[0].merchant, "RESTAURANTE EJEMPLO");
});

test("un aviso ilegible envía solo ID, fecha y asunto", () => {
  const e = entorno({ mensajes: [mensaje("raro", T0 - HORA, DESCONOCIDO, "Asunto X")] });
  e.gas.ejecutar();
  assert.equal(e.llamadas[0].ruta, "/ingest/no-leidos");
  assert.deepStrictEqual(e.llamadas[0].cuerpo, [{ id: "raro", fecha: "2026-05-18T11:00:00.000Z", asunto: "Asunto X" }]);
});

test("la marca es la hora de inicio, tomada antes de buscar", () => {
  const e = entorno({ mensajes: [mensaje("m1")] });
  e.duracionBusqueda = 60000;
  e.gas.ejecutar();
  assert.equal(e.marca(), new Date(T0).toISOString());
});

test("varios días sin compras nuevas: ninguna llamada después de la primera", () => {
  const e = entorno({ mensajes: [mensaje("m1"), mensaje("raro", T0 - HORA, DESCONOCIDO)] });
  for (let h = 0; h <= 24 * 6; h += 6) {
    e.ahora = T0 + h * HORA;
    e.gas.ejecutar();
  }
  assert.equal(e.llamadas.length, 2);
  assert.equal(e.marca(), new Date(T0 + 6 * DIA).toISOString());
});

test("la búsqueda empieza un día antes de la marca, en segundos epoch", () => {
  const e = entorno();
  e.gas.ejecutar();
  e.ahora = T0 + HORA;
  e.gas.ejecutar();
  assert.equal(e.consultas[1], `from:notificacion_pa@pa.bac.net subject:"Transaccion Realizada" after:${(T0 - DIA) / 1000}`);
});

test("importarDesde usa la medianoche de Panamá y avanza la marca", () => {
  const e = entorno({ mensajes: [mensaje("viejo", Date.parse("2026-04-02T00:00:00Z"))] });
  e.gas.importarDesde("2026-04-01");
  assert.match(e.consultas[0], new RegExp(`after:${Date.parse("2026-04-01T05:00:00Z") / 1000}$`));
  assert.deepStrictEqual(e.enviados("/ingest/bac"), [["viejo"]]);
  assert.equal(e.marca(), new Date(T0).toISOString());
});

test("importarDesde posterior a la marca no la mueve", () => {
  const e = entorno();
  const vieja = "2026-05-01T00:00:00.000Z";
  e.props.set("controlalo.ultimaFechaProcesada", vieja);
  e.gas.importarDesde("2026-05-10");
  assert.equal(e.marca(), vieja);
});

test("un fallo en el segundo lote no avanza la marca y solo se reenvía lo que faltó", () => {
  const e = entorno({ mensajes: muchos(51) });
  let n = 0;
  const ok = e.responder;
  e.responder = (ruta, cuerpo) => (++n === 2 ? { codigo: 500, texto: "" } : ok(ruta, cuerpo));
  assert.throws(() => e.gas.ejecutar(), /500/);
  assert.equal(e.marca(), null);
  e.gas.ejecutar();
  assert.deepStrictEqual(e.llamadas.map((l) => l.cuerpo.length), [50, 1, 1]);
  assert.notEqual(e.marca(), null);
});

for (const [mala, buena] of [["/ingest/no-leidos", "/ingest/bac"], ["/ingest/bac", "/ingest/no-leidos"]]) {
  test(`si falla ${mala}, igual se envía ${buena} y la marca no avanza`, () => {
    const e = entorno({ mensajes: [mensaje("m1"), mensaje("raro", T0 - HORA, DESCONOCIDO)], responder: falla(mala) });
    assert.throws(() => e.gas.ejecutar(), /500/);
    assert.equal(e.enviados(buena).length, 1);
    assert.equal(e.marca(), null);
  });
}

test("un 200 sin JSON o sin recibidos cuenta como fallo", () => {
  for (const texto of ["ok", "", "{}", "[]", '{"recibidos":"1"}']) {
    const e = entorno({ mensajes: [mensaje("m1")], responder: () => ({ codigo: 200, texto }) });
    assert.throws(() => e.gas.ejecutar(), /Respuesta inválida/, texto);
    assert.equal(e.marca(), null);
    assert.equal(e.props.get("controlalo.idsAceptados"), undefined);
  }
});

test("un rechazado cuenta aparte y no se reenvía", () => {
  const e = entorno({
    mensajes: [mensaje("m1")],
    responder: () => ({ codigo: 200, texto: '{"recibidos":0,"rechazados":[{}]}' }),
  });
  const { movimientos } = e.gas.ejecutar().resultado;
  assert.equal(movimientos.enviados, 0);
  assert.equal(movimientos.rechazados, 1);
  e.gas.ejecutar();
  assert.equal(e.llamadas.length, 1);
});

test("los IDs se guardan 3 días: a los 2 siguen, a los 4 se podan", () => {
  const e = entorno();
  const ejecutarEn = (dias, id) => {
    e.ahora = T0 + dias * DIA;
    e.mensajes = [mensaje(id, e.ahora - HORA)];
    e.gas.ejecutar();
  };
  ejecutarEn(0, "dia0");
  ejecutarEn(2, "dia2");
  ejecutarEn(4, "dia4");
  assert.deepStrictEqual(Object.keys(JSON.parse(e.props.get("controlalo.idsAceptados"))), ["dia2", "dia4"]);
});

test("más de 200 IDs caben en propiedades de 9 KB y al podar no quedan restos", () => {
  const e = entorno({ mensajes: muchos(450) });
  e.gas.ejecutar();
  const trozos = () => [...e.props].filter(([k, v]) => k.startsWith("controlalo.idsAceptados") && v);
  assert.ok(trozos().length > 1);
  e.gas.ejecutar();
  assert.equal(e.llamadas.length, 9);
  e.ahora = T0 + 4 * DIA;
  e.mensajes = [mensaje("nuevo", e.ahora - HORA)];
  e.gas.ejecutar();
  assert.equal(trozos().length, 1);
  assert.deepStrictEqual(Object.keys(JSON.parse(trozos()[0][1])), ["nuevo"]);
});

test("los logs nunca llevan cuerpo, comercio, ID, asunto, clave ni detalle de la API", () => {
  const prohibido = /RESTAURANTE|APELLIDO|8\.40|secretoId|AsuntoPrivado|clave-inventada|detalle-secreto|Detalles del/;
  const lista = () => [mensaje("secretoId1"), mensaje("secretoId2", T0 - HORA, DESCONOCIDO, "AsuntoPrivado")];
  const rechazo = () => ({ codigo: 200, texto: '{"recibidos":0,"rechazados":[{"motivo":"detalle-secreto"}]}' });
  for (const responder of [undefined, rechazo, falla("/ingest/bac")]) {
    const e = entorno({ mensajes: lista(), responder });
    let error = "";
    try { e.gas.ejecutar(); } catch (x) { error = x.message; }
    assert.doesNotMatch(e.logs.join("\n") + error, prohibido);
  }
});

test("instalar deja un único disparador cada 5 minutos", () => {
  const e = entorno();
  e.gas.instalar();
  e.gas.instalar();
  assert.deepStrictEqual(e.disparadores.map((d) => [d.getHandlerFunction(), d.minutos]), [["ejecutar", 5]]);
});

test("importarDesde recorre todas las páginas", () => {
  const e = entorno({ mensajes: muchos(250) });
  e.gas.importarDesde("2026-05-01");
  assert.equal(e.enviados("/ingest/bac").flat().length, 250);
  assert.equal(e.consultas.length, 3);
});

test("un corte a mitad conserva lo enviado y al repetir no se vuelve a descargar", () => {
  const e = entorno({ mensajes: muchos(150) });
  e.cortarEnPagina = true;
  assert.throws(() => e.gas.importarDesde("2026-05-01"), /corte/);
  assert.equal(e.enviados("/ingest/bac").flat().length, 100);
  assert.equal(e.marca(), null);
  e.cortarEnPagina = false;
  e.descargas = [];
  e.gas.importarDesde("2026-05-01");
  assert.equal(e.descargas.length, 50);
  assert.equal(e.enviados("/ingest/bac").flat().length, 150);
  assert.notEqual(e.marca(), null);
});

test("si falla el envío de una página, las demás se envían y la marca no avanza", () => {
  const e = entorno({ mensajes: muchos(150) });
  let n = 0;
  const ok = e.responder;
  e.responder = (ruta, cuerpo) => (++n === 1 ? { codigo: 500, texto: "" } : ok(ruta, cuerpo));
  assert.throws(() => e.gas.ejecutar(), /500/);
  assert.equal(e.enviados("/ingest/bac").at(-1).length, 50);
  assert.equal(e.marca(), null);
});

test("con otra ejecución en curso, ejecutar se omite e importarDesde falla", () => {
  const e = entorno({ mensajes: [mensaje("m1")] });
  e.ocupado = true;
  e.gas.ejecutar();
  assert.throws(() => e.gas.importarDesde("2026-05-01"), /otra ejecución/);
  assert.equal(e.consultas.length + e.llamadas.length, 0);
  assert.equal(e.liberados, 0);
});

test("el candado se libera aunque la ejecución falle", () => {
  const e = entorno({ mensajes: [mensaje("m1")], responder: falla("/ingest/bac") });
  assert.throws(() => e.gas.ejecutar());
  assert.throws(() => e.gas.importarDesde("2026-05-01"));
  assert.equal(e.liberados, 2);
});

test("importarDesdeFecha lee la propiedad y exige que sea una fecha válida", () => {
  const e = entorno({ mensajes: [mensaje("m1")] });
  assert.throws(() => e.gas.importarDesdeFecha(), /Fecha inválida/);
  e.props.set("CONTROLALO_IMPORTAR_DESDE", "2026-13-01");
  assert.throws(() => e.gas.importarDesdeFecha(), /Fecha inválida/);
  e.props.set("CONTROLALO_IMPORTAR_DESDE", "2026-05-01");
  e.gas.importarDesdeFecha();
  assert.match(e.consultas[0], new RegExp(`after:${Date.parse("2026-05-01T05:00:00Z") / 1000}$`));
  assert.equal(e.llamadas.length, 1);
});

test("capturarUltimoEjemplo toma el aviso más reciente", () => {
  const e = entorno({ mensajes: [mensaje("viejo", T0 - DIA, "Estimado/a: A B"), mensaje("nuevo", T0, COMPRA)] });
  assert.match(e.gas.capturarUltimoEjemplo(), /USD 8\.40/);
  assert.throws(() => entorno().gas.capturarUltimoEjemplo(), /No hay avisos/);
});

// Datos inventados. Cada caso lleva una sola posible fuga en un texto por lo demás limpio.
const ID = "19abc0ffee1234de";
const NOMBRE = "ZUTANA PERENCEJA";
const RESTO = "Detalles del movimiento:\nRESTAURANTE EJEMPLO\nUSD 8.40\nUSD 1234.50\n2026/03/10-13:20:05";
const capturar = (texto) => {
  const e = entorno({ mensajes: [mensaje(ID, T0, texto)] });
  return { e, correr: () => e.gas.capturarEjemplo(ID) };
};

const RESTO_TAPADO = RESTO.replace("RESTAURANTE EJEMPLO", "XXXXXXXXXXX XXXXXXX");

const fugas = [
  ["saludo sin espacio", `Estimado/a:${NOMBRE}\nGracias, Perenceja`, /zutana|perenceja/i],
  ["saludo con espacio antes de los dos puntos", `Estimado/a : ${NOMBRE}\nGracias, Zutana`, /zutana|perenceja/i],
  ["saludo sin dos puntos", `Estimada ${NOMBRE}\nGracias, Perenceja`, /zutana|perenceja/i],
  ["saludo con asteriscos", `*Estimado/a:* ${NOMBRE}\nGracias, Perenceja`, /zutana|perenceja/i],
  ["apellido, nombre", "Estimado/a: PERENCEJA, ZUTANA\nGracias, Zutana", /zutana|perenceja/i],
  ["nombre con y sin acento", "Estimado/a: ZUTANÁ PÉREZ\nTitular: Zutana Perez", /zutan|p[eé]rez/i],
  ["apellido de dos letras", "Estimado/a: ZUTANA LI\nSr. Li", /zutana|\bli\b/i],
  ["terminada en entre asteriscos", `Estimado/a: ${NOMBRE}\nterminada en *9876*`, /9876/],
  ["tarjeta en grupos de 4", `Estimado/a: ${NOMBRE}\nTarjeta 1234 5678 9012 3456`, /1234 |5678|9012|3456/],
  ["tarjeta tras un código de moneda", `Estimado/a: ${NOMBRE}\nREF 9876`, /9876/],
  ["ID dentro de una URL", `Estimado/a: ${NOMBRE}\n<https://correo.ejemplo.test/ver?m=${ID}&c=abc>`, /19abc|ejemplo\.test/],
  ["ID suelto", `Estimado/a: ${NOMBRE}\nReferencia ${ID}`, /19abc|ffee/],
  ["correo", `Estimado/a: ${NOMBRE}\nalguien@ejemplo.test`, /alguien/],
  ["sin saludo", `Hola\nTitular: ${NOMBRE}`, /zutana|perenceja/i],
  ["saludo sin nombre en su línea", `Estimado/a:\n\n${NOMBRE}`, /zutana|perenceja/i],
  ["saludo genérico", `Estimado cliente:\nTitular: ${NOMBRE}`, /zutana|perenceja/i],
  ["saludo en plural", `Estimados señores\nTitular: ${NOMBRE}`, /zutana|perenceja/i],
  ["frase tras saludo genérico", `Estimado cliente, se acaba de realizar una compra\nTitular: ${NOMBRE}`, /zutana|perenceja/i],
  ["frase tras saludo vacío", `Estimado/a, su compra fue aprobada\nTitular: ${NOMBRE}`, /zutana|perenceja/i],
  ["saludo genérico con marca", `Estimado Cliente BAC\nTitular: ${NOMBRE}`, /zutana|perenceja/i],
  ["Cuentahabiente BAC", `Estimado Cuentahabiente BAC\nTitular: ${NOMBRE}`, /zutana|perenceja/i],
  ["Tarjeta Habiente", `Estimado Tarjeta Habiente\nTitular: ${NOMBRE}`, /zutana|perenceja/i],
  ["Señor Titular", `Estimado Señor Titular\n${NOMBRE}`, /zutana|perenceja/i],
  ["apellido en la línea siguiente", `Estimado/a: ${NOMBRE}\nMENGANEZ`, /zutana|perenceja|menganez/i],
  ["correo con acentos", "zutaná.pérez@ejemplo.test", /zutan|p[eé]rez|ejemplo\./i],
  ["dígitos separados", "Tarjeta 9 8 7 6", /9 8 7 6/],
  ["nombres pegados", "Estimado/aZUTANA\nPERENCEJAInternet", /zutana|perenceja/i],
];

for (const [caso, texto, fuga] of fugas) {
  test(`capturarEjemplo no filtra: ${caso}`, () => {
    const entrada = `${texto}\n${RESTO}`;
    const { e, correr } = capturar(entrada);
    const salida = correr();
    assert.deepStrictEqual(e.logs, [salida]);
    assert.doesNotMatch(salida, fuga);
    assert.ok(salida.endsWith(RESTO_TAPADO), salida);
    assert.equal(salida.length, entrada.normalize("NFC").length);
  });
}

test("capturarEjemplo conserva la plantilla del Apéndice A y tapa el resto", () => {
  const esperado = COMPRA
    .replace("NOMBRE APELLIDO EJEMPLO", "XXXXXX XXXXXXXX XXXXXXX")
    .replace("1234", "9999")
    .replace("RESTAURANTE EJEMPLO", "XXXXXXXXXXX XXXXXXX")
    .replace("2026 ©", "9999 ©");
  assert.equal(capturar(COMPRA).correr(), esperado);
});

test("capturarEjemplo termina rápido con muchos guiones bajos", () => {
  const inicio = Date.now();
  capturar(`${"_".repeat(40)}x`).correr();
  assert.ok(Date.now() - inicio < 1000);
});

// Salida exacta: cada caso falla si se afloja una de las reglas de la lista de permitidos.
const tapados = [
  ["etiqueta junto al nombre", "Estimado/a: Zutana Monto", "Estimado/a: XXXXXX XXXXX"],
  ["etiqueta dentro de un correo", "Monto@ejemplo.test", "XXXXX@XXXXXXX.XXXX"],
  ["comercio con una palabra de la plantilla", "Internet Cafe Zutana", "XXXXXXXX XXXX XXXXXX"],
  ["marca de tarjeta suelta", "Zutana MASTERCARD", "XXXXXX XXXXXXXXXX"],
  ["distingue mayúsculas", "ZUTANA MONTO\nMONTO\nbac international bank", "XXXXXX XXXXX\nXXXXX\nXXX XXXXXXXXXXXXX XXXX"],
  ["monto solo en su línea entera", "Ref USD 9876\nUSD 9876 ref", "XXX XXX 9999\nXXX 9999 XXX"],
  [
    "límites de palabra",
    "Estimado/aZUTANA\nXBAC INTERNATIONAL BANK\n12026/03/10-13:20:05",
    "XXXXXXXX/XXXXXXX\nXXXX XXXXXXXXXXXXX XXXX\n99999/99/99-99:99:99",
  ],
];

for (const [caso, texto, esperado] of tapados) {
  test(`capturarEjemplo tapa: ${caso}`, () => {
    assert.equal(capturar(texto).correr(), esperado);
  });
}
