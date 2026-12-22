// Modo simulado: datos inventados, sin red ni backend.
import { diaPanama } from '../formato';
import { mesActual } from '../mes';
import { ErrorApi, type Api } from './cliente';
import type * as T from './tipos';

const mes = mesActual();
/** Hace `n` días, sin salir del mes actual. */
const fecha = (n: number) => {
  const hoy = Number(diaPanama(Date.now()).slice(8));
  return `${mes}-${String(Math.max(1, hoy - n)).padStart(2, '0')}T17:00:00Z`;
};

const categorias: T.Categoria[] = [
  { id: 1, nombre: 'Comida', icono: 'food', orden: 1, activa: true },
  { id: 2, nombre: 'Supermercado', icono: 'cart', orden: 2, activa: true },
  { id: 3, nombre: 'Transporte', icono: 'car', orden: 3, activa: true },
  { id: 4, nombre: 'Entretenimiento', icono: 'movie-open', orden: 4, activa: true },
  { id: 6, nombre: 'Servicios', icono: 'flash', orden: 6, activa: true },
  { id: 9, nombre: 'Otros', icono: 'dots-horizontal', orden: 9, activa: true },
  { id: 10, nombre: 'Sin categoría', icono: 'help-circle', orden: 10, activa: true },
];

const SIN_CATEGORIA = 10;

const base = {
  fuente: 'bac' as T.Movimiento['fuente'],
  moneda: 'USD',
  ultimos4: '0000' as string | null,
  tipoCompra: 'Internet' as string | null,
  estadoBanco: 'Aprobada' as string | null,
  textoFechaBanco: null,
  tipo: 'Gasto' as const,
  motivoExclusion: null as string | null,
  clasificacionManual: false,
  porRevisar: false,
  nota: null as string | null,
};
const manual = { ...base, fuente: 'manual' as const, ultimos4: null, tipoCompra: null, estadoBanco: null };

// En orden de fecha descendente, como los devuelve la API.
let movimientos: T.Movimiento[] = [
  { ...base, id: 1, fechaUtc: fecha(0), comercio: 'CAFETERIA FICTICIA', monto: 6.75, categoriaId: 1 },
  { ...base, id: 2, fechaUtc: fecha(0), comercio: 'TAXI EJEMPLO PENDING', monto: 4.1, categoriaId: 3, porRevisar: true },
  { ...manual, id: 3, fechaUtc: fecha(1), comercio: 'Frutas en la esquina', monto: 12, categoriaId: 9 },
  { ...base, id: 4, fechaUtc: fecha(1), comercio: 'SUPER EJEMPLO', monto: 96.45, categoriaId: 2 },
  { ...base, id: 5, fechaUtc: fecha(1), comercio: 'RECARGA EJEMPLO', monto: 50, categoriaId: null, tipo: 'Excluido', motivoExclusion: 'Compra de saldo' },
  { ...base, id: 6, fechaUtc: fecha(3), comercio: 'TEATRO FICTICIO', monto: 58, categoriaId: 4 },
  { ...base, id: 7, fechaUtc: fecha(3), comercio: 'RESTAURANTE EJEMPLO', monto: 28.4, categoriaId: 1 },
  { ...base, id: 8, fechaUtc: fecha(6), comercio: 'TIENDA INVENTADA', monto: 63.9, categoriaId: 10 },
  { ...base, id: 9, fechaUtc: fecha(8), comercio: 'CINE EJEMPLO', monto: 24, categoriaId: 4 },
  { ...base, id: 10, fechaUtc: fecha(10), comercio: 'MERCADO INVENTADO', monto: 148.3, categoriaId: 2 },
  { ...base, id: 11, fechaUtc: fecha(12), comercio: 'GASOLINERA DE PRUEBA', monto: 35, categoriaId: 3 },
  { ...base, id: 12, fechaUtc: fecha(15), comercio: 'INTERNET DE PRUEBA', monto: 45, categoriaId: 6 },
  { ...base, id: 13, fechaUtc: fecha(17), comercio: 'FONDA DE EJEMPLO', monto: 12.5, categoriaId: 1 },
];

const PRESUPUESTO = 900;
const LIMITES: Record<number, number> = { 1: 180, 2: 280, 3: 120, 4: 75 };

// Imita a la API solo para el modo simulado: los cálculos reales viven en C# (8.4).
function resumenDe(m: string): T.Resumen {
  const gastos = movimientos.filter((x) => x.fechaUtc.startsWith(m) && x.tipo === 'Gasto');
  const centavos = (n: number) => Math.round(n * 100) / 100;
  const suma = (lista: T.Movimiento[]) => centavos(lista.reduce((t, x) => t + x.monto, 0));
  const porcentaje = (g: number, l: number | null) => (l ? Math.trunc((g * 10_000) / l) / 100 : null);
  const gastado = suma(gastos);
  const hoy = diaPanama(Date.now());
  const diasDelMes = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).getUTCDate();
  const dias = m < hoy.slice(0, 7) ? diasDelMes : m > hoy.slice(0, 7) ? 0 : Number(hoy.slice(8));
  const cats = categorias
    .map((c) => {
      const total = suma(gastos.filter((x) => x.categoriaId === c.id));
      const limite = LIMITES[c.id] ?? null;
      return { categoriaId: c.id, nombre: c.nombre, icono: c.icono, gastado: total, limite, porcentajeUsado: porcentaje(total, limite) };
    })
    .filter((c) => c.gastado > 0 || c.limite !== null);
  const nivel = (g: number, l: number | null) => (l === null || g <= 0 ? null : g >= l ? 100 : g >= l * 0.8 ? 80 : null);
  const alertas = [{ categoriaId: null, gastado, limite: PRESUPUESTO }, ...cats].flatMap((c): T.Alerta[] => {
    const n = nivel(c.gastado, c.limite);
    return n ? [{ nivel: n, categoriaId: c.categoriaId }] : [];
  });
  return {
    mes: m,
    presupuesto: PRESUPUESTO,
    gastado,
    restante: centavos(PRESUPUESTO - gastado),
    porcentajeUsado: porcentaje(gastado, PRESUPUESTO),
    promedioDiario: dias ? centavos(gastado / dias) : null,
    proyeccion: dias ? centavos((gastado * diasDelMes) / dias) : null,
    categorias: cats,
    alertas,
    porRevisar: gastos.filter((x) => x.porRevisar).length,
    avisosNoLeidos: avisos.filter((a) => !a.resuelto).length,
  };
}

const reglas: T.Regla[] = [
  { id: 1, patron: 'RESTAURANTE', tipoCoincidencia: 'Contiene', accion: 'Categoria', categoriaId: 1, motivoExclusion: null },
];

const avisos: T.Aviso[] = [
  { id: 1, fechaUtc: fecha(2), asunto: 'Aviso de ejemplo ilegible', motivo: 'FormatoDesconocido', resuelto: false },
];

const siguienteId = (lista: { id: number }[]) => Math.max(0, ...lista.map((x) => x.id)) + 1;

function buscar<E extends { id: number }>(lista: E[], id: number): E {
  const e = lista.find((x) => x.id === id);
  if (!e) throw new ErrorApi(404, 'No existe.');
  return e;
}

function editar(id: number, cambio: T.CambioMovimiento) {
  const m = Object.assign(buscar(movimientos, id), cambio);
  if (m.tipo === 'Gasto') {
    m.categoriaId ??= SIN_CATEGORIA;
    m.motivoExclusion = null;
  }
  return m;
}

const quitar = <E extends { id: number }>(lista: E[], id: number) => lista.splice(lista.indexOf(buscar(lista, id)), 1);

export const apiSimulada: Api = {
  salud: async () => {},
  yo: async () => ({ sub: 'simulado' }),
  resumen: async (m) => resumenDe(m),

  movimientos: async ({ mes: m, categoriaId, tipo, q, pagina = 1, tamano = 50 } = {}) => {
    const todos = movimientos.filter(
      (x) =>
        (!m || x.fechaUtc.startsWith(m)) &&
        (categoriaId === undefined || x.categoriaId === categoriaId) &&
        (!tipo || x.tipo === tipo) &&
        (!q || x.comercio.toLowerCase().includes(q.toLowerCase())),
    );
    return { elementos: todos.slice((pagina - 1) * tamano, pagina * tamano), total: todos.length, pagina, tamano };
  },
  crearMovimiento: async (nuevo) => {
    const m: T.Movimiento = {
      ...base,
      ...nuevo,
      categoriaId: nuevo.categoriaId ?? SIN_CATEGORIA,
      id: siguienteId(movimientos),
      fuente: 'manual',
      ultimos4: null,
      tipoCompra: null,
      estadoBanco: null,
    };
    movimientos = [...movimientos, m];
    return m;
  },
  editarMovimiento: async (id, { aplicarAlComercio, ...cambio }) => editar(id, cambio),
  editarMovimientos: async ({ ids, ...cambio }) => ids.forEach((id) => editar(id, cambio)),
  borrarMovimiento: async (id) => {
    if (buscar(movimientos, id).fuente !== 'manual') throw new ErrorApi(409, 'Solo se borran los movimientos manuales.');
    quitar(movimientos, id);
  },

  categorias: async () => [...categorias],
  crearCategoria: async (c) => {
    const nueva = { ...c, id: siguienteId(categorias), activa: true };
    categorias.push(nueva);
    return nueva;
  },
  editarCategoria: async (c) => Object.assign(buscar(categorias, c.id), c),
  borrarCategoria: async (id) => {
    buscar(categorias, id).activa = false;
  },

  presupuestos: async () => [
    { categoriaId: null, montoMensual: PRESUPUESTO, vigenteDesde: mes },
    ...Object.entries(LIMITES).map(([id, montoMensual]) => ({ categoriaId: Number(id), montoMensual, vigenteDesde: mes })),
  ],
  guardarPresupuesto: async () => {},

  reglas: async () => [...reglas],
  crearRegla: async ({ aplicarAExistentes, ...r }) => {
    const nueva = { ...r, id: siguienteId(reglas) };
    reglas.push(nueva);
    return nueva;
  },
  borrarRegla: async (id) => {
    quitar(reglas, id);
  },

  avisos: async () => [...avisos],
  resolverAviso: async (id) => {
    buscar(avisos, id).resuelto = true;
  },

  exportar: async (formato) =>
    formato === 'json'
      ? JSON.stringify(movimientos)
      : ['fecha,comercio,monto', ...movimientos.map((m) => `${m.fechaUtc},${m.comercio},${m.monto}`)].join('\n'),
};
