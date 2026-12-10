import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useCorCategoria } from '@/constants/categorias';
import { espaco, useEstilos, type Cores } from '@/constants/theme';
import type { EstadoNaEstante } from '@/lib/db/estante';
import { dataCurta } from '@/lib/formatar';
import type { CategoriaEvento, Evento } from '@/types/evento';
import { Poster } from './Poster';

interface Props {
  evento: Evento;
  categoria: CategoriaEvento;
  /** Estado na estante (undefined = ainda não está). */
  naEstante?: EstadoNaEstante;
  /** Toque na linha: abre o detalhe. */
  onAbrir: (evento: Evento) => void;
  /** Botão redondo: adiciona à lista "quero ver". */
  onAdicionar: (evento: Evento) => void;
}

/** Resultado da busca: capa, tipo colorido, título e data; botão "+" à direita. */
function ResultadoLinhaBase({ evento, categoria, naEstante, onAbrir, onAdicionar }: Props) {
  const styles = useEstilos(criarEstilos);
  const { cor } = useCorCategoria(categoria);
  const rotulo =
    evento.genero && evento.genero !== 'Não informado'
      ? evento.genero
      : categoria === 'show'
        ? 'Show'
        : 'Teatro';
  const quando = dataCurta(evento.data_inicio) ?? evento.datas_horarios;
  const onde = [evento.local, evento.cidade_estado]
    .filter((t) => t && t !== 'Não informado')
    .join(' · ');
  const encerrado = evento.situacao === 'encerrado';

  return (
    <Pressable
      onPress={() => onAbrir(evento)}
      style={({ pressed }) => [styles.linha, pressed && styles.pressionado]}
      accessibilityRole="button"
      accessibilityLabel={evento.nome}
    >
      <Poster uri={evento.poster_url} titulo={evento.nome} style={styles.capa} />

      <View style={styles.info}>
        <Text style={[styles.rotulo, { color: cor }]} numberOfLines={1}>
          {rotulo.toUpperCase()}
        </Text>
        <Text style={styles.titulo} numberOfLines={2}>
          {evento.nome}
        </Text>
        <Text style={styles.detalhe} numberOfLines={1}>
          {quando}
          {encerrado ? ' · já passou' : ''}
        </Text>
        {onde ? (
          <Text style={styles.detalhe} numberOfLines={1}>
            {onde}
          </Text>
        ) : null}
      </View>

      <Pressable
        onPress={() => (naEstante ? onAbrir(evento) : onAdicionar(evento))}
        hitSlop={10}
        style={[styles.botao, { backgroundColor: cor }]}
        accessibilityRole="button"
        accessibilityLabel={naEstante ? 'Já está na estante' : 'Adicionar à estante'}
      >
        <Ionicons
          name={naEstante ? (naEstante.status === 'vi' ? 'checkmark' : 'bookmark') : 'add'}
          size={naEstante ? 15 : 19}
          color="#FFFFFF"
        />
      </Pressable>
    </Pressable>
  );
}

export const ResultadoLinha = memo(ResultadoLinhaBase);

const criarEstilos = (cores: Cores) =>
  StyleSheet.create({
    linha: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.m,
      paddingVertical: espaco.m,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: cores.borda,
    },
    pressionado: { opacity: 0.7 },
    capa: { width: 64, height: 95, borderRadius: 8 },
    info: { flex: 1, gap: 2 },
    rotulo: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
    titulo: { fontSize: 17, fontWeight: '700', color: cores.texto },
    detalhe: { fontSize: 13, color: cores.textoSuave },
    botao: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
