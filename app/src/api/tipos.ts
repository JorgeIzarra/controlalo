// Formas de las respuestas derivadas de PRD 8.4, 9.3 y 9.4 (camelCase). La API (T4) debe coincidir.
export type TipoMovimiento = 'Gasto' | 'Excluido';
export type TipoCoincidencia = 'Exacto' | 'Contiene';
export type AccionRegla = 'Categoria' | 'Excluir';

export interface Cuenta {
  sub: string;
}

export interface ResumenCategoria {
  categoriaId: number;
  nombre: string;
  icono: string;
  gastado: number;
  limite: number | null;
  porcentajeUsado: number | null;
}

export interface Alerta {
  nivel: 80 | 100;
  /** null = presupuesto global */
  categoriaId: number | null;
}

export interface Resumen {
  mes: string;
  presupuesto: number | null;
  gastado: number;
  restante: number | null;
  porcentajeUsado: number | null;
  /** La API devuelve 0 en un mes futuro; se acepta también null. */
  promedioDiario: number | null;
  proyeccion: number | null;
  categorias: ResumenCategoria[];
  alertas: Alerta[];
  porRevisar: number;
  avisosNoLeidos: number;
}

interface DatosMovimiento {
  id: number;
  fuente: 'bac' | 'manual';
  fechaUtc: string;
  comercio: string;
  monto: number;
  moneda: string;
  ultimos4: string | null;
  tipoCompra: string | null;
  estadoBanco: string | null;
  textoFechaBanco: string | null;
  motivoExclusion: string | null;
  clasificacionManual: boolean;
  porRevisar: boolean;
  nota: string | null;
}

/** "Sin categoría" es una categoría real (Id 10): solo un Excluido puede no tener categoría. */
export type Movimiento = DatosMovimiento &
  ({ tipo: 'Gasto'; categoriaId: number } | { tipo: 'Excluido'; categoriaId: number | null });

export interface FiltroMovimientos {
  mes?: string;
  categoriaId?: number;
  tipo?: TipoMovimiento;
  q?: string;
  porRevisar?: boolean;
  pagina?: number;
  tamano?: number;
}

export interface Pagina<T> {
  elementos: T[];
  total: number;
  pagina: number;
  tamano: number;
}

export interface MovimientoNuevo {
  fechaUtc: string;
  monto: number;
  comercio: string;
  categoriaId?: number;
  nota?: string;
}

export interface CambioMovimiento {
  // Solo manuales (RF-07).
  fechaUtc?: string;
  monto?: number;
  comercio?: string;
  categoriaId?: number;
  tipo?: TipoMovimiento;
  nota?: string | null;
  aplicarAlComercio?: boolean;
}

export interface CambioLote {
  ids: number[];
  categoriaId?: number;
  tipo?: TipoMovimiento;
}

export interface Categoria {
  id: number;
  nombre: string;
  icono: string;
  orden: number;
  activa: boolean;
}

/** Sin `orden`, la API la pone al final. */
export type CategoriaNueva = Pick<Categoria, 'nombre' | 'icono'> & { orden?: number };

export interface Presupuesto {
  /** null = global */
  categoriaId: number | null;
  /** null = sin límite */
  montoMensual: number | null;
  /** AAAA-MM */
  vigenteDesde: string;
}

export interface Regla {
  id: number;
  patron: string;
  tipoCoincidencia: TipoCoincidencia;
  accion: AccionRegla;
  categoriaId: number | null;
  motivoExclusion: string | null;
}

export type ReglaNueva = Omit<Regla, 'id'> & { aplicarAExistentes?: boolean };

/** `POST /reglas/vista-previa`: lo que cambiaría al crear la regla y aplicarla a los existentes. */
export interface VistaPreviaRegla {
  total: number;
  manualesSinTocar: number;
  /** Máximo 50, del más reciente al más antiguo; `total` los cuenta todos. */
  cambios: {
    id: number;
    fechaUtc: string;
    comercio: string;
    monto: number;
    tipoAntes: TipoMovimiento;
    categoriaIdAntes: number | null;
    tipoDespues: TipoMovimiento;
    categoriaIdDespues: number | null;
    motivoExclusionDespues: string | null;
  }[];
}

export interface Aviso {
  id: number;
  fechaUtc: string;
  asunto: string;
  motivo: 'FormatoDesconocido' | 'Rechazado';
  resuelto: boolean;
}
