import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { useCores, useEstilos, type Cores } from '@/constants/theme';

interface Props {
  nota: number | null;
  /** Sem onChange, as estrelas são só para exibir. */
  onChange?: (nota: number | null) => void;
  tamanho?: number;
}

/** Nota de 1 a 5. Tocar na estrela já marcada tira a nota. */
export function Estrelas({ nota, onChange, tamanho = 22 }: Props) {
  const cores = useCores();
  const styles = useEstilos(criarEstilos);
  const valor = nota ?? 0;
  return (
    <View style={styles.linha} accessibilityRole={onChange ? 'adjustable' : 'text'}>
      {[1, 2, 3, 4, 5].map((n) => {
        const icone = (
          <Ionicons
            name={valor >= n ? 'star' : valor >= n - 0.5 ? 'star-half' : 'star-outline'}
            size={tamanho}
            color={valor >= n - 0.5 ? cores.destaque : cores.borda}
          />
        );
        if (!onChange) return <View key={n}>{icone}</View>;
        return (
          <Pressable
            key={n}
            onPress={() => onChange(valor === n ? null : n)}
            hitSlop={6}
            accessibilityLabel={`Nota ${n} de 5`}
          >
            {icone}
          </Pressable>
        );
      })}
    </View>
  );
}

const criarEstilos = (cores: Cores) =>
  StyleSheet.create({
    linha: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  });
