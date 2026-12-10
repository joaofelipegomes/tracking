import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { espaco, raio, useEstilos, type Cores } from '@/constants/theme';
import { useFotoPerfil } from '@/hooks/useFotoPerfil';
import { useEstante } from '@/hooks/useLocalData';

export default function PerfilScreen() {
  const styles = useEstilos(criarEstilos);
  const { foto, escolher, remover } = useFotoPerfil();
  const todos = useEstante({});
  const totalVi = todos.filter((i) => i.status === 'vi').length;
  const totalQuero = todos.length - totalVi;

  return (
    // ScrollView "automatic": no iOS o cabeçalho é transparente e o sistema
    // empurra o conteúdo para baixo dele.
    <ScrollView
      style={styles.tela}
      contentContainerStyle={styles.conteudo}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Pressable
        onPress={escolher}
        accessibilityRole="button"
        accessibilityLabel={foto ? 'Trocar foto de perfil' : 'Escolher foto de perfil'}
      >
        <Avatar foto={foto} tamanho={120} />
      </Pressable>

      <View style={styles.botoes}>
        <Pressable onPress={escolher} style={styles.botao}>
          <Text style={styles.botaoTexto}>{foto ? 'Trocar foto' : 'Escolher foto'}</Text>
        </Pressable>
        {foto && (
          <Pressable onPress={remover} style={styles.botaoSecundario}>
            <Text style={styles.botaoSecundarioTexto}>Remover</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.numeros}>
        <Numero valor={totalVi} rotulo={totalVi === 1 ? 'visto' : 'vistos'} />
        <Numero valor={totalQuero} rotulo="na lista" />
      </View>
    </ScrollView>
  );
}

function Numero({ valor, rotulo }: { valor: number; rotulo: string }) {
  const styles = useEstilos(criarEstilos);
  return (
    <View style={styles.numero}>
      <Text style={styles.numeroValor}>{valor}</Text>
      <Text style={styles.numeroRotulo}>{rotulo}</Text>
    </View>
  );
}

const criarEstilos = (cores: Cores) =>
  StyleSheet.create({
    tela: { flex: 1, backgroundColor: cores.fundo },
    conteudo: {
      alignItems: 'center',
      paddingTop: espaco.xl,
      paddingHorizontal: espaco.l,
      gap: espaco.l,
    },
    botoes: { flexDirection: 'row', gap: espaco.s },
    botao: {
      backgroundColor: cores.primaria,
      borderRadius: raio.m,
      paddingHorizontal: 18,
      paddingVertical: 10,
    },
    botaoTexto: { color: cores.sobrePrimaria, fontWeight: '700' },
    botaoSecundario: {
      borderWidth: 1,
      borderColor: cores.borda,
      backgroundColor: cores.superficie,
      borderRadius: raio.m,
      paddingHorizontal: 18,
      paddingVertical: 10,
    },
    botaoSecundarioTexto: { color: cores.texto, fontWeight: '700' },
    numeros: { flexDirection: 'row', gap: espaco.xl, marginTop: espaco.m },
    numero: { alignItems: 'center' },
    numeroValor: { fontSize: 24, fontWeight: '700', color: cores.texto },
    numeroRotulo: { fontSize: 13, color: cores.textoSuave },
  });
