// Modo simulado: datos inventados, sin red ni backend. El resumen es fijo: los cálculos viven en C#.
import { mesActual } from '../mes';
import { ErrorApi, type Api } from './cliente';
import type * as T from './tipos';

const mes = mesActual();
const fecha = (dia: number) => `${mes}-0${dia}T17:00:00Z`;

const categorias: T.Categoria[] = [
  { id: 1, nombre: 'Comida', icono: 'food', orden: 1, activa: true },
  { id: 2, nombre: 'Supermercado', icono: 'cart', orden: 2, activa: true },
  { id: 3, nombre: 'Transporte', icono: 'car', orden: 3, activa: true },
  { id: 4, nombre: 'Otros', icono: 'dots-horizontal', orden: 4, activa: true },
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

let movimientos: T.Movimiento[] = [
  { ...base, id: 1, fechaUtc: fecha(1), comercio: 'RESTAURANTE EJEMPLO', monto: 8.4, categoriaId: 1 },
  { ...base, id: 2, fechaUtc: fecha(2), comercio: 'TAXI EJEMPLO PENDING', monto: 4.1, categoriaId: 3, porRevisar: true },
  { ...base, id: 3, fechaUtc: fecha(3), comercio: 'MERCADO INVENTADO', monto: 42.75, categoriaId: 2 },
  { ...base, id: 4, fechaUtc: fecha(3), comercio: 'Frutas en la esquina', monto: 12, categoriaId: 4, fuente: 'manual', ultimos4: null, tipoCompra: null, estadoBanco: null },
  { ...base, id: 5, fechaUtc: fecha(4), comercio: 'RECARGA EJEMPLO', monto: 50, categoriaId: null, tipo: 'Excluido', motivoExclusion: 'Compra de saldo' },
];

const resumen: T.Resumen = {
  mes,
  presupuesto: 600,
  gastado: 67.25,
  restante: 532.75,
  porcentajeUsado: 11.2,
  promedioDiario: 3.2,
  proyeccion: 99.27,
  categorias: [
    { categoriaId: 1, nombre: 'Comida', icono: 'food', gastado: 8.4, limite: 150, porcentajeUsado: 5.6 },
    { categoriaId: 2, nombre: 'Supermercado', icono: 'cart', gastado: 42.75, limite: 50, porcentajeUsado: 85.5 },
    { categoriaId: 3, nombre: 'Transporte', icono: 'car', gastado: 4.1, limite: null, porcentajeUsado: null },
    { categoriaId: 4, nombre: 'Otros', icono: 'dots-horizontal', gastado: 12, limite: null, porcentajeUsado: null },
  ],
  alertas: [{ nivel: 80, categoriaId: 2 }],
  porRevisar: 1,
  avisosNoLeidos: 1,
};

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
  resumen: async (m) =>
    m === mes
      ? resumen
      : { ...resumen, mes: m, gastado: 0, restante: resumen.presupuesto, porcentajeUsado: 0, promedioDiario: 0, proyeccion: null, categorias: [], alertas: [], porRevisar: 0 },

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
    { categoriaId: null, montoMensual: 600, vigenteDesde: mes },
    { categoriaId: 1, montoMensual: 150, vigenteDesde: mes },
    { categoriaId: 2, montoMensual: 50, vigenteDesde: mes },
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
