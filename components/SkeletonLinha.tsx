import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { espaco, useEstilos, type Cores } from '@/constants/theme';

/** Esqueleto de um resultado da busca, enquanto carrega. */
export function SkeletonLinha() {
  const styles = useEstilos(criarEstilos);
  const [opacidade] = useState(() => new Animated.Value(0.5));

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacidade, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacidade, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [opacidade]);

  return (
    <Animated.View style={[styles.linha, { opacity: opacidade }]}>
      <View style={styles.capa} />
      <View style={styles.info}>
        <View style={[styles.barra, { width: '25%' }]} />
        <View style={[styles.barra, styles.grossa, { width: '75%' }]} />
        <View style={[styles.barra, { width: '45%' }]} />
      </View>
      <View style={styles.botao} />
    </Animated.View>
  );
}

const criarEstilos = (cores: Cores) =>
  StyleSheet.create({
    linha: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.m,
      paddingVertical: espaco.m,
    },
    capa: { width: 64, height: 95, borderRadius: 8, backgroundColor: cores.skeleton },
    info: { flex: 1, gap: 8 },
    barra: { height: 10, borderRadius: 5, backgroundColor: cores.skeleton },
    grossa: { height: 16 },
    botao: { width: 28, height: 28, borderRadius: 14, backgroundColor: cores.skeleton },
  });
