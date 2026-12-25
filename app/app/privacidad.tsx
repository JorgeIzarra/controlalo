import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Text } from 'react-native-paper';

import { Titulo } from '../src/componentes/Titulo';
import { useColores } from '../src/tema';

// Pública (sin sesión): es la URL de política de privacidad que pide Google al publicar el cliente OAuth.
// Si cambias este texto, cambia también docs/privacidad.md.
export default function Privacidad() {
  const c = useColores();
  const volver = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={{ padding: 16, gap: 12, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
      <Titulo texto="Privacidad y datos">
        <Button icon="arrow-left" onPress={volver}>
          Volver
        </Button>
      </Titulo>
      <Text variant="bodyLarge">
        Controlalo es una app personal. Cada instalación es independiente: los datos viven en la cuenta de Azure de quien la
        administra, y solo entran las cuentas de Google que esa persona autoriza. Nadie más, tampoco quien escribió el código, tiene
        acceso.
      </Text>

      <Bloque titulo="Qué se guarda">
        <Punto>Por cada compra: fecha, comercio, monto, moneda, últimos 4 dígitos de la tarjeta, tipo de compra, estado, categoría y la nota que escribas.</Punto>
        <Punto>Si un aviso del banco no se puede leer: solo su identificador, la fecha y el asunto. Nunca el cuerpo del correo.</Punto>
        <Punto>Tus categorías, reglas y presupuestos.</Punto>
        <Punto>No se guarda tu nombre, tu foto, tu contraseña ni el contenido de tus correos.</Punto>
      </Bloque>

      <Bloque titulo="De dónde salen">
        <Punto>Un script corre dentro de tu propia cuenta de Google, lee los avisos de compra del banco y envía solo los campos de arriba. La app nunca pide acceso a tu Gmail.</Punto>
        <Punto>Los gastos que agregas a mano.</Punto>
      </Bloque>

      <Bloque titulo="Dónde se guardan y quién los ve">
        <Punto>En una base de datos de Azure de la persona que administra esta instalación, en la región que eligió.</Punto>
        <Punto>Para entrar, Google confirma tu identidad; la app solo comprueba que tu cuenta esté autorizada.</Punto>
        <Punto>Si conectas Claude, lo que Claude consulta se envía a Anthropic. Claude solo puede leer, y nunca recibe tarjetas, identificadores de Gmail ni notas.</Punto>
        <Punto>No se venden ni se comparten datos con nadie, y no hay publicidad.</Punto>
      </Bloque>

      <Bloque titulo="Cookies">
        <Punto>No se usan cookies, ni analítica, ni rastreo. En la web, la sesión vive en la pestaña y se borra al cerrarla; en el teléfono, en el almacenamiento seguro del sistema.</Punto>
      </Bloque>

      <Bloque titulo="Tus opciones">
        <Punto>Exportar todo: en la web, Ajustes → Exportar datos (CSV o JSON).</Punto>
        <Punto>Corregir: puedes recategorizar, excluir o anotar cualquier movimiento, y borrar los que agregaste a mano.</Punto>
        <Punto>Dejar de enviar datos: quita el disparador del script en script.google.com y retira su acceso en la configuración de tu cuenta de Google.</Punto>
        <Punto>Borrar todo: quien administra la instalación puede eliminar el grupo de recursos de Azure, y con él todos los datos.</Punto>
      </Bloque>

      <Text variant="bodyMedium" style={{ color: c.onSurfaceVariant, paddingBottom: 24 }}>
        ¿Dudas? Escríbele a la persona que administra esta instalación.
      </Text>
    </ScrollView>
  );
}

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  const c = useColores();
  return (
    <View style={{ backgroundColor: c.surface, borderRadius: 16, padding: 16, gap: 8 }}>
      <Text variant="titleMedium" accessibilityRole="header" style={{ fontWeight: '700' }}>
        {titulo}
      </Text>
      {children}
    </View>
  );
}

function Punto({ children }: { children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Text variant="bodyMedium">•</Text>
      <Text variant="bodyMedium" style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}
