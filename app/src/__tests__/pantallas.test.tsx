import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { Button, Checkbox, Chip, IconButton, Menu, PaperProvider, SegmentedButtons, TextInput } from 'react-native-paper';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import Movimientos from '../../app/(tabs)/movimientos';
import { api } from '../api';
import { ErrorApi } from '../api/cliente';
import type { Movimiento } from '../api/tipos';
import { ComparacionMeses } from '../componentes/ComparacionMeses';
import { Exportar } from '../componentes/Exportar';
import { FormularioMovimiento } from '../componentes/FormularioMovimiento';
import { FormularioRegla } from '../componentes/FormularioRegla';

jest.mock('../api', () => ({ api: { editarMovimiento: jest.fn(async () => ({})), movimientos: jest.fn(), categorias: jest.fn(async () => []), crearRegla: jest.fn(async () => ({})), editarMovimientos: jest.fn(async () => {}), vistaPreviaRegla: jest.fn(), resumen: jest.fn(), exportar: jest.fn() } }));
jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null);
jest.mock('expo-router', () => ({ router: { setParams: jest.fn() }, useFocusEffect: () => {}, useLocalSearchParams: () => ({}) }));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const banco: Movimiento = {
  id: 7, fuente: 'bac', fechaUtc: '2026-03-10T17:00:00Z', comercio: 'TIENDA INVENTADA PENDING', monto: 3, moneda: 'USD',
  ultimos4: '0000', tipoCompra: 'Internet', estadoBanco: 'Aprobada', textoFechaBanco: null, tipo: 'Gasto', categoriaId: 10,
  motivoExclusion: null, clasificacionManual: false, porRevisar: true, nota: null,
};

// Paper no resuelve su librería de iconos bajo Jest y lo avisa en cada render.
jest.spyOn(console, 'warn').mockImplementation(() => {});

// El primer render con la caché fría pasa de los 5 s por defecto.
jest.setTimeout(30_000);

let pantalla: ReactTestRenderer;
const esperar = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
const boton = (texto: string) => pantalla.root.findAllByType(Button).find((b) => b.props.children === texto);
const pulsar = async (texto: string) => {
  await act(async () => boton(texto)!.props.onPress());
  await esperar();
};

async function montar(elemento: ReactElement) {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  await act(async () => {
    pantalla = create(
      <QueryClientProvider client={consultas}>
        <PaperProvider>{elemento}</PaperProvider>
      </QueryClientProvider>,
    );
  });
  await esperar();
}

afterEach(() => act(() => pantalla.unmount()));

test('"Confirmar gasto" envía en el mismo PATCH lo que se acaba de cambiar', async () => {
  const categorias = [{ id: 1, nombre: 'Comida', icono: 'food', orden: 1, activa: true }];
  await montar(<FormularioMovimiento movimiento={banco} categorias={categorias} alCerrar={() => {}} />);
  await act(async () => pantalla.root.findAllByType(Chip)[0].props.onPress());
  await act(async () => pantalla.root.findAllByType(TextInput).find((t) => t.props.label === 'Nota')!.props.onChangeText('nota inventada'));
  await pulsar('Confirmar gasto');
  expect(api.editarMovimiento).toHaveBeenCalledWith(7, { categoriaId: 1, nota: 'nota inventada', tipo: 'Gasto' });
});

test('si falla la página 2, el botón del pie reintenta', async () => {
  const movimientos = jest.mocked(api.movimientos);
  const pagina = (n: number) => ({ elementos: [{ ...banco, id: n }], total: 60, pagina: n, tamano: 50 });
  let fallos = 1;
  movimientos.mockImplementation(async ({ pagina: n = 1 } = {}) => {
    if (n === 2 && fallos-- > 0) throw new ErrorApi(400, 'Fallo de ejemplo.');
    return pagina(n);
  });
  await montar(<Movimientos />);
  await pulsar('Cargar más');
  await pulsar('Reintentar');
  expect(movimientos.mock.calls.map(([f]) => f?.pagina)).toEqual([1, 2, 2]);
  expect(boton('Reintentar')).toBeUndefined();
});

test('un filtro reabierto enseguida de cerrarlo vuelve a abrir', async () => {
  jest.mocked(api.movimientos).mockResolvedValue({ elementos: [], total: 0, pagina: 1, tamano: 50 });
  await montar(<Movimientos />);
  const dormir = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
  const tocarTipo = () => act(async () => pantalla.root.findAllByType(Chip).find((c) => c.props.children === 'Tipo')!.props.onPress());
  const opciones = () => pantalla.root.findAllByType(Menu.Item);
  await tocarTipo();
  await dormir(400);
  await act(async () => opciones()[0].props.onPress());
  await tocarTipo();
  // Pasada la animación de cierre (250 ms), el menú sigue abierto.
  await dormir(600);
  expect(opciones().map((o) => o.props.title)).toEqual(['Todos', 'Gasto', 'Excluido']);
});

test('sin endpoint de vista previa (404) se avisa y la regla se guarda igual', async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ancho = jest.spyOn(require('react-native/Libraries/Utilities/useWindowDimensions'), 'default').mockReturnValue({ width: 1280, height: 800, scale: 1, fontScale: 1 });
  (api.vistaPreviaRegla as jest.Mock).mockRejectedValue(new ErrorApi(404, 'No existe.'));
  await montar(<FormularioRegla regla={null} descripcion="" categorias={[]} alCerrar={() => {}} />);
  await act(async () => pantalla.root.findAllByType(TextInput)[0].props.onChangeText('ejemplo'));
  // "Excluir" no pide categoría.
  await act(async () => pantalla.root.findAllByType(SegmentedButtons)[1].props.onValueChange('Excluir'));
  await pulsar('Ver qué cambiaría');
  expect(JSON.stringify(pantalla.toJSON())).toContain('Vista previa no disponible');
  await pulsar('Guardar');
  expect(api.crearRegla).toHaveBeenCalledWith(expect.objectContaining({ patron: 'ejemplo', accion: 'Excluir' }));
  ancho.mockRestore();
});


describe('selección en la tabla ancha', () => {
  let ancho: jest.SpyInstance;
  const casilla = (texto: string) => pantalla.root.findAllByType(Checkbox.Android).find((x) => x.props.accessibilityLabel.includes(texto))!;
  const marcar = (texto: string) => act(async () => casilla(texto).props.onPress());
  const pulsarIcono = async (etiqueta: string) => {
    await act(async () => pantalla.root.findAllByType(IconButton).find((b) => b.props.accessibilityLabel === etiqueta)!.props.onPress());
    await esperar();
  };

  beforeEach(async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ancho = jest.spyOn(require('react-native/Libraries/Utilities/useWindowDimensions'), 'default').mockReturnValue({ width: 1280, height: 800, scale: 1, fontScale: 1 });
    const elementos = [{ ...banco, id: 1, comercio: 'UNO' }, { ...banco, id: 2, comercio: 'DOS' }, { ...banco, id: 3, comercio: 'TRES' }];
    // Hay una cuarta fila sin cargar.
    (api.movimientos as jest.Mock).mockResolvedValue({ elementos, total: 4, pagina: 1, tamano: 50 });
    (api.editarMovimientos as jest.Mock).mockClear();
    await montar(<Movimientos />);
  });
  afterEach(() => ancho.mockRestore());

  test('excluir envía exactamente los marcados', async () => {
    await marcar('UNO');
    await marcar('TRES');
    await pulsar('Excluir');
    await pulsar('Guardar');
    expect((api.editarMovimientos as jest.Mock).mock.calls[0][0]).toEqual({ ids: [1, 3], tipo: 'Excluido' });
  });

  test('"seleccionar todo" marca solo lo cargado', async () => {
    await marcar('los 3 movimientos cargados');
    await pulsar('Excluir');
    await pulsar('Guardar');
    expect((api.editarMovimientos as jest.Mock).mock.calls[0][0]).toEqual({ ids: [1, 2, 3], tipo: 'Excluido' });
  });

  test('cambiar de mes vacía la selección', async () => {
    await marcar('UNO');
    expect(boton('Quitar selección')).toBeDefined();
    await pulsarIcono('Mes anterior');
    expect(casilla('UNO').props.status).toBe('unchecked');
    expect(boton('Quitar selección')).toBeUndefined();
  });
});

const anchoAmplio = () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  jest.spyOn(require('react-native/Libraries/Utilities/useWindowDimensions'), 'default').mockReturnValue({ width: 1280, height: 800, scale: 1, fontScale: 1 });

test('la vista previa solo llama a la API al pulsar su botón', async () => {
  const ancho = anchoAmplio();
  const previa = (api.vistaPreviaRegla as jest.Mock).mockReset().mockResolvedValue({ total: 0, manualesSinTocar: 0, cambios: [] });
  await montar(<FormularioRegla regla={null} descripcion="" categorias={[]} alCerrar={() => {}} />);
  const escribir = async (t: string) => {
    await act(async () => pantalla.root.findAllByType(TextInput)[0].props.onChangeText(t));
    await esperar();
  };
  await act(async () => pantalla.root.findAllByType(SegmentedButtons)[1].props.onValueChange('Excluir'));
  await escribir('ejemplo');
  expect(previa).toHaveBeenCalledTimes(0);
  await pulsar('Ver qué cambiaría');
  expect(previa).toHaveBeenCalledTimes(1);
  await escribir('otro');
  await escribir('ejemplo');
  expect(previa).toHaveBeenCalledTimes(1);
  await pulsar('Guardar');
  expect(previa).toHaveBeenCalledTimes(1);
  await pulsar('Ver qué cambiaría');
  expect(previa).toHaveBeenCalledTimes(2);
  ancho.mockRestore();
});

/** La fila de la casilla: su estado accesible y la barra espaciadora (web). */
async function probarCasilla(texto: string) {
  const fila = () => pantalla.root.findAll((n) => n.props.accessibilityRole === 'checkbox' && n.props.accessibilityLabel?.includes(texto))[0];
  const barra = () => pantalla.root.findAll((n) => typeof n.props.onKeyDown === 'function' && n.findAll((h) => h.props.accessibilityLabel?.includes(texto)).length > 0);
  expect(fila().props['aria-checked']).toBe(false);
  expect(barra().length).toBeGreaterThan(0);
  await act(async () => barra()[0].props.onKeyDown({ key: ' ', preventDefault: () => {} }));
  expect(fila().props['aria-checked']).toBe(true);
}

test('la casilla "Aplicar también" expone su estado y responde a la barra espaciadora', async () => {
  await montar(<FormularioRegla regla={null} descripcion="" categorias={[]} alCerrar={() => {}} />);
  await probarCasilla('Aplicar también');
});

test('la casilla "Aplicar a este comercio" expone su estado y responde a la barra espaciadora', async () => {
  const categorias = [{ id: 1, nombre: 'Comida', icono: 'food', orden: 1, activa: true }];
  await montar(<FormularioMovimiento movimiento={banco} categorias={categorias} alCerrar={() => {}} />);
  await act(async () => pantalla.root.findAllByType(Chip)[0].props.onPress());
  await probarCasilla('Aplicar a este comercio');
});

test('en lote: sin respuesta se vuelve a consultar, y "por revisar" que ya son gasto se explica', async () => {
  const ancho = anchoAmplio();
  const movimientos = (api.movimientos as jest.Mock).mockReset().mockResolvedValue({ elementos: [banco], total: 1, pagina: 1, tamano: 50 });
  (api.editarMovimientos as jest.Mock).mockRejectedValueOnce(new ErrorApi(0, 'Sin conexión.'));
  await montar(<Movimientos />);
  await act(async () => pantalla.root.findAllByType(Checkbox.Android)[1].props.onPress());
  await pulsar('Contar como gasto');
  expect(pantalla.root.findAll((n) => [n.props.children].flat().join('').includes('se confirman desde cada movimiento')).length).toBeGreaterThan(0);
  await act(async () => pantalla.root.findAllByType(IconButton).find((b) => b.props.accessibilityLabel === 'Cerrar')!.props.onPress());
  await pulsar('Excluir');
  expect(movimientos).toHaveBeenCalledTimes(1);
  await pulsar('Guardar');
  expect(movimientos).toHaveBeenCalledTimes(2);
  ancho.mockRestore();
});

test('la comparación une las categorías de todos los meses', async () => {
  const fila = (categoriaId: number, nombre: string) => ({ categoriaId, nombre, icono: 'food', gastado: 5, limite: null, porcentajeUsado: null });
  (api.resumen as jest.Mock).mockImplementation(async (mes: string) => ({ gastado: 5, categorias: [mes === '2026-01' ? fila(1, 'Solo en enero') : fila(2, 'El resto')] }));
  await montar(<ComparacionMeses mes="2026-03" />);
  const texto = JSON.stringify(pantalla.toJSON());
  expect(texto).toContain('Solo en enero');
  expect(texto).toContain('El resto');
});

test('la exportación nombra el archivo y solo el CSV lleva la marca BOM', async () => {
  const descargas: { nombre: string; partes: string[] }[] = [];
  let partes: string[] = [];
  const original = { Blob: global.Blob, crear: URL.createObjectURL, soltar: URL.revokeObjectURL };
  global.Blob = class {
    constructor(p: string[]) {
      partes = p;
    }
  } as unknown as typeof Blob;
  URL.createObjectURL = () => 'blob:ejemplo';
  URL.revokeObjectURL = () => {};
  Object.assign(global, {
    document: {
      createElement: () => {
        const enlace = { href: '', download: '', click: () => descargas.push({ nombre: enlace.download, partes }) };
        return enlace;
      },
    },
  });
  // El componente libera la URL a los 60 s; ese reloj no debe dejar vivo a Jest al terminar.
  const relojes: ReturnType<typeof setTimeout>[] = [];
  const real = global.setTimeout;
  const espia = jest.spyOn(global, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
    const id = real(fn, ms);
    if (ms === 60_000) relojes.push(id);
    return id;
  }) as typeof setTimeout);
  (api.exportar as jest.Mock).mockResolvedValue('datos');
  await montar(<Exportar />);
  await pulsar('CSV (solo movimientos)');
  await pulsar('JSON (copia completa)');
  expect(descargas.map((d) => d.nombre)).toEqual([expect.stringMatching(/^controlalo-\d{4}-\d{2}-\d{2}\.csv$/), expect.stringMatching(/\.json$/)]);
  expect(descargas.map((d) => d.partes.join(''))).toEqual(['\uFEFFdatos', 'datos']);
  global.Blob = original.Blob;
  URL.createObjectURL = original.crear;
  URL.revokeObjectURL = original.soltar;
  delete (global as { document?: unknown }).document;
  expect(relojes).toHaveLength(2);
  relojes.forEach(clearTimeout);
  espia.mockRestore();
});
