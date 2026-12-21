import { config } from '../config';
import { sesion } from '../sesion';
import { crearApi } from './cliente';
import { apiSimulada } from './simulado';

export const api = config.modoSimulado
  ? apiSimulada
  : crearApi({ baseUrl: config.apiUrl, obtenerToken: sesion.obtenerToken, sesionVencida: sesion.expirar });

export { ErrorApi } from './cliente';
export type * from './tipos';
