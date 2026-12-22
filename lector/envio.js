const TAMANO_LOTE = 50;
const DIAS_IDS_RECIENTES = 3;
const PREFIJO_IDS_ACEPTADOS = "controlalo.idsAceptados";
const CLAVE_ULTIMA_FECHA = "controlalo.ultimaFechaProcesada";
const LIMITE_BYTES_PROPIEDAD = 9000;

function crearEnvio(deps) {
  const fetchFn = deps.fetch;
  const propiedades = deps.propiedades;
  const reloj = deps.reloj || (() => new Date());
  const logger = deps.logger || { info() {}, warn() {}, error() {} };
  const limiteBytesPropiedad = Number(deps.limiteBytesPropiedad) > 0 ? Number(deps.limiteBytesPropiedad) : LIMITE_BYTES_PROPIEDAD;
  const baseUrl = () => String(propiedades.obtener("CONTROLALO_API_BASE_URL") || "").replace(/\/+$/, "");
  const claveIngesta = () => String(propiedades.obtener("CONTROLALO_INGEST_KEY") || "");

  function ahora() {
    const valor = reloj();
    return valor instanceof Date ? valor : new Date(valor);
  }

  function normalizarMapaIds(valor) {
    if (!valor || typeof valor !== "object" || Array.isArray(valor)) return {};
    const limpio = {};
    for (const [id, iso] of Object.entries(valor)) {
      const t = Date.parse(iso);
      if (id && Number.isFinite(t)) limpio[id] = new Date(t).toISOString();
    }
    return limpio;
  }

  function claveIds(indice) {
    return indice === 0 ? PREFIJO_IDS_ACEPTADOS : `${PREFIJO_IDS_ACEPTADOS}.${indice}`;
  }

  function leerIdsAceptados() {
    let indice = 0;
    const combinado = {};
    while (true) {
      const crudo = propiedades.obtener(claveIds(indice));
      if (!crudo) {
        if (indice === 0) return {};
        break;
      }
      try {
        Object.assign(combinado, normalizarMapaIds(JSON.parse(crudo)));
      } catch {
        // se ignora una propiedad corrupta y se continúa
      }
      indice += 1;
      if (indice > 200) break;
    }
    return combinado;
  }

  function guardarIdsAceptados(mapa) {
    const limpio = normalizarMapaIds(mapa);
    const entradas = Object.entries(limpio).sort(([a], [b]) => a.localeCompare(b));
    const lotes = [];
    let actual = {};

    for (const [id, iso] of entradas) {
      const candidato = { ...actual, [id]: iso };
      const json = JSON.stringify(candidato);
      if (json.length <= limiteBytesPropiedad) {
        actual = candidato;
        continue;
      }
      if (Object.keys(actual).length > 0) {
        lotes.push(actual);
        actual = { [id]: iso };
        if (JSON.stringify(actual).length > limiteBytesPropiedad) {
          throw new Error("No se pudo guardar IDs aceptados: límite de propiedad insuficiente");
        }
      } else {
        throw new Error("No se pudo guardar IDs aceptados: entrada excede el límite");
      }
    }
    if (Object.keys(actual).length > 0 || lotes.length === 0) lotes.push(actual);

    let indice = 0;
    for (const lote of lotes) {
      propiedades.guardar(claveIds(indice), JSON.stringify(lote));
      indice += 1;
    }
    while (indice < 200) {
      const clave = claveIds(indice);
      const existente = propiedades.obtener(clave);
      if (existente == null || existente === "") break;
      propiedades.guardar(clave, "");
      indice += 1;
    }
  }

  function podarIdsAceptados(mapa, referencia) {
    const limite = referencia.getTime() - DIAS_IDS_RECIENTES * 24 * 60 * 60 * 1000;
    const limpio = {};
    for (const [id, iso] of Object.entries(normalizarMapaIds(mapa))) {
      const t = Date.parse(iso);
      if (Number.isFinite(t) && t >= limite) limpio[id] = new Date(t).toISOString();
    }
    return limpio;
  }

  function registrarIdsAceptados(ids, referencia) {
    const mapa = podarIdsAceptados(leerIdsAceptados(), referencia);
    const marca = referencia.toISOString();
    for (const id of ids) {
      if (id) mapa[id] = marca;
    }
    guardarIdsAceptados(mapa);
    return mapa;
  }

  function idsVigentes(referencia) {
    return podarIdsAceptados(leerIdsAceptados(), referencia);
  }

  function obtenerUltimaFechaProcesada() {
    const valor = propiedades.obtener(CLAVE_ULTIMA_FECHA);
    if (!valor) return null;
    const t = Date.parse(valor);
    return Number.isFinite(t) ? new Date(t).toISOString() : null;
  }

  function guardarUltimaFechaProcesada(iso) {
    propiedades.guardar(CLAVE_ULTIMA_FECHA, iso);
  }

  function partirEnLotes(items, tamano) {
    const lotes = [];
    for (let i = 0; i < items.length; i += tamano) lotes.push(items.slice(i, i + tamano));
    return lotes;
  }

  function postJson(ruta, cuerpo) {
    const url = baseUrl() + ruta;
    const respuesta = fetchFn(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(cuerpo),
      headers: {
        "X-Ingest-Key": claveIngesta(),
      },
      muteHttpExceptions: true,
    });
    if (!respuesta || typeof respuesta.getResponseCode !== "function") {
      throw new Error("Respuesta inválida de la API");
    }
    const codigo = Number(respuesta.getResponseCode());
    const texto = typeof respuesta.getContentText === "function" ? respuesta.getContentText() : "";
    let datos = null;
    if (texto) {
      try {
        datos = JSON.parse(texto);
      } catch {
        datos = null;
      }
    }
    if (codigo < 200 || codigo >= 300) {
      // Sin el cuerpo de la respuesta: este mensaje llega a los logs.
      throw new Error(`API respondió ${codigo} en ${ruta}`);
    }
    if (!datos || typeof datos.recibidos !== "number") {
      throw new Error("Respuesta inválida de la API");
    }
    return datos;
  }

  function enviar(ruta, items, campoId, referencia) {
    const vigentes = idsVigentes(referencia);
    const nuevos = items.filter((x) => x && x[campoId] && !(x[campoId] in vigentes));
    let rechazados = 0;
    const lotes = partirEnLotes(nuevos, TAMANO_LOTE);
    for (const lote of lotes) {
      const resultado = postJson(ruta, lote);
      // Los rechazados también quedan procesados: la API ya los registró como no leídos (9.4).
      registrarIdsAceptados(lote.map((x) => x[campoId]), referencia);
      if (Array.isArray(resultado.rechazados) && resultado.rechazados.length > 0) {
        rechazados += resultado.rechazados.length;
        logger.warn(`API rechazó ${resultado.rechazados.length} elementos del lote.`);
      }
    }
    return { enviados: nuevos.length - rechazados, rechazados, lotes: lotes.length, omitidos: items.length - nuevos.length };
  }

  function procesarLote({ movimientos, noLeidos, marcaProcesadaHasta }) {
    const referencia = ahora();
    const errores = [];
    const intentar = (ruta, items, campoId) => {
      try {
        return enviar(ruta, items, campoId, referencia);
      } catch (error) {
        errores.push(error.message || String(error));
        return null;
      }
    };

    const resultadoNoLeidos = intentar("/ingest/no-leidos", noLeidos || [], "id");
    const resultadoMovimientos = intentar("/ingest/bac", movimientos || [], "messageId");
    if (errores.length > 0) throw new Error(errores.join(" | "));

    if (marcaProcesadaHasta) guardarUltimaFechaProcesada(marcaProcesadaHasta);
    const llamadoApi = resultadoMovimientos.lotes + resultadoNoLeidos.lotes > 0;
    if (!llamadoApi) logger.info("No hay IDs nuevos; no se llama a la API.");
    return { llamadoApi, movimientos: resultadoMovimientos, noLeidos: resultadoNoLeidos };
  }

  return {
    obtenerUltimaFechaProcesada,
    guardarUltimaFechaProcesada,
    leerIdsAceptados,
    registrarIdsAceptados,
    idsVigentes,
    procesarLote,
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { crearEnvio };
}
