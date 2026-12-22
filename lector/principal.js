function crearPrincipal(deps) {
  const gmail = deps.gmail;
  const envio = deps.envio;
  const leerAviso = deps.leerAvisoBac;
  const reloj = deps.reloj || (() => new Date());
  const logger = deps.logger;

  function ahora() {
    const valor = reloj();
    return valor instanceof Date ? valor : new Date(valor);
  }

  function fechaUnDiaAntes(iso) {
    const d = new Date(iso);
    d.setUTCDate(d.getUTCDate() - 1);
    return d;
  }

  function normalizarFechaEntrada(valor) {
    if (valor instanceof Date) return valor;
    if (typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
      return new Date(`${valor}T00:00:00-05:00`); // medianoche en America/Panama
    }
    const d = new Date(valor);
    if (Number.isNaN(d.getTime())) throw new Error("Fecha inválida");
    return d;
  }

  function construirConsulta(desde) {
    const segundos = Math.floor(desde.getTime() / 1000);
    return `from:notificacion_pa@pa.bac.net subject:"Transaccion Realizada" after:${segundos}`;
  }

  function convertirMensaje(mensaje) {
    const datos = gmail.leerMensaje(mensaje);
    const recibido = datos.fecha ? new Date(datos.fecha).toISOString() : ahora().toISOString();
    const textoPlano = datos.textoPlano || "";
    const leido = leerAviso(textoPlano);
    if (!leido) {
      return {
        tipo: "noLeido",
        valor: {
          id: datos.id,
          fecha: recibido,
          asunto: datos.asunto || "",
        },
      };
    }
    return {
      tipo: "movimiento",
      valor: {
        messageId: datos.id,
        receivedAt: recibido,
        merchant: leido.merchant,
        amount: leido.amount,
        currency: leido.currency,
        cardLast4: leido.cardLast4,
        purchaseType: leido.purchaseType,
        status: leido.status,
        bankTimeText: leido.bankTimeText,
      },
    };
  }

  function procesarConsulta(desde, marcaInicio) {
    const consulta = construirConsulta(desde);
    const mensajes = gmail.listarMensajes(consulta);
    const movimientos = [];
    const noLeidos = [];

    for (const mensaje of mensajes) {
      const convertido = convertirMensaje(mensaje);
      if (convertido.tipo === "movimiento") movimientos.push(convertido.valor);
      else noLeidos.push(convertido.valor);
    }

    const resultado = envio.procesarLote({ movimientos, noLeidos, marcaProcesadaHasta: marcaInicio });
    logger.info(`Controlalo: ${movimientos.length} movimientos, ${noLeidos.length} no leídos.`);
    return { consulta, movimientos, noLeidos, resultado, marcaProcesadaHasta: marcaInicio };
  }

  function importarDesde(fecha) {
    const marcaInicio = ahora().toISOString();
    const desde = normalizarFechaEntrada(fecha);
    // No saltarse lo pendiente: si la importación empieza después de la marca, la marca no se mueve.
    const ultima = envio.obtenerUltimaFechaProcesada();
    return procesarConsulta(desde, !ultima || desde <= new Date(ultima) ? marcaInicio : null);
  }

  function ejecutar() {
    const marcaInicio = ahora();
    const ultima = envio.obtenerUltimaFechaProcesada();
    const desde = ultima ? fechaUnDiaAntes(ultima) : new Date(marcaInicio.getTime() - 2 * 24 * 60 * 60 * 1000);
    return procesarConsulta(desde, marcaInicio.toISOString());
  }

  function instalar() {
    for (const t of ScriptApp.getProjectTriggers()) {
      if (t.getHandlerFunction() === "ejecutar") ScriptApp.deleteTrigger(t);
    }
    ScriptApp.newTrigger("ejecutar").timeBased().everyMinutes(5).create();
    logger.info("Disparador instalado cada 5 minutos.");
  }

  function anonimizarTexto(texto) {
    let limpio = String(texto || "");
    const saludo = limpio.match(/(?:Estimado(?:\/a|\(a\))?:?|Hola)\s+([^\n\r,:]+)/i);
    if (saludo) {
      const nombre = saludo[1].trim();
      for (const parte of [nombre, ...nombre.split(/\s+/).filter((p) => p.length > 2)]) {
        const escapada = parte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
        limpio = limpio.replace(new RegExp(`(?<!\\p{L})${escapada}(?!\\p{L})`, "giu"), "[REDACTADO]");
      }
    }
    return limpio
      .replace(/(terminada\s+en\s*:?\s*)\d{4}/gi, "$1XXXX")
      .replace(/((?:[*•]|x){2,}[\s-]*)\d{4}/gi, "$1XXXX")
      .replace(/\d{6,}/g, "XXXXXX")
      .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[CORREO]");
  }

  // Registra el cuerpo anonimizado para verificar el formato real de getPlainBody (13.2 T2).
  function capturarEjemplo(idMensaje) {
    if (!idMensaje) throw new Error("Falta idMensaje");
    const texto = anonimizarTexto(gmail.leerMensaje({ id: idMensaje }).textoPlano);
    logger.info(texto);
    return texto;
  }

  return { importarDesde, ejecutar, instalar, capturarEjemplo };
}

// El servicio avanzado de Gmail puede entregar body.data ya decodificado (bytes) o en base64url.
function decodificarCuerpo(datos) {
  const bytes = typeof datos === "string" ? Utilities.base64DecodeWebSafe(datos) : datos;
  return Utilities.newBlob(bytes).getDataAsString("UTF-8");
}

function extraerTextoPlano(payload) {
  if (!payload) return "";
  if (payload.mimeType === "text/plain" && payload.body && payload.body.data) {
    return decodificarCuerpo(payload.body.data);
  }
  const partes = payload.parts || [];
  for (const parte of partes) {
    const texto = extraerTextoPlano(parte);
    if (texto) return texto;
  }
  if (payload.body && payload.body.data) return decodificarCuerpo(payload.body.data);
  return "";
}

function crearGmailAvanzado() {
  function listarMensajes(consulta) {
    const mensajes = [];
    let pageToken = null;
    do {
      const respuesta = Gmail.Users.Messages.list("me", {
        q: consulta,
        maxResults: 100,
        pageToken: pageToken || undefined,
        includeSpamTrash: false,
      });
      const items = (respuesta && respuesta.messages) || [];
      for (const item of items) mensajes.push(item);
      pageToken = respuesta && respuesta.nextPageToken;
    } while (pageToken);
    return mensajes;
  }

  function leerMensaje(item) {
    const mensaje = Gmail.Users.Messages.get("me", item.id, { format: "full" });
    const cabeceras = ((mensaje.payload && mensaje.payload.headers) || []).reduce((acc, h) => {
      acc[String(h.name || "").toLowerCase()] = h.value || "";
      return acc;
    }, {});
    const internalDate = mensaje.internalDate ? Number(mensaje.internalDate) : Date.now();
    return {
      id: mensaje.id,
      fecha: new Date(internalDate).toISOString(),
      asunto: cabeceras.subject || "",
      textoPlano: extraerTextoPlano(mensaje.payload),
    };
  }

  return { listarMensajes, leerMensaje };
}

function crearPropiedadesAppsScript() {
  const props = PropertiesService.getScriptProperties();
  return {
    obtener(clave) {
      return props.getProperty(clave);
    },
    guardar(clave, valor) {
      props.setProperty(clave, valor);
    },
  };
}

function crearPrincipalAppsScript() {
  const envio = crearEnvio({
    fetch: UrlFetchApp.fetch.bind(UrlFetchApp),
    propiedades: crearPropiedadesAppsScript(),
    reloj: () => new Date(),
    logger: console,
  });
  return crearPrincipal({
    gmail: crearGmailAvanzado(),
    envio,
    leerAvisoBac,
    reloj: () => new Date(),
    logger: console,
  });
}

function ejecutar() {
  return crearPrincipalAppsScript().ejecutar();
}

function importarDesde(fecha) {
  return crearPrincipalAppsScript().importarDesde(fecha);
}

function instalar() {
  return crearPrincipalAppsScript().instalar();
}

function capturarEjemplo(idMensaje) {
  return crearPrincipalAppsScript().capturarEjemplo(idMensaje);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { crearPrincipal };
}
