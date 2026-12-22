import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, ScrollView, View } from 'react-native';
import { IconButton, Text } from 'react-native-paper';

import { useColores } from '../tema';

/** Formulario encima de la pantalla. Se monta solo mientras está abierto. */
export function Hoja({ titulo, ocupado, alCerrar, children }: { titulo: string; ocupado?: boolean; alCerrar: () => void; children: ReactNode }) {
  const c = useColores();
  // Mientras guarda no se cierra: el resultado y el error llegan a esta hoja.
  const cerrar = () => {
    if (!ocupado) alCerrar();
  };
  return (
    <Modal transparent animationType="slide" onRequestClose={cerrar}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' }}>
        <View style={{ maxHeight: '92%', width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingTop: 8 }}>
            <Text variant="titleLarge" accessibilityRole="header" style={{ flex: 1 }}>
              {titulo}
            </Text>
            <IconButton icon="close" accessibilityLabel="Cerrar" disabled={ocupado} onPress={cerrar} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 12 }}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
