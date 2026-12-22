import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { Button, Checkbox, Chip, IconButton, Menu, PaperProvider, SegmentedButtons, TextInput } from 'react-native-paper';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import Movimientos from '../../app/(tabs)/movimientos';
import { api } from '../api';
import { ErrorApi } from '../api/cliente';
import type { Movimiento } from '../api/tipos';
import { FormularioMovimiento } from '../componentes/FormularioMovimiento';
import { FormularioRegla } from '../componentes/FormularioRegla';

jest.mock('../api', () => ({ api: { editarMovimiento: jest.fn(async () => ({})), movimientos: jest.fn(), categorias: jest.fn(async () => []), crearRegla: jest.fn(async () => ({})), editarMovimientos: jest.fn(async () => {}), vistaPreviaRegla: jest.fn() } }));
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
