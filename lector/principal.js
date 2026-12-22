const PARTICULAS = new Set(["de", "del", "la", "las", "los", "da", "das", "do", "dos", "y"]);
const GENERICOS = new Set(["cliente", "usuario", "usuaria", "tarjetahabiente", "asociado", "asociada", "estimado", "estimada"]);
const ACENTOS = { a: "aáàäâ", e: "eéèëê", i: "iíìïî", o: "oóòöô", u: "uúùüû", n: "nñ" };

// Falla CERRADO: si no puede saber cuál es el nombre, no devuelve nada que registrar.
function anonimizarTexto(texto, idMensaje) {
  let limpio = String(texto || "").normalize("NFC");
  const saludo = limpio.match(/^[^\S\n]*(?:[*_>]+[^\S\n]*)*Estimad(?:o\/a|a\/o|o\(a\)|o|a)(?!\p{L})(?:[^\S\n]|[*_:])*([^\n]*)/imu);
  const nombre = saludo ? saludo[1].replace(/[*_\s,:.!]+$/, "") : "";
  const todas = nombre.match(/[\p{L}\p{M}]+/gu) || [];
  const palabras = todas.filter((p) => p.length > 1 && !PARTICULAS.has(p.toLowerCase()));
  // Solo se acepta lo que tiene forma de nombre: una frase tras el saludo dejaría el nombre real sin tapar.
  const esNombre = /^[\p{L}\p{M} ,.'’-]+$/u.test(nombre)
    && !todas.some((p) => GENERICOS.has(p.toLowerCase()))
    && palabras.every((p) => /^\p{Lu}/u.test(p))
    && palabras.length >= 2 && palabras.length <= 6;
  if (!esNombre) throw new Error("No se reconoce el saludo con el nombre; no se registra el texto.");

  limpio = limpio.replace(/(?:https?:\/\/|www\.)\S+/gi, "[URL]");
  if (idMensaje) limpio = limpio.split(idMensaje).join("[ID]");
  limpio = limpio.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[CORREO]").split(nombre).join("[REDACTADO]");
  for (const palabra of palabras) {
    const sinAcentos = palabra.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    const patron = [...sinAcentos].map((c) => (ACENTOS[c] ? `[${ACENTOS[c]}]` : c)).join("");
    limpio = limpio.replace(new RegExp(`(?<!\\p{L})${patron}(?!\\p{L})`, "giu"), "[REDACTADO]");
  }
  // Solo sobreviven la fecha del banco y un monto que ocupe su línea entera.
  return limpio.replace(
    /(\d{4}\/\d{2}\/\d{2}-\d{2}:\d{2}:\d{2}|^[^\S\n]*(?:USD|CRC|EUR|PAB)[^\S\n]*(?:\d{1,3}(?:,\d{3})+|\d{1,7})(?:\.\d{1,2})?[^\S\n]*$)|\d{4,}/gm,
    (_todo, permitido) => permitido || "XXXX",
  );
}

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
    const soloDia = typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor);
    const d = new Date(soloDia ? `${valor}T00:00:00-05:00` : valor || NaN); // medianoche en America/Panama
    if (Number.isNaN(d.getTime())) throw new Error("Fecha inválida");
    return d;
  }

  function construirConsulta(desde) {
    const base = 'from:notificacion_pa@pa.bac.net subject:"Transaccion Realizada"';
    return desde ? `${base} after:${Math.floor(desde.getTime() / 1000)}` : base;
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

  // Página a página: lo ya enviado queda guardado aunque Apps Script corte por tiempo.
  function procesarConsulta(desde, marcaInicio) {
    const consulta = construirConsulta(desde);
    const resultado = {
      llamadoApi: false,
      movimientos: { enviados: 0, rechazados: 0 },
      noLeidos: { enviados: 0, rechazados: 0 },
    };
    const errores = [];
    let pagina = null;
    do {
      const { mensajes, siguiente } = gmail.listarMensajes(consulta, pagina);
      const vigentes = envio.idsVigentes(ahora());
      const movimientos = [];
      const noLeidos = [];
      // Los ya aceptados ni se descargan: así una importación repetida avanza.
      for (const mensaje of mensajes.filter((m) => !(m.id in vigentes))) {
        const convertido = convertirMensaje(mensaje);
        if (convertido.tipo === "movimiento") movimientos.push(convertido.valor);
        else noLeidos.push(convertido.valor);
      }
      try {
        const parcial = envio.procesarLote({ movimientos, noLeidos, marcaProcesadaHasta: null });
        resultado.llamadoApi = resultado.llamadoApi || parcial.llamadoApi;
        for (const tipo of ["movimientos", "noLeidos"]) {
          resultado[tipo].enviados += parcial[tipo].enviados;
          resultado[tipo].rechazados += parcial[tipo].rechazados;
        }
      } catch (error) {
        errores.push(error.message);
      }
      pagina = siguiente;
    } while (pagina);
    if (errores.length > 0) throw new Error(errores.join(" | "));

    if (marcaInicio) envio.guardarUltimaFechaProcesada(marcaInicio);
    if (!resultado.llamadoApi) logger.info("No hay IDs nuevos; no se llama a la API.");
    logger.info(`Controlalo: ${resultado.movimientos.enviados} movimientos, ${resultado.noLeidos.enviados} no leídos.`);
    return { consulta, resultado, marcaProcesadaHasta: marcaInicio };
  }

  function importarDesde(fecha) {
    const marcaInicio = ahora().toISOString();
    const desde = normalizarFechaEntrada(fecha);
    // No saltarse lo pendiente: si la importación empieza después de la marca, la marca no se mueve.
    const ultima = envio.obtenerUltimaFechaProcesada();
    const salida = procesarConsulta(desde, !ultima || desde <= new Date(ultima) ? marcaInicio : null);
    logger.info("Importación completa.");
    return salida;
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

  // Registra el cuerpo anonimizado para verificar el formato real de getPlainBody (13.2 T2).
  function capturarEjemplo(idMensaje) {
    if (!idMensaje) throw new Error("Falta idMensaje");
    const texto = anonimizarTexto(gmail.leerMensaje({ id: idMensaje }).textoPlano, idMensaje);
    logger.info(texto);
    return texto;
  }

  function capturarUltimoEjemplo() {
    const [ultimo] = gmail.listarMensajes(construirConsulta(null), null).mensajes;
    if (!ultimo) throw new Error("No hay avisos del BAC en el correo");
    return capturarEjemplo(ultimo.id);
  }

  return { importarDesde, ejecutar, instalar, capturarEjemplo, capturarUltimoEjemplo };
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
  function listarMensajes(consulta, pagina) {
    const respuesta = Gmail.Users.Messages.list("me", {
      q: consulta,
      maxResults: 100,
      pageToken: pagina || undefined,
      includeSpamTrash: false,
    });
    return { mensajes: respuesta.messages || [], siguiente: respuesta.nextPageToken || null };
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

// Un solo proceso a la vez: el disparador no debe solaparse con una importación.
function ejecutar() {
  const candado = LockService.getScriptLock();
  if (!candado.tryLock(1000)) {
    console.info("Hay otra ejecución en curso; se omite esta.");
    return null;
  }
  try {
    return crearPrincipalAppsScript().ejecutar();
  } finally {
    candado.releaseLock();
  }
}

function importarDesde(fecha) {
  const candado = LockService.getScriptLock();
  if (!candado.tryLock(30000)) throw new Error("Hay otra ejecución en curso; inténtalo en unos minutos.");
  try {
    return crearPrincipalAppsScript().importarDesde(fecha);
  } finally {
    candado.releaseLock();
  }
}

// El editor de Apps Script no permite pasar argumentos: la fecha se lee de una propiedad.
function importarDesdeFecha() {
  return importarDesde(PropertiesService.getScriptProperties().getProperty("CONTROLALO_IMPORTAR_DESDE"));
}

function instalar() {
  return crearPrincipalAppsScript().instalar();
}

function capturarEjemplo(idMensaje) {
  return crearPrincipalAppsScript().capturarEjemplo(idMensaje);
}

function capturarUltimoEjemplo() {
  return crearPrincipalAppsScript().capturarUltimoEjemplo();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { crearPrincipal };
}
