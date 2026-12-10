import { useState } from 'react';
import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useEstilos, type Cores } from '@/constants/theme';
import { registrarAspecto, useAspecto } from '@/hooks/useAspecto';

interface Props {
  uri: string | null;
  titulo: string;
  style?: StyleProp<ViewStyle>;
  /** Chamado quando a imagem não carrega (URL quebrada). */
  onFalha?: (uri: string) => void;
}

/**
 * Pôster; sem URL (ou se a imagem falha), mostra o título sobre um fundo neutro.
 * Preserva a imagem inteira, com fundo desfocado para imagens horizontais.
 */
export function Poster({ uri, titulo, style, onFalha }: Props) {
  const styles = useEstilos(criarEstilos);
  // Guarda QUAL url falhou: se o card for reaproveitado com outra url, tenta de novo.
  const [urlComFalha, setUrlComFalha] = useState<string | null>(null);
  const falhou = uri !== null && urlComFalha === uri;
  const aspecto = useAspecto(uri);
  const horizontal = typeof aspecto === 'number' && aspecto > 1;

  if (!uri || falhou) {
    return (
      <View style={[styles.base, styles.placeholder, style]}>
        <Text style={styles.titulo} numberOfLines={3}>
          {titulo}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.base, style]}>
      {horizontal && (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={24} accessible={false} />
      )}
      <Image
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        resizeMode="contain"
        onLoad={(e) => {
          const { width, height } = e.nativeEvent.source;
          registrarAspecto(uri, width > 0 && height > 0 ? width / height : null);
        }}
        onError={() => {
          setUrlComFalha(uri);
          onFalha?.(uri);
        }}
        accessibilityLabel={`Pôster de ${titulo}`}
      />
    </View>
  );
}

const criarEstilos = (cores: Cores) =>
  StyleSheet.create({
    base: {
      overflow: 'hidden',
      backgroundColor: cores.skeleton,
    },
    placeholder: {
      backgroundColor: cores.skeleton,
      justifyContent: 'flex-end',
      padding: 10,
    },
    titulo: {
      color: cores.textoSuave,
      fontSize: 12,
      fontWeight: '600',
      lineHeight: 15,
    },
  });
