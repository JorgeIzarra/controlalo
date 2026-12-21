import { almacen } from './almacen';
import { crearGestor } from './gestor';
import { renovarConGoogle } from './google';

export const sesion = crearGestor(almacen, () => renovarConGoogle((t) => void sesion.guardar(t)));
