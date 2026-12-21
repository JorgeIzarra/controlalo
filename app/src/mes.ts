/** AAAA-MM en America/Panama (UTC-5, sin horario de verano). */
export const mesActual = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 7);
