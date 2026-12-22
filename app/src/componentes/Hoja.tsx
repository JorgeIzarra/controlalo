import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, ScrollView, View } from 'react-native';
import { IconButton, Text } from 'react-native-paper';

import { useColores } from '../tema';

/** Formulario encima de la pantalla. Se monta solo mientras está abierto. */
export function Hoja({ titulo, alCerrar, children }: { titulo: string; alCerrar: () => void; children: ReactNode }) {
  const c = useColores();
  return (
    <Modal transparent animationType="slide" onRequestClose={alCerrar}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' }}>
        <View style={{ maxHeight: '92%', width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingTop: 8 }}>
            <Text variant="titleLarge" accessibilityRole="header" style={{ flex: 1 }}>
              {titulo}
            </Text>
            <IconButton icon="close" accessibilityLabel="Cerrar" onPress={alCerrar} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 12 }}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
