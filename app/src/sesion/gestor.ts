import type { Almacen } from './almacen';

/** Se renueva cuando quedan menos de 5 minutos; Google Play refresca con ese mismo margen. */
export const MARGEN_MS = 5 * 60_000;

// Solo correo y vencimiento: el nombre y la foto del token no se leen (decisión D-08).
// La firma la valida la API (PRD 10.1); aquí solo se lee.
export function leerToken(token: string): { correo: string; vence: number } {
  try {
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { email, exp } = JSON.parse(atob(b64));
    return { correo: String(email ?? ''), vence: Number(exp) * 1000 || 0 };
  } catch {
    return { correo: '', vence: 0 };
  }
}

export interface EstadoSesion {
  cargando: boolean;
  token: string | null;
}

export function crearGestor(almacen: Almacen, renovarConGoogle: () => Promise<string | null>) {
  let estado: EstadoSesion = { cargando: true, token: null };
  let generacion = 0; // invalida una renovación en vuelo si se cierra o cambia la sesión
  let enVuelo: Promise<string | null> | null = null;
  let carga: Promise<void> | null = null;
  const oyentes = new Set<() => void>();

  function publicar(token: string | null) {
    estado = { cargando: false, token };
    oyentes.forEach((f) => f());
  }

  const vigente = (token: string, margen = 0) => leerToken(token).vence - Date.now() > margen;

  const cargar = () =>
    (carga ??= almacen
      .leer()
      .catch(() => null)
      .then((t) => {
        if (estado.cargando) publicar(t);
      }));

  async function guardar(token: string) {
    generacion++;
    publicar(token);
    await almacen.guardar(token);
  }

  async function expirar() {
    generacion++;
    publicar(null);
    await almacen.borrar();
  }

  function renovar() {
    return (enVuelo ??= (async () => {
      const antes = generacion;
      const nuevo = await renovarConGoogle().catch(() => null);
      if (antes !== generacion) return estado.token;
      if (nuevo && vigente(nuevo)) {
        if (nuevo !== estado.token) await guardar(nuevo);
        return nuevo;
      }
      if (estado.token && vigente(estado.token)) return estado.token;
      await expirar();
      return null;
    })().finally(() => {
      enVuelo = null;
    }));
  }

  return {
    estado: () => estado,
    suscribir(f: () => void) {
      oyentes.add(f);
      return () => {
        oyentes.delete(f);
      };
    },
    cargar,
    guardar,
    expirar,
    /** Sin sesión no intenta renovar: volvería a entrar después de "cerrar sesión". */
    async obtenerToken(forzar = false) {
      await cargar();
      const { token } = estado;
      if (!token) return null;
      return !forzar && vigente(token, MARGEN_MS) ? token : renovar();
    },
  };
}
