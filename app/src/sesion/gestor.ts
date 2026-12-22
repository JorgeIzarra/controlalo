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
  /** Se muestra en la pantalla de inicio de sesión. */
  aviso?: string;
}

export function crearGestor(almacen: Almacen, renovarConGoogle: () => Promise<string | null>) {
  let estado: EstadoSesion = { cargando: true, token: null };
  let generacion = 0; // invalida una renovación en vuelo si se cierra o cambia la sesión
  let enVuelo: Promise<string | null> | null = null;
  let carga: Promise<void> | null = null;
  const oyentes = new Set<() => void>();

  function publicar(token: string | null, aviso?: string) {
    estado = { cargando: false, token, aviso };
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
    try {
      await almacen.guardar(token);
    } catch {
      // Sin almacenamiento la sesión sigue en memoria hasta cerrar la app.
    }
  }

  async function expirar() {
    generacion++;
    publicar(null);
    try {
      await almacen.borrar();
    } catch {
      // La sesión en memoria ya está cerrada.
      publicar(null, 'No se pudo borrar la sesión guardada en este dispositivo. Borra los datos de la app o del navegador.');
    }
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

  /**
   * Sin sesión no intenta renovar: volvería a entrar después de "cerrar sesión".
   * `rechazado` es el token que la API no aceptó: si ya hay otro, se usa ese.
   */
  async function obtenerToken(rechazado?: string) {
    await cargar();
    const { token } = estado;
    if (!token) return null;
    return token !== rechazado && vigente(token, MARGEN_MS) ? token : renovar();
  }

  /** Renueva antes de que venza aunque no haya peticiones; si falla, vuelve a mirar al vencer. */
  function vigilar(token: string) {
    const { vence } = leerToken(token);
    let cancelado = false;
    let reloj = setTimeout(
      async () => {
        if ((await obtenerToken()) === token && !cancelado) {
          reloj = setTimeout(() => void obtenerToken(), Math.max(vence - Date.now(), 0) + 1000);
        }
      },
      Math.max(vence - Date.now() - MARGEN_MS + 1000, 0),
    );
    return () => {
      cancelado = true;
      clearTimeout(reloj);
    };
  }

  return {
    obtenerToken,
    vigilar,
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
  };
}
