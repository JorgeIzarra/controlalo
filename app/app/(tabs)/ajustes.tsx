import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Platform, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { Button, List, Text } from 'react-native-paper';

import { api } from '../../src/api';
import type { Categoria, Regla } from '../../src/api/tipos';
import { Estado } from '../../src/componentes/Estado';
import { Exportar } from '../../src/componentes/Exportar';
import { FormularioCategoria } from '../../src/componentes/FormularioCategoria';
import { FormularioRegla } from '../../src/componentes/FormularioRegla';
import { Titulo } from '../../src/componentes/Titulo';
import { config } from '../../src/config';
import { useRecargar } from '../../src/datos';
import { useCerrarSesion } from '../../src/sesion/cerrar';
import { leerToken } from '../../src/sesion/gestor';
import { useSesion } from '../../src/sesion/useSesion';
import { ANCHO_AMPLIO, useColores } from '../../src/tema';

export default function Ajustes() {
  const c = useColores();
  // La descarga usa el navegador: una tableta también es ancha, pero no tiene `document`.
  const conExportacion = useWindowDimensions().width >= ANCHO_AMPLIO && Platform.OS === 'web';
  const { token } = useSesion();
  const cerrar = useCerrarSesion();
  const categorias = useQuery({ queryKey: ['categorias'], queryFn: api.categorias });
  const reglas = useQuery({ queryKey: ['reglas'], queryFn: api.reglas });
  const { deslizando, alDeslizar } = useRecargar(['categorias', 'reglas']);
  /** undefined = cerrado; null = nueva. */
  const [categoria, abrirCategoria] = useState<Categoria | null>();
  const [regla, abrirRegla] = useState<Regla | null>();

  const nombreDe = (id: number | null) => categorias.data?.find((x) => x.id === id)?.nombre ?? '';
  const describir = (r: Regla) =>
    `${r.tipoCoincidencia === 'Exacto' ? 'Es igual' : 'Contiene'}: ${r.accion === 'Categoria' ? nombreDe(r.categoriaId) : `excluir (${r.motivoExclusion})`}`;

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      refreshControl={<RefreshControl refreshing={deslizando} onRefresh={alDeslizar} />}
      contentContainerStyle={{ padding: 16, gap: 12, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
      <Titulo texto="Ajustes" />

      <Seccion titulo="Cuenta">
        <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 8 }}>
          <Text variant="bodyLarge">{config.modoSimulado ? 'Modo simulado: datos de ejemplo, sin cuenta.' : token ? leerToken(token).correo : 'Sin sesión.'}</Text>
          {token ? (
            <Button mode="outlined" onPress={() => void cerrar()}>
              Cerrar sesión
            </Button>
          ) : null}
        </View>
      </Seccion>

      <Seccion titulo="Categorías" boton="Nueva categoría" alPulsar={categorias.data ? () => abrirCategoria(null) : undefined}>
        <Estado consulta={categorias} />
        {categorias.data?.map((x) => (
          <List.Item
            key={x.id}
            title={x.nombre}
            description={x.activa ? undefined : 'Desactivada'}
            accessibilityRole="button"
            onPress={() => abrirCategoria(x)}
            left={(p) => <List.Icon {...p} icon={x.icono} />}
          />
        ))}
      </Seccion>

      <Seccion titulo="Reglas por comercio" boton="Nueva regla" alPulsar={categorias.data && reglas.data ? () => abrirRegla(null) : undefined}>
        <Estado consulta={reglas} />
        {reglas.data?.length === 0 ? <Text variant="bodyMedium" style={{ padding: 16 }}>No hay reglas. Crea una para clasificar tus compras solas.</Text> : null}
        {reglas.data?.map((r) => (
          <List.Item key={r.id} title={r.patron} description={describir(r)} accessibilityRole="button" onPress={() => abrirRegla(r)} />
        ))}
      </Seccion>

      {conExportacion ? (
        <Seccion titulo="Exportar datos">
          <Exportar />
        </Seccion>
      ) : null}

      <Seccion titulo="Privacidad">
        <List.Item
          title="Privacidad y datos"
          description="Qué se guarda, dónde y cómo exportarlo o borrarlo"
          accessibilityRole="link"
          onPress={() => router.push('/privacidad')}
          left={(p) => <List.Icon {...p} icon="shield-lock-outline" />}
          right={(p) => <List.Icon {...p} icon="chevron-right" />}
        />
      </Seccion>

      {categoria !== undefined ? <FormularioCategoria categoria={categoria} alCerrar={() => abrirCategoria(undefined)} /> : null}
      {regla !== undefined ? (
        <FormularioRegla regla={regla} descripcion={regla ? describir(regla) : ''} categorias={categorias.data ?? []} alCerrar={() => abrirRegla(undefined)} />
      ) : null}
    </ScrollView>
  );
}

function Seccion({ titulo, boton, alPulsar, children }: { titulo: string; boton?: string; alPulsar?: () => void; children: ReactNode }) {
  const c = useColores();
  return (
    <View style={{ backgroundColor: c.surface, borderRadius: 16, paddingVertical: 4 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 16, paddingRight: 8, minHeight: 48 }}>
        <Text variant="titleMedium" accessibilityRole="header" style={{ fontWeight: '700' }}>
          {titulo}
        </Text>
        {boton ? (
          <Button icon="plus" disabled={!alPulsar} onPress={alPulsar}>
            {boton}
          </Button>
        ) : null}
      </View>
      {children}
    </View>
  );
}
