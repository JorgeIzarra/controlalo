function normalizarTexto(texto) {
  return String(texto || "")
    .replace(/&amp;/g, "&")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .trim();
}

function limpiarValor(valor) {
  return normalizarTexto(valor).replace(/\s+/g, " ").trim();
}

function lineasSignificativas(texto) {
  return normalizarTexto(texto)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

function extraerTarjeta(texto) {
  const match = texto.match(/terminada en\s+(\d{4})/i);
  return match ? match[1] : null;
}

const ETIQUETAS = new Set([
  "comercio",
  "monto",
  "fecha y hora",
  "tipo de compra",
  "estado",
  "detalles del movimiento:",
  "detalles del movimiento",
]);

function esPie(linea) {
  const l = linea.toLowerCase();
  return (
    l.startsWith("para más información") ||
    l.startsWith("para mas informacion") ||
    l.startsWith("todos los derechos") ||
    l === "[...]" ||
    l.startsWith("http://") ||
    l.startsWith("https://")
  );
}

function leerAvisoBac(textoPlano) {
  if (typeof textoPlano !== "string") return null;
  const texto = normalizarTexto(textoPlano);
  if (!/detalles del movimiento/i.test(texto)) return null;

  const cardLast4 = extraerTarjeta(texto);
  const lineas = lineasSignificativas(texto);
  const idxDetalles = lineas.findIndex((l) => /^detalles del movimiento:?$/i.test(l));
  if (idxDetalles === -1) return null;

  const despues = lineas.slice(idxDetalles + 1);
  const valores = [];
  for (const linea of despues) {
    const limpia = limpiarValor(linea);
    if (!limpia) continue;
    if (ETIQUETAS.has(limpia.toLowerCase())) continue;
    if (esPie(limpia)) break;
    valores.push(limpia);
  }

  // Esperado: merchant, amountLine, bankTimeText, purchaseType, status
  if (valores.length < 5) return null;

  const merchant = valores[0];
  const montoMatch = valores[1].match(/^([A-Z]{3})\s*([0-9][0-9,]*(?:\.[0-9]+)?)$/i);
  if (!montoMatch) return null;
  const currency = montoMatch[1].toUpperCase();
  const amount = Number(montoMatch[2].replace(/,/g, ""));
  if (!Number.isFinite(amount)) return null;

  const bankTimeText = (valores[2].match(/\d{4}\/\d{2}\/\d{2}-\d{2}:\d{2}:\d{2}/) || [null])[0];
  const purchaseType = valores[3] || null;

  // status puede ser la última o haber líneas extra; buscar Aprobada/Rechazada
  let status = null;
  for (let i = 4; i < valores.length; i++) {
    if (/^(aprobada|rechazada)$/i.test(valores[i])) {
      status = valores[i][0].toUpperCase() + valores[i].slice(1).toLowerCase();
      // si status no está en posición 4, lo que hay antes era parte de purchaseType
      if (i > 4) {
        const extra = valores.slice(4, i).join(" ").trim();
        // no debería pasar, pero por seguridad
        if (extra) {
          // purchaseType ya tomada como valores[3]
        }
      }
      break;
    }
  }
  // caso común: valores[4] es status
  if (!status && /^(aprobada|rechazada)$/i.test(valores[4])) {
    status = valores[4][0].toUpperCase() + valores[4].slice(1).toLowerCase();
  }

  if (!merchant || !bankTimeText || !purchaseType || !status || !cardLast4) return null;

  return {
    merchant,
    amount,
    currency,
    cardLast4,
    purchaseType,
    status,
    bankTimeText,
  };
}

module.exports = { leerAvisoBac };
