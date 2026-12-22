// Solo presentación. Las fechas se muestran en America/Panama (UTC-5, sin horario de verano).
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** 1234.5 → "USD 1,234.50" */
export function dinero(monto: number, moneda = 'USD') {
  const [entero, decimales] = Math.abs(monto).toFixed(2).split('.');
  return `${monto < 0 ? '−' : ''}${moneda} ${entero.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${decimales}`;
}

/** Instante ISO → AAAA-MM-DD en Panamá. */
export const diaPanama = (iso: string | number) => new Date(new Date(iso).getTime() - 5 * 3600_000).toISOString().slice(0, 10);

/** AAAA-MM-DD → "Hoy", "Ayer" o "sábado 19 de diciembre". */
export function etiquetaDia(dia: string, ahora = Date.now()) {
  if (dia === diaPanama(ahora)) return 'Hoy';
  if (dia === diaPanama(ahora - 86_400_000)) return 'Ayer';
  const d = new Date(`${dia}T00:00:00Z`);
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
}

/** "2026-12" → "Diciembre 2026" */
export function nombreMes(mes: string) {
  const nombre = MESES[Number(mes.slice(5, 7)) - 1];
  return `${nombre[0].toUpperCase()}${nombre.slice(1)} ${mes.slice(0, 4)}`;
}

export function moverMes(mes: string, pasos: number) {
  return new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + pasos, 1)).toISOString().slice(0, 7);
}

/** Parte del mes ya transcurrida (0 a 1): solo marca "hoy" en la barra. */
export function avanceDelMes(mes: string, ahora = Date.now()) {
  const hoy = diaPanama(ahora);
  if (mes !== hoy.slice(0, 7)) return null;
  return Number(hoy.slice(8)) / new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
}
