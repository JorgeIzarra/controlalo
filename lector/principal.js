const CONSULTA_BAC = 'from:notificacion_pa@pa.bac.net subject:"Transaccion Realizada" newer_than:2d';
const NOMBRE_DISPARADOR = "controlalo_cada5min";

function crearPrincipal(deps) {
  const gmail = deps.gmail;
  const envio = deps.envio;
  const leerAviso = deps.leerAvisoBac;
  const reloj = deps.reloj || (() => new Date());
  const logger = deps.logger || console;

  function ahora() {
    const valor = reloj();
    return valor instanceof Date ? valor : new Date(valor);
  }

  function formatearFechaParaBusqueda(fecha) {
    const d = fecha instanceof Date ? fecha : new Date(fecha);
    const anio = d.getUTCFullYear();
    const mes = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dia = String(d.getUTCDate()).padStart(2, "0");
    return `${anio}/${mes}/${dia}`;
  }

  function fechaUnDiaAntes(iso) {
    const d = new Date(iso);
    d.setUTCDate(d.getUTCDate() - 1);
    return d;
  }

  function normalizarFechaEntrada(valor) {
    if (valor instanceof Date) return valor;
    if (typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
      return new Date(`${valor}T00:00:00Z`);
    }
    const d = new Date(valor);
    if (Number.isNaN(d.getTime())) throw new Error("Fecha inválida");
    return d;
  }

  function obtenerMensajes(consulta) {
    if (gmail.listarMensajes) return gmail.listarMensajes(consulta);
    if (gmail.buscar) return gmail.buscar(consulta);
    throw new Error("No hay cliente de Gmail configurado");
  }

  function leerMensaje(mensaje) {
    if (gmail.leerMensaje) return gmail.leerMensaje(mensaje);
    return {
      id: mensaje.getId(),
      fecha: new Date(Number(mensaje.getDate ? mensaje.getDate().getTime() : mensaje.date)).toISOString(),
      asunto: mensaje.getSubject ? mensaje.getSubject() : mensaje.subject || "",
      textoPlano: mensaje.getPlainBody ? mensaje.getPlainBody() : mensaje.plainBody || "",
    };
  }

  function construirConsulta(desde) {
    const base = 'from:notificacion_pa@pa.bac.net subject:"Transaccion Realizada"';
    if (!desde) return `${base} newer_than:2d`;
    return `${base} after:${formatearFechaParaBusqueda(desde)}`;
  }

  function convertirMensaje(mensaje) {
    const datos = leerMensaje(mensaje);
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

  async function importarDesde(fecha) {
    const desde = normalizarFechaEntrada(fecha);
    const consulta = construirConsulta(desde);
    const mensajes = obtenerMensajes(consulta) || [];
    const movimientos = [];
    const noLeidos = [];
    let fechaMax = null;

    for (const mensaje of mensajes) {
      const convertido = convertirMensaje(mensaje);
      if (convertido.tipo === "movimiento") movimientos.push(convertido.valor);
      else noLeidos.push(convertido.valor);
      const fechaMensaje = convertido.valor.receivedAt || convertido.valor.fecha;
      if (fechaMensaje && (!fechaMax || fechaMensaje > fechaMax)) fechaMax = fechaMensaje;
    }

    const fechaProcesadaHasta = fechaMax || ahora().toISOString();
    const resultado = await envio.procesarLote({ movimientos, noLeidos, fechaProcesadaHasta });
    logger.info(`Controlalo: ${movimientos.length} movimientos, ${noLeidos.length} no leídos.`);
    return { consulta, movimientos, noLeidos, resultado };
  }

  async function ejecutar() {
    const ultima = envio.obtenerUltimaFechaProcesada ? envio.obtenerUltimaFechaProcesada() : null;
    const desde = ultima ? fechaUnDiaAntes(ultima) : null;
    return importarDesde(desde || new Date(ahora().getTime() - 2 * 24 * 60 * 60 * 1000));
  }

  function instalar() {
    const disparadores = (deps.disparadores && deps.disparadores.listar ? deps.disparadores.listar() : null) ||
      (globalThis.ScriptApp && ScriptApp.getProjectTriggers && ScriptApp.getProjectTriggers()) || [];
    const existentes = typeof disparadores.filter === "function"
      ? disparadores.filter((t) => t.getHandlerFunction && t.getHandlerFunction() === "ejecutar")
      : [];
    if (deps.disparadores && deps.disparadores.eliminar) {
      for (const t of existentes) deps.disparadores.eliminar(t);
    } else if (globalThis.ScriptApp && ScriptApp.deleteTrigger) {
      for (const t of existentes) ScriptApp.deleteTrigger(t);
    }

    if (deps.disparadores && deps.disparadores.crearMinutos) {
      deps.disparadores.crearMinutos("ejecutar", 5);
    } else {
      ScriptApp.newTrigger("ejecutar").timeBased().everyMinutes(5).create();
    }
    logger.info(`Disparador ${NOMBRE_DISPARADOR} instalado cada 5 minutos.`);
  }

  function anonimizarTexto(texto) {
    return String(texto || "")
      .replace(/(terminada en\s+)\d{4}/gi, "$1XXXX")
      .replace(/(Estimado\/a:\s*)(.+)/gi, "$1[REDACTADO]");
  }

  function capturarEjemplo(idMensaje) {
    if (!idMensaje) throw new Error("Falta idMensaje");
    const mensaje = gmail.obtenerMensaje ? gmail.obtenerMensaje(idMensaje) : null;
    if (!mensaje) throw new Error("No se encontró el mensaje");
    const datos = leerMensaje(mensaje);
    const ejemplo = {
      id: datos.id,
      fecha: datos.fecha,
      asunto: datos.asunto || "",
      textoPlanoAnonimizado: anonimizarTexto(datos.textoPlano || ""),
    };
    logger.info(JSON.stringify(ejemplo, null, 2));
    return ejemplo;
  }

  return {
    NOMBRE_DISPARADOR,
    CONSULTA_BAC,
    construirConsulta,
    anonimizarTexto,
    importarDesde,
    ejecutar,
    instalar,
    capturarEjemplo,
  };
}

function decodificarBase64Url(valor) {
  if (!valor) return "";
  const base64 = valor.replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Utilities.base64Decode(base64);
  return Utilities.newBlob(bytes).getDataAsString("UTF-8");
}

function extraerTextoPlano(payload) {
  if (!payload) return "";
  if (payload.mimeType === "text/plain" && payload.body && payload.body.data) {
    return decodificarBase64Url(payload.body.data);
  }
  const partes = payload.parts || [];
  for (const parte of partes) {
    const texto = extraerTextoPlano(parte);
    if (texto) return texto;
  }
  if (payload.body && payload.body.data) return decodificarBase64Url(payload.body.data);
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

  function obtenerMensaje(id) {
    return { id };
  }

  return { listarMensajes, leerMensaje, obtenerMensaje };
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
  module.exports = {
    crearPrincipal,
    crearGmailAvanzado,
    crearPropiedadesAppsScript,
    crearPrincipalAppsScript,
    ejecutar,
    importarDesde,
    instalar,
    capturarEjemplo,
    extraerTextoPlano,
    decodificarBase64Url,
  };
}
