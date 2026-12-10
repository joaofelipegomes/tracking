import { Ionicons } from '@expo/vector-icons';
import { Link, router, Stack, useLocalSearchParams } from 'expo-router';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Estrelas } from '@/components/Estrelas';
import { Poster } from '@/components/Poster';
import { iconeCheio, INFO_CATEGORIA, useCorCategoria } from '@/constants/categorias';
import { espaco, raio, useEstilos, type Cores } from '@/constants/theme';
import { useEstante } from '@/hooks/useLocalData';
import type { ShelfItem } from '@/lib/db/estante';
import { dataCurta, diasAte } from '@/lib/formatar';
import type { Categoria } from '@/types/evento';

/** Uma categoria da estante, em fileiras: o que a pessoa quer ver e o que já viu. */
export default function CategoriaScreen() {
  const styles = useEstilos(criarEstilos);
  const { id } = useLocalSearchParams<{ id: string }>();
  const categoria = (id in INFO_CATEGORIA ? id : 'teatro') as Categoria;
  const info = INFO_CATEGORIA[categoria];
  const itens = useEstante({ categoria });

  // Quero ver: os com data marcada primeiro, do mais próximo ao mais distante.
  const quero = itens
    .filter((i) => i.status === 'quero_ver')
    .sort((a, b) => (a.data_evento ?? '9999').localeCompare(b.data_evento ?? '9999'));
  const feitos = itens.filter((i) => i.status === 'vi');

  return (
    <>
      <Stack.Screen options={{ title: info.nome }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.conteudo}
      >
        {itens.length === 0 ? (
          <Vazio categoria={categoria} />
        ) : (
          <>
            <Fileira
              titulo={info.rotuloQuero}
              subtitulo="Não perca as próximas datas."
              itens={quero}
            />
            <Fileira titulo={info.rotuloFeito} subtitulo="Sua história até aqui." itens={feitos} />
          </>
        )}
      </ScrollView>
    </>
  );
}

function Fileira(props: { titulo: string; subtitulo: string; itens: ShelfItem[] }) {
  const styles = useEstilos(criarEstilos);
  if (props.itens.length === 0) return null;
  return (
    <View style={styles.fileira}>
      <View style={styles.fileiraTopo}>
        <Text style={styles.fileiraTitulo}>{props.titulo}</Text>
        <Text style={styles.fileiraSubtitulo}>{props.subtitulo}</Text>
      </View>
      <FlatList
        horizontal
        data={props.itens}
        keyExtractor={(i) => i.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.fileiraLista}
        renderItem={({ item }) => <CapaComLegenda item={item} />}
      />
    </View>
  );
}

function CapaComLegenda({ item }: { item: ShelfItem }) {
  const styles = useEstilos(criarEstilos);
  const legenda =
    item.status === 'quero_ver'
      ? (diasAte(item.data_evento) ?? dataCurta(item.data_evento) ?? item.cidade)
      : null;
  return (
    <Link href={{ pathname: '/item/[id]', params: { id: item.id } }} asChild>
      <Pressable style={styles.capaItem} accessibilityLabel={item.titulo}>
        <Poster uri={item.poster_url} titulo={item.titulo} style={styles.capa} />
        <Text style={styles.capaTitulo} numberOfLines={1}>
          {item.titulo}
        </Text>
        {legenda ? (
          <Text style={styles.capaLegenda} numberOfLines={1}>
            {legenda}
          </Text>
        ) : item.nota != null ? (
          <Estrelas nota={item.nota} tamanho={11} />
        ) : null}
      </Pressable>
    </Link>
  );
}

function Vazio({ categoria }: { categoria: Categoria }) {
  const styles = useEstilos(criarEstilos);
  const info = INFO_CATEGORIA[categoria];
  const { cor, fundo } = useCorCategoria(categoria);
  return (
    <View style={styles.vazio}>
      <View style={[styles.vazioIcone, { backgroundColor: fundo }]}>
        <Ionicons name={iconeCheio(info)} size={34} color={cor} />
      </View>
      <Text style={styles.vazioTitulo}>
        {info.disponivel ? `Nenhum item em ${info.nome}` : `${info.nome} em breve`}
      </Text>
      <Text style={styles.vazioTexto}>
        {info.disponivel
          ? `Busque ${info.plural.toLowerCase()} e marque o que você quer ver ou já viu.`
          : `Ainda não dá para adicionar ${info.plural.toLowerCase()}. Por enquanto, a estante aceita peças de teatro e shows.`}
      </Text>
      {info.disponivel && (
        <Pressable
          onPress={() => router.navigate({ pathname: '/buscar', params: { categoria } })}
          style={[styles.vazioBotao, { backgroundColor: cor }]}
        >
          <Text style={styles.vazioBotaoTexto}>Buscar {info.plural.toLowerCase()}</Text>
        </Pressable>
      )}
    </View>
  );
}

const LARGURA_CAPA = 132;

const criarEstilos = (cores: Cores) =>
  StyleSheet.create({
    conteudo: { paddingVertical: espaco.l, gap: espaco.xl, flexGrow: 1 },
    fileira: { gap: espaco.m },
    fileiraTopo: { paddingHorizontal: espaco.l },
    fileiraTitulo: { fontSize: 20, fontWeight: '700', color: cores.texto },
    fileiraSubtitulo: { fontSize: 13, color: cores.textoSuave, marginTop: 1 },
    fileiraLista: { paddingHorizontal: espaco.l, gap: espaco.m },
    capaItem: { width: LARGURA_CAPA, gap: 2 },
    capa: { width: LARGURA_CAPA, height: LARGURA_CAPA * 1.48, borderRadius: 10, marginBottom: 6 },
    capaTitulo: { fontSize: 13, fontWeight: '600', color: cores.texto },
    capaLegenda: { fontSize: 12, color: cores.textoSuave },
    vazio: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
      paddingBottom: 80,
      gap: 8,
    },
    vazioIcone: {
      width: 72,
      height: 72,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 6,
    },
    vazioTitulo: { fontSize: 18, fontWeight: '700', color: cores.texto, textAlign: 'center' },
    vazioTexto: { fontSize: 14, color: cores.textoSuave, textAlign: 'center', lineHeight: 20 },
    vazioBotao: {
      marginTop: espaco.m,
      borderRadius: raio.pill,
      paddingHorizontal: 20,
      paddingVertical: 11,
    },
    vazioBotaoTexto: { color: '#FFFFFF', fontWeight: '700' },
  });
