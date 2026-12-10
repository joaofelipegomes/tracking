import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/Avatar';
import { Poster } from '@/components/Poster';
import {
  CATEGORIAS,
  iconeCheio,
  useCorCategoria,
  type InfoCategoria,
} from '@/constants/categorias';
import { espaco, useCores, useEstilos, type Cores } from '@/constants/theme';
import { useFotoPerfil } from '@/hooks/useFotoPerfil';
import { useEstante } from '@/hooks/useLocalData';
import type { ShelfItem } from '@/lib/db/estante';
import { diasAte } from '@/lib/formatar';

export default function EstanteScreen() {
  const styles = useEstilos(criarEstilos);
  // Carrega tudo uma vez e separa em memória: a estante de uma pessoa é pequena.
  const todos = useEstante({});
  const { foto } = useFotoPerfil();

  // O que a pessoa quer ver e ainda vai acontecer, do mais próximo ao mais distante.
  const proximos = todos
    .filter((i) => i.status === 'quero_ver' && diasAte(i.data_evento) !== null)
    .sort((a, b) => a.data_evento!.localeCompare(b.data_evento!));

  // Só as categorias que já funcionam (ou que tenham algo salvo).
  const categorias = CATEGORIAS.filter(
    (c) => c.disponivel || todos.some((i) => i.categoria === c.id),
  );

  return (
    <SafeAreaView style={styles.tela} edges={['top']}>
      <ScrollView contentContainerStyle={styles.conteudo}>
        <View style={styles.topo}>
          <Text style={styles.tituloTela}>Estante</Text>
          <Link href="/perfil" asChild>
            <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Perfil">
              <Avatar foto={foto} tamanho={36} />
            </Pressable>
          </Link>
        </View>

        <View style={styles.cartoes}>
          {categorias.map((c) => (
            <CartaoCategoria key={c.id} info={c} itens={todos.filter((i) => i.categoria === c.id)} />
          ))}
        </View>
        {proximos.length > 0 && <Proximos itens={proximos} />}
        {todos.length === 0 && <Vazio />}
      </ScrollView>
    </SafeAreaView>
  );
}

function Proximos({ itens }: { itens: ShelfItem[] }) {
  const styles = useEstilos(criarEstilos);
  return (
    <View style={styles.secao}>
      <Text style={styles.secaoTitulo}>Próximos</Text>
      <FlatList
        horizontal
        data={itens}
        keyExtractor={(i) => i.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.proximosLista}
        renderItem={({ item }) => (
          <Link href={{ pathname: '/item/[id]', params: { id: item.id } }} asChild>
            <Pressable style={styles.proximo} accessibilityLabel={item.titulo}>
              <Poster uri={item.poster_url} titulo={item.titulo} style={styles.proximoCapa} />
              <Text style={styles.proximoTitulo} numberOfLines={1}>
                {item.titulo}
              </Text>
              <Text style={styles.proximoLegenda} numberOfLines={1}>
                {diasAte(item.data_evento)}
              </Text>
            </Pressable>
          </Link>
        )}
      />
    </View>
  );
}

/**
 * Card de uma categoria: ícone e nome à esquerda; à direita, as capas mais
 * recentes em leque, grandes e cortadas pela borda do card.
 */
function CartaoCategoria({ info, itens }: { info: InfoCategoria; itens: ShelfItem[] }) {
  const styles = useEstilos(criarEstilos);
  const { cor, fundo } = useCorCategoria(info.id);
  const legenda =
    itens.length > 0 ? `${itens.length} ${itens.length === 1 ? 'item' : 'itens'}` : 'Vazio';

  return (
    <Link href={{ pathname: '/categoria/[id]', params: { id: info.id } }} asChild>
      <Pressable
        style={({ pressed }) => [styles.cartaoSombra, pressed && styles.pressionado]}
        accessibilityRole="button"
        accessibilityLabel={`${info.nome}, ${legenda}`}
      >
        {/* A sombra fica por fora: o card corta as capas que passam da borda. */}
        <View style={styles.cartao}>
          <View style={styles.cartaoInfo}>
            <View style={[styles.iconeCategoria, { backgroundColor: fundo }]}>
              <Ionicons name={iconeCheio(info)} size={18} color={cor} />
            </View>
            <View>
              <Text style={styles.cartaoNome}>{info.nome}</Text>
              <Text style={styles.cartaoLegenda}>{legenda}</Text>
            </View>
          </View>
          <Leque itens={itens.slice(0, 3)} />
        </View>
      </Pressable>
    </Link>
  );
}

const ALTURA_CARTAO = 132;
const LARGURA_CAPA = 88;
const ALTURA_CAPA = LARGURA_CAPA * 1.48;
/** Da frente (mais recente) para trás: distância da borda direita, altura e giro. */
const POSICOES = [
  { right: 16, top: 30, rotate: '7deg' },
  { right: 60, top: 20, rotate: '-1deg' },
  { right: 104, top: 32, rotate: '-9deg' },
];

function Leque({ itens }: { itens: ShelfItem[] }) {
  const styles = useEstilos(criarEstilos);
  return (
    <>
      {itens.map((item, i) => {
        const p = POSICOES[i];
        return (
          <View
            key={item.id}
            style={[
              styles.capaSombra,
              { right: p.right, top: p.top, zIndex: 3 - i, transform: [{ rotate: p.rotate }] },
            ]}
          >
            <Poster uri={item.poster_url} titulo={item.titulo} style={styles.capa} />
          </View>
        );
      })}
    </>
  );
}

function Vazio() {
  const cores = useCores();
  const styles = useEstilos(criarEstilos);
  return (
    <View style={styles.vazio}>
      <Ionicons name="albums-outline" size={36} color={cores.textoSuave} />
      <Text style={styles.vazioTitulo}>Sua estante está vazia</Text>
      <Text style={styles.vazioTexto}>
        Busque peças e shows e marque o que você já viu ou quer ver.
      </Text>
    </View>
  );
}

const criarEstilos = (cores: Cores) =>
  StyleSheet.create({
    tela: { flex: 1, backgroundColor: cores.fundo },
    conteudo: { paddingTop: espaco.s, paddingBottom: 40, gap: espaco.xl, flexGrow: 1 },
    topo: { paddingHorizontal: espaco.l, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    tituloTela: { fontSize: 32, fontWeight: '700', letterSpacing: -0.8, color: cores.texto },
    secao: { gap: espaco.m },
    secaoTitulo: {
      paddingHorizontal: espaco.l,
      fontSize: 22,
      fontWeight: '700',
      letterSpacing: -0.3,
      color: cores.texto,
    },
    proximosLista: { paddingHorizontal: espaco.l, gap: espaco.m },
    proximo: { width: 112 },
    proximoCapa: { width: 112, height: 112 * 1.48, borderRadius: 10, marginBottom: 6 },
    proximoTitulo: { fontSize: 13, fontWeight: '600', color: cores.texto },
    proximoLegenda: { fontSize: 12, color: cores.textoSuave, marginTop: 1 },
    cartoes: { paddingHorizontal: espaco.l, gap: espaco.m },
    cartaoSombra: {
      borderRadius: 12,
      backgroundColor: cores.cartao,
      shadowColor: '#000',
      shadowOpacity: cores.sombra,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: cores.sombra ? 2 : 0,
    },
    cartao: {
      height: ALTURA_CARTAO,
      borderRadius: 12,
      overflow: 'hidden',
      padding: espaco.l,
    },
    pressionado: { transform: [{ scale: 0.985 }] },
    cartaoInfo: { flex: 1, justifyContent: 'space-between', alignItems: 'flex-start' },
    iconeCategoria: {
      width: 34,
      height: 34,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cartaoNome: { fontSize: 17, fontWeight: '600', color: cores.texto },
    cartaoLegenda: { fontSize: 13, color: cores.textoSuave, marginTop: 2 },
    capaSombra: {
      position: 'absolute',
      width: LARGURA_CAPA,
      height: ALTURA_CAPA,
      borderRadius: 8,
      backgroundColor: cores.skeleton,
      shadowColor: '#000',
      shadowOpacity: 0.25,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
      elevation: 4,
    },
    capa: { width: LARGURA_CAPA, height: ALTURA_CAPA, borderRadius: 8 },
    // Ocupa o espaço abaixo do topo e centraliza; o paddingBottom compensa a altura
    // do topo (foto de perfil), para o texto ficar no meio da tela.
    vazio: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
      paddingBottom: 64,
      gap: 8,
    },
    vazioTitulo: { fontSize: 17, fontWeight: '600', color: cores.texto, textAlign: 'center' },
    vazioTexto: { fontSize: 15, color: cores.textoSuave, textAlign: 'center', lineHeight: 20 },
  });
