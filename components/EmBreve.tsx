import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import type { InfoCategoria } from '@/constants/categorias';
import { raio, useCores, useEstilos, type Cores } from '@/constants/theme';

/** Tela das categorias que ainda não têm busca. */
export function EmBreve({ categoria }: { categoria: InfoCategoria }) {
  const cores = useCores();
  const styles = useEstilos(criarEstilos);
  return (
    <View style={styles.tela}>
      <View style={styles.icone}>
        <Ionicons name={categoria.icone} size={40} color={cores.primaria} />
      </View>
      <Text style={styles.titulo}>{categoria.nome} em breve</Text>
      <Text style={styles.texto}>
        Logo você vai poder buscar {categoria.plural.toLowerCase()}, marcar o que{' '}
        {categoria.rotuloFeito.toLowerCase()} e dar sua nota, tudo na mesma estante.
      </Text>
    </View>
  );
}

const criarEstilos = (cores: Cores) =>
  StyleSheet.create({
    tela: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
      gap: 10,
    },
    icone: {
      width: 84,
      height: 84,
      borderRadius: raio.pill,
      backgroundColor: cores.primariaSuave,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 6,
    },
    titulo: { fontSize: 20, fontWeight: '700', color: cores.texto },
    texto: {
      fontSize: 15,
      color: cores.textoSuave,
      textAlign: 'center',
      lineHeight: 21,
    },
  });
