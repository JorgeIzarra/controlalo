import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Modal } from 'react-native';
import { PaperProvider } from 'react-native-paper';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { PuertaSesion } from '../sesion/PuertaSesion';

let mockRuta = '/';
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, usePathname: () => mockRuta }));
jest.mock('../sesion/useSesion', () => ({ useSesion: () => ({ cargando: false, token: null, aviso: '' }) }));
jest.mock('../sesion/google', () => ({ BotonGoogle: () => null }));
jest.mock('../sesion', () => ({ sesion: { cargar: jest.fn(async () => {}), vigilar: jest.fn() } }));
jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null);

// El primer render con la caché fría pasa de los 5 s por defecto (como en pantallas.test).
jest.setTimeout(30_000);

async function inicioVisible(r: string) {
  mockRuta = r;
  let p!: ReactTestRenderer;
  await act(async () => {
    p = create(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })}>
        <PaperProvider>
          <PuertaSesion />
        </PaperProvider>
      </QueryClientProvider>,
    );
  });
  const visible = p.root.findAllByType(Modal).some((m) => m.props.visible !== false);
  act(() => p.unmount());
  return visible;
}

test('sin sesión, el inicio de sesión tapa la app pero no la política de privacidad', async () => {
  expect(await inicioVisible('/')).toBe(true);
  expect(await inicioVisible('/privacidad')).toBe(false);
});
