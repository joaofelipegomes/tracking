import { Ionicons } from '@expo/vector-icons';
import { Image, StyleSheet, View } from 'react-native';

import { useCores, useEstilos, type Cores } from '@/constants/theme';

/** Foto de perfil redonda; sem foto, mostra um ícone de pessoa. */
export function Avatar({ foto, tamanho }: { foto: string | null; tamanho: number }) {
  const cores = useCores();
  const styles = useEstilos(criarEstilos);
  const forma = { width: tamanho, height: tamanho, borderRadius: tamanho / 2 };
  if (foto) return <Image source={{ uri: foto }} style={[styles.base, forma]} />;
  return (
    <View style={[styles.base, styles.vazio, forma]}>
      <Ionicons name="person" size={tamanho * 0.55} color={cores.primaria} />
    </View>
  );
}

const criarEstilos = (cores: Cores) =>
  StyleSheet.create({
    base: { borderWidth: 1, borderColor: cores.borda },
    vazio: {
      backgroundColor: cores.primariaSuave,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
