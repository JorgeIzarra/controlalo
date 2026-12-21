const TAMANO_LOTE = 50;
const DIAS_IDS_RECIENTES = 3;
const CLAVE_IDS_ACEPTADOS = "controlalo.idsAceptados";
const CLAVE_ULTIMA_FECHA = "controlalo.ultimaFechaProcesada";

function crearEnvio(deps) {
  const fetchFn = deps.fetch;
  const propiedades = deps.propiedades;
  const reloj = deps.reloj || (() => new Date());
  const logger = deps.logger || { info() {}, warn() {}, error() {} };
  const tiempoMaximoMs = deps.tiempoMaximoMs || 20000;
  const baseUrl = () => String(propiedades.obtener("CONTROLALO_API_BASE_URL") || "").replace(/\/+$/, "");
  const claveIngesta = () => String(propiedades.obtener("CONTROLALO_INGEST_KEY") || "");

  function ahora() {
    const valor = reloj();
    return valor instanceof Date ? valor : new Date(valor);
  }

  function leerIdsAceptados() {
    const crudo = propiedades.obtener(CLAVE_IDS_ACEPTADOS);
    if (!crudo) return {};
    try {
      const parsed = JSON.parse(crudo);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      return parsed;
    } catch {
      return {};
    }
  }

  function guardarIdsAceptados(mapa) {
    propiedades.guardar(CLAVE_IDS_ACEPTADOS, JSON.stringify(mapa));
  }

  function podarIdsAceptados(mapa, referencia) {
    const limite = referencia.getTime() - DIAS_IDS_RECIENTES * 24 * 60 * 60 * 1000;
    const limpio = {};
    for (const [id, iso] of Object.entries(mapa)) {
      const t = Date.parse(iso);
      if (Number.isFinite(t) && t >= limite) limpio[id] = new Date(t).toISOString();
    }
    return limpio;
  }

  function registrarIdsAceptados(ids, referencia) {
    const mapa = podarIdsAceptados(leerIdsAceptados(), referencia);
    const marca = referencia.toISOString();
    for (const id of ids) mapa[id] = marca;
    guardarIdsAceptados(mapa);
    return mapa;
  }

  function fueAceptado(id, referencia) {
    const mapa = podarIdsAceptados(leerIdsAceptados(), referencia);
    return Object.prototype.hasOwnProperty.call(mapa, id);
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

  async function postJson(ruta, cuerpo) {
    const url = baseUrl() + ruta;
    const controlador = typeof AbortController !== "undefined" ? new AbortController() : null;
    let temporizador = null;
    const opciones = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Ingest-Key": claveIngesta(),
      },
      body: JSON.stringify(cuerpo),
    };
    if (controlador) {
      opciones.signal = controlador.signal;
      temporizador = setTimeout(() => controlador.abort(), tiempoMaximoMs);
    }
    try {
      const respuesta = await Promise.race([
        fetchFn(url, opciones),
        new Promise((_, rechazar) =>
          setTimeout(() => rechazar(new Error("Tiempo de espera agotado")), tiempoMaximoMs + 50)
        ),
      ]);
      if (!respuesta || typeof respuesta.ok !== "boolean") {
        throw new Error("Respuesta inválida de la API");
      }
      let datos = null;
      try {
        datos = await respuesta.json();
      } catch {
        datos = null;
      }
      if (!respuesta.ok) {
        const detalle = datos && datos.detail ? `: ${datos.detail}` : "";
        throw new Error(`API respondió ${respuesta.status}${detalle}`);
      }
      return datos || {};
    } finally {
      if (temporizador) clearTimeout(temporizador);
    }
  }

  async function enviarMovimientos(movimientos) {
    const referencia = ahora();
    const nuevos = movimientos.filter((m) => m && m.messageId && !fueAceptado(m.messageId, referencia));
    if (nuevos.length === 0) {
      return { enviados: 0, lotes: 0, omitidos: movimientos.length, idsAceptados: [] };
    }

    const lotes = partirEnLotes(nuevos, TAMANO_LOTE);
    const idsAceptados = [];
    for (const lote of lotes) {
      const resultado = await postJson("/ingest/bac", lote);
      const rechazados = new Set((resultado.rechazados || []).map((r) => r && r.messageId).filter(Boolean));
      for (const mov of lote) {
        if (!rechazados.has(mov.messageId)) idsAceptados.push(mov.messageId);
      }
      registrarIdsAceptados(
        lote.filter((m) => !rechazados.has(m.messageId)).map((m) => m.messageId),
        referencia
      );
    }

    return { enviados: nuevos.length, lotes: lotes.length, omitidos: movimientos.length - nuevos.length, idsAceptados };
  }

  async function enviarNoLeidos(avisos) {
    const referencia = ahora();
    const nuevos = avisos.filter((a) => a && a.id && !fueAceptado(a.id, referencia));
    if (nuevos.length === 0) {
      return { enviados: 0, lotes: 0, omitidos: avisos.length, idsAceptados: [] };
    }
    const carga = nuevos.map((a) => ({ id: a.id, fecha: a.fecha, asunto: a.asunto || "" }));
    const lotes = partirEnLotes(carga, TAMANO_LOTE);
    const idsAceptados = [];
    for (const lote of lotes) {
      await postJson("/ingest/no-leidos", lote);
      for (const aviso of lote) idsAceptados.push(aviso.id);
      registrarIdsAceptados(lote.map((a) => a.id), referencia);
    }
    return { enviados: nuevos.length, lotes: lotes.length, omitidos: avisos.length - nuevos.length, idsAceptados };
  }

  async function procesarLote({ movimientos, noLeidos, fechaProcesadaHasta }) {
    const referencia = ahora();
    const movs = Array.isArray(movimientos) ? movimientos : [];
    const avisos = Array.isArray(noLeidos) ? noLeidos : [];

    const hayMovsNuevos = movs.some((m) => m && m.messageId && !fueAceptado(m.messageId, referencia));
    const hayAvisosNuevos = avisos.some((a) => a && a.id && !fueAceptado(a.id, referencia));

    if (!hayMovsNuevos && !hayAvisosNuevos) {
      logger.info("No hay IDs nuevos; no se llama a la API.");
      if (fechaProcesadaHasta) guardarUltimaFechaProcesada(fechaProcesadaHasta);
      return { llamadoApi: false, movimientos: { enviados: 0, lotes: 0, omitidos: movs.length, idsAceptados: [] }, noLeidos: { enviados: 0, lotes: 0, omitidos: avisos.length, idsAceptados: [] } };
    }

    const resultadoNoLeidos = await enviarNoLeidos(avisos);
    const resultadoMovimientos = await enviarMovimientos(movs);

    if (fechaProcesadaHasta) guardarUltimaFechaProcesada(fechaProcesadaHasta);

    return { llamadoApi: true, movimientos: resultadoMovimientos, noLeidos: resultadoNoLeidos };
  }

  return {
    TAMANO_LOTE,
    DIAS_IDS_RECIENTES,
    obtenerUltimaFechaProcesada,
    guardarUltimaFechaProcesada,
    leerIdsAceptados,
    fueAceptado,
    registrarIdsAceptados,
    podarIdsAceptados,
    procesarLote,
    enviarMovimientos,
    enviarNoLeidos,
  };
}

module.exports = { crearEnvio, TAMANO_LOTE, CLAVE_IDS_ACEPTADOS, CLAVE_ULTIMA_FECHA };
