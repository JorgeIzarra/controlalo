// Modo simulado: datos inventados, sin red ni backend.
import { diaPanama, moverMes } from '../formato';
import { mesActual } from '../mes';
import { ErrorApi, type Api } from './cliente';
import type * as T from './tipos';

const mes = mesActual();
/** Hace `n` días, sin salir del mes actual. */
const fecha = (n: number) => {
  const hoy = Number(diaPanama(Date.now()).slice(8));
  return `${mes}-${String(Math.max(1, hoy - n)).padStart(2, '0')}T17:00:00Z`;
};

let categorias: T.Categoria[] = [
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

// Cinco meses anteriores, para la comparación de la web.
const PASADOS: [comercio: string, categoriaId: number, montos: number[]][] = [
  ['RESTAURANTE EJEMPLO', 1, [132.4, 158.2, 121.75, 176.3, 149.9]],
  ['SUPER EJEMPLO', 2, [262.1, 241.55, 288.4, 255.0, 301.2]],
  ['GASOLINERA DE PRUEBA', 3, [88.0, 102.5, 95.25, 110.0, 84.75]],
  ['TEATRO FICTICIO', 4, [40.0, 72.0, 0, 55.5, 66.0]],
  ['INTERNET DE PRUEBA', 6, [45, 45, 45, 45, 45]],
];
movimientos.push(
  ...[1, 2, 3, 4, 5].flatMap((atras) =>
    PASADOS.filter(([, , montos]) => montos[5 - atras] > 0).map(([comercio, categoriaId, montos], i) => ({
      ...base,
      id: atras * 100 + i,
      fechaUtc: `${moverMes(mes, -atras)}-${String(20 - i).padStart(2, '0')}T17:00:00Z`,
      comercio,
      monto: montos[5 - atras],
      categoriaId,
    })),
  ),
);

/** Clave 0 = global. */
const presupuestos = new Map<number, number | null>([[0, 900], [1, 180], [2, 280], [3, 120], [4, 75]]);

const delMes = (m: string) => movimientos.filter((x) => diaPanama(x.fechaUtc).startsWith(m));

// Imita a la API solo para el modo simulado: los cálculos reales viven en C# (8.4).
function resumenDe(m: string): T.Resumen {
  const gastos = delMes(m).filter((x) => x.tipo === 'Gasto');
  const global = presupuestos.get(0) ?? null;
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
      const limite = presupuestos.get(c.id) ?? null;
      return { categoriaId: c.id, nombre: c.nombre, icono: c.icono, gastado: total, limite, porcentajeUsado: porcentaje(total, limite) };
    })
    .filter((c) => c.gastado > 0 || c.limite !== null);
  const nivel = (g: number, l: number | null) => (l === null || g <= 0 ? null : g >= l ? 100 : g >= l * 0.8 ? 80 : null);
  const alertas = [{ categoriaId: null, gastado, limite: global }, ...cats].flatMap((c): T.Alerta[] => {
    const n = nivel(c.gastado, c.limite);
    return n ? [{ nivel: n, categoriaId: c.categoriaId }] : [];
  });
  return {
    mes: m,
    presupuesto: global,
    gastado,
    restante: global === null ? null : centavos(global - gastado),
    porcentajeUsado: porcentaje(gastado, global),
    promedioDiario: dias ? centavos(gastado / dias) : null,
    proyeccion: dias ? centavos((gastado * diasDelMes) / dias) : null,
    categorias: cats,
    alertas,
    porRevisar: delMes(m).filter((x) => x.porRevisar).length,
    avisosNoLeidos: avisos.filter((a) => !a.resuelto).length,
  };
}

let reglas: T.Regla[] = [
  { id: 1, patron: 'RESTAURANTE', tipoCoincidencia: 'Contiene', accion: 'Categoria', categoriaId: 1, motivoExclusion: null },
];

let avisos: T.Aviso[] = [
  { id: 1, fechaUtc: fecha(2), asunto: 'Aviso de ejemplo ilegible', motivo: 'FormatoDesconocido', resuelto: false },
];

const siguienteId = (lista: { id: number }[]) => Math.max(0, ...lista.map((x) => x.id)) + 1;

function buscar<E extends { id: number }>(lista: E[], id: number): E {
  const e = lista.find((x) => x.id === id);
  if (!e) throw new ErrorApi(404, 'No existe.');
  return e;
}

function editar(id: number, { aplicarAlComercio, ...cambio }: T.CambioMovimiento) {
  const antes = buscar(movimientos, id);
  const m = { ...antes, ...cambio } as T.Movimiento;
  if (cambio.categoriaId !== undefined || cambio.tipo !== undefined) {
    m.clasificacionManual = true;
    m.porRevisar = false;
  }
  if (m.tipo === 'Gasto') {
    m.categoriaId ??= SIN_CATEGORIA;
    m.motivoExclusion = null;
  } else {
    m.motivoExclusion ??= 'Excluido a mano';
  }
  if (aplicarAlComercio && cambio.categoriaId !== undefined) {
    const regla = { patron: m.comercio.toUpperCase(), tipoCoincidencia: 'Exacto' as const, accion: 'Categoria' as const, categoriaId: cambio.categoriaId, motivoExclusion: null };
    const igual = reglas.find((r) => r.patron === regla.patron && r.tipoCoincidencia === 'Exacto');
    reglas = igual ? reglas.map((r) => (r === igual ? { ...regla, id: r.id } : r)) : [...reglas, { ...regla, id: siguienteId(reglas) }];
  }
  movimientos = ordenar(movimientos.map((x) => (x === antes ? m : x)));
  return m;
}

const ordenar = (lista: T.Movimiento[]) => [...lista].sort((a, b) => b.fechaUtc.localeCompare(a.fechaUtc) || b.id - a.id);
/** Aproximado: sin normalizar ni prioridades entre reglas; en la API real decide Core. */
function efectoDe(r: T.ReglaNueva) {
  const patron = r.patron.trim().toUpperCase();
  const coinciden = movimientos.filter((x) => (r.tipoCoincidencia === 'Exacto' ? x.comercio.toUpperCase() === patron : x.comercio.toUpperCase().includes(patron)));
  const cambios = coinciden
    .filter((x) => !x.clasificacionManual)
    .map((antes) => ({
      antes,
      despues: (r.accion === 'Categoria'
        ? { ...antes, tipo: 'Gasto', categoriaId: r.categoriaId ?? SIN_CATEGORIA, motivoExclusion: null }
        : { ...antes, tipo: 'Excluido', categoriaId: null, motivoExclusion: r.motivoExclusion ?? 'Excluido por regla' }) as T.Movimiento,
    }))
    .filter(({ antes, despues }) => antes.tipo !== despues.tipo || antes.categoriaId !== despues.categoriaId);
  return { cambios, manualesSinTocar: coinciden.filter((x) => x.clasificacionManual).length };
}

const copias = <E extends object>(lista: E[]) => lista.map((x) => ({ ...x }));

const quitar = <E extends { id: number }>(lista: E[], id: number) => lista.splice(lista.indexOf(buscar(lista, id)), 1);

export const apiSimulada: Api = {
  salud: async () => {},
  yo: async () => ({ sub: 'simulado' }),
  resumen: async (m) => resumenDe(m),

  movimientos: async ({ mes: m, categoriaId, tipo, q, porRevisar, pagina = 1, tamano = 50 } = {}) => {
    const todos = movimientos.filter(
      (x) =>
        (!m || diaPanama(x.fechaUtc).startsWith(m)) &&
        (!porRevisar || x.porRevisar) &&
        (categoriaId === undefined || x.categoriaId === categoriaId) &&
        (!tipo || x.tipo === tipo) &&
        (!q || `${x.comercio} ${x.nota ?? ''}`.toLowerCase().includes(q.toLowerCase())),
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
    movimientos = ordenar([...movimientos, m]);
    return m;
  },
  editarMovimiento: async (id, cambio) => editar(id, cambio),
  editarMovimientos: async ({ ids, ...cambio }) => ids.forEach((id) => editar(id, cambio)),
  borrarMovimiento: async (id) => {
    if (buscar(movimientos, id).fuente !== 'manual') throw new ErrorApi(409, 'Solo se borran los movimientos manuales.');
    quitar(movimientos, id);
  },

  categorias: async () => copias(categorias),
  crearCategoria: async (c) => {
    const nueva = { orden: categorias.length + 1, ...c, id: siguienteId(categorias), activa: true };
    categorias = [...categorias, nueva];
    return nueva;
  },
  editarCategoria: async (c) => {
    buscar(categorias, c.id);
    categorias = categorias.map((x) => (x.id === c.id ? { ...c } : x));
    return c;
  },
  borrarCategoria: async (id) => {
    categorias = categorias.map((x) => (x.id === id ? { ...x, activa: false } : x));
  },

  presupuestos: async () => [...presupuestos].map(([id, montoMensual]) => ({ categoriaId: id || null, montoMensual, vigenteDesde: mes })),
  guardarPresupuesto: async (p) => {
    presupuestos.set(p.categoriaId ?? 0, p.montoMensual);
  },

  reglas: async () => copias(reglas),
  crearRegla: async ({ aplicarAExistentes, ...r }) => {
    const nueva = { ...r, id: siguienteId(reglas) };
    reglas = [...reglas, nueva];
    if (aplicarAExistentes) {
      const nuevos = new Map(efectoDe(r).cambios.map(({ despues }) => [despues.id, despues]));
      movimientos = movimientos.map((x) => nuevos.get(x.id) ?? x);
    }
    return nueva;
  },
  vistaPreviaRegla: async (r) => {
    const { cambios, manualesSinTocar } = efectoDe(r);
    return {
      total: cambios.length,
      manualesSinTocar,
      cambios: cambios.slice(0, 50).map(({ antes, despues }) => ({
        id: antes.id,
        fechaUtc: antes.fechaUtc,
        comercio: antes.comercio,
        monto: antes.monto,
        tipoAntes: antes.tipo,
        categoriaIdAntes: antes.categoriaId,
        tipoDespues: despues.tipo,
        categoriaIdDespues: despues.categoriaId,
        motivoExclusionDespues: despues.motivoExclusion,
      })),
    };
  },
  borrarRegla: async (id) => {
    quitar(reglas, id);
  },

  avisos: async () => copias(avisos),
  resolverAviso: async (id) => {
    buscar(avisos, id);
    avisos = avisos.map((a) => (a.id === id ? { ...a, resuelto: true } : a));
  },

  exportar: async (formato) =>
    formato === 'json'
      ? JSON.stringify(movimientos)
      : ['fecha,comercio,monto', ...movimientos.map((m) => `${m.fechaUtc},${m.comercio},${m.monto}`)].join('\n'),
};
