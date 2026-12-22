// Lógica de los formularios, sin React. Nada de cálculos de negocio: esos vienen de la API.
import type { CambioLote, CambioMovimiento, Movimiento, TipoCoincidencia, TipoMovimiento } from './api/tipos';
import { diaPanama } from './formato';

export const SIN_CATEGORIA = 10;

/** "12,50" o "12.50" → 12.5. null si no es un monto válido. */
export function parsearMonto(texto: string, admiteCero = false): number | null {
  const t = texto.trim().replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return null;
  const monto = Number(t);
  return monto > 0 || (admiteCero && monto === 0) ? monto : null;
}

/** AAAA-MM-DD que exista en el calendario, desde el año 2000 (lo que acepta la API). */
export function diaValido(dia: string) {
  if (!/^2\d{3}-\d{2}-\d{2}$/.test(dia)) return false;
  const d = new Date(`${dia}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(dia);
}

/** Un gasto manual se guarda al mediodía de Panamá. */
export const instanteDeDia = (dia: string) => `${dia}T17:00:00Z`;

export interface Formulario {
  monto: number;
  comercio: string;
  dia: string;
  categoriaId: number | null;
  tipo: TipoMovimiento;
  nota: string;
  aplicarAlComercio: boolean;
}

/**
 * Solo lo que cambió: enviar categoría o tipo sin cambios marcaría la clasificación
 * como manual y las reglas dejarían de aplicarse. null = no hay nada que guardar.
 */
export function cambiosDe(m: Movimiento, f: Formulario): CambioMovimiento | null {
  const c: CambioMovimiento = {};
  if (m.fuente === 'manual') {
    if (f.monto !== m.monto) c.monto = f.monto;
    if (f.comercio.trim() !== m.comercio) c.comercio = f.comercio.trim();
    if (f.dia !== diaPanama(m.fechaUtc)) c.fechaUtc = instanteDeDia(f.dia);
  }
  if (f.categoriaId !== null && f.categoriaId !== m.categoriaId) c.categoriaId = f.categoriaId;
  if (f.tipo !== m.tipo) c.tipo = f.tipo;
  const nota = f.nota.trim() || null;
  if (nota !== m.nota) c.nota = nota;
  if (f.aplicarAlComercio && m.fuente !== 'manual' && c.categoriaId !== undefined) c.aplicarAlComercio = true;
  return Object.keys(c).length ? c : null;
}

/**
 * Edición en lote: solo los ids que de verdad cambian, porque todo PATCH marca la clasificación como manual.
 * Un movimiento en otra moneda no puede pasar a gasto y la API rechazaría el lote entero.
 */
export function loteDe(seleccion: Movimiento[], cambio: { categoriaId: number } | { tipo: TipoMovimiento }): CambioLote | null {
  const ids = seleccion
    .filter((m) => ('categoriaId' in cambio ? m.categoriaId !== cambio.categoriaId : m.tipo !== cambio.tipo && (cambio.tipo !== 'Gasto' || m.moneda === 'USD')))
    .map((m) => m.id);
  return ids.length ? { ids, ...cambio } : null;
}

/** Como la API (8.2): mayúsculas, sin acentos y espacios simples. */
export const normalizar = (texto: string) =>
  // shortcut: solo decodifica &amp;; si un patrón trae otras entidades HTML, la vista previa debe venir de la API.
  texto.replace(/&amp;/gi, '&').normalize('NFD').replace(/\p{Mn}/gu, '').replace(/\s+/g, ' ').trim().toUpperCase();

/** Los que contienen o son iguales al patrón. Qué regla gana lo decide la API al guardar. */
export function coincidentes(movimientos: Movimiento[], patron: string, tipo: TipoCoincidencia) {
  const p = normalizar(patron);
  return movimientos.filter((m) => {
    const comercio = m.comercioNormalizado ?? normalizar(m.comercio);
    return p !== '' && (tipo === 'Exacto' ? comercio === p : comercio.includes(p));
  });
}
