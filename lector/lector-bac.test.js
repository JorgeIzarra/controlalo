const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { leerAvisoBac } = require("./lector-bac.js");

const fixtures = path.join(__dirname, "fixtures", "bac");

function leerFixture(nombre) {
  return fs.readFileSync(path.join(fixtures, nombre), "utf8");
}

const casos = [
  {
    archivo: "compra-tarjeta-presente.txt",
    esperado: {
      merchant: "RESTAURANTE EJEMPLO",
      amount: 8.4,
      currency: "USD",
      cardLast4: "1234",
      purchaseType: "Tarjeta Presente",
      status: "Aprobada",
      bankTimeText: "2026/03/10-13:20:05",
    },
  },
  {
    archivo: "compra-internet-pendiente.txt",
    esperado: {
      merchant: "UBER * PENDING",
      amount: 4.1,
      currency: "USD",
      cardLast4: "1234",
      purchaseType: "Internet",
      status: "Aprobada",
      bankTimeText: "2026/03/31-23:15:40",
    },
  },
  {
    archivo: "compra-sin-decimales-ampersand.txt",
    esperado: {
      merchant: "CAFE & SNACKS EJEMPLO",
      amount: 1,
      currency: "USD",
      cardLast4: "1234",
      purchaseType: "Tarjeta Presente",
      status: "Aprobada",
      bankTimeText: "2026/03/12-08:05:10",
    },
  },
  {
    archivo: "compra-saldo-excluida.txt",
    esperado: {
      merchant: "CC BANCO GENERAL 4%",
      amount: 500,
      currency: "USD",
      cardLast4: "1234",
      purchaseType: "Internet",
      status: "Aprobada",
      bankTimeText: "2026/03/15-09:00:00",
    },
  },
  {
    archivo: "compra-rechazada.txt",
    esperado: {
      merchant: "TIENDA EJEMPLO",
      amount: 20,
      currency: "USD",
      cardLast4: "1234",
      purchaseType: "Internet",
      status: "Rechazada",
      bankTimeText: "2026/03/18-10:00:00",
    },
  },
  {
    archivo: "compra-otra-moneda.txt",
    esperado: {
      merchant: "TIENDA EXTERIOR EJEMPLO",
      amount: 15,
      currency: "EUR",
      cardLast4: "1234",
      purchaseType: "Internet",
      status: "Aprobada",
      bankTimeText: "2026/03/20-12:00:00",
    },
  },
  {
    archivo: "canje-cashback.txt",
    esperado: {
      merchant: "CASHBACK PANAMA",
      amount: 10,
      currency: "USD",
      cardLast4: "1234",
      purchaseType: "Internet",
      status: "Aprobada",
      bankTimeText: "2026/03/22-09:30:00",
    },
  },
];

for (const { archivo, esperado } of casos) {
  test(`lee ${archivo}`, () => {
    const resultado = leerAvisoBac(leerFixture(archivo));
    assert.deepStrictEqual(resultado, esperado);
  });
}

test("formato desconocido devuelve null", () => {
  const resultado = leerAvisoBac(leerFixture("formato-desconocido.txt"));
  assert.equal(resultado, null);
});

test("normaliza espacios, tabulaciones y entidades html", () => {
  const texto = [
    "Detalles del movimiento:",
    "Comercio\t  ",
    "Monto",
    "  CAFE &amp;  SNACKS\tEJEMPLO  ",
    "USD 1,234.50",
    "Fecha y hora",
    "2026/03/12-08:05:10",
    "Tipo de compra",
    "Estado",
    "Tarjeta   Presente",
    "Aprobada",
    "terminada en 9999",
  ].join("\n");
  assert.deepStrictEqual(leerAvisoBac(texto), {
    merchant: "CAFE & SNACKS EJEMPLO",
    amount: 1234.5,
    currency: "USD",
    cardLast4: "9999",
    purchaseType: "Tarjeta Presente",
    status: "Aprobada",
    bankTimeText: "2026/03/12-08:05:10",
  });
});

test("acepta cualquier texto de estado en su posición", () => {
  const texto = leerFixture("compra-rechazada.txt").replace("Rechazada", "Reversada por el banco");
  assert.equal(leerAvisoBac(texto).status, "Reversada por el banco");
});
