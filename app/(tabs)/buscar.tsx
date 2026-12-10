import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmBreve } from '@/components/EmBreve';
import { ResultadoLinha } from '@/components/ResultadoLinha';
import { SkeletonLinha } from '@/components/SkeletonLinha';
import { CATEGORIAS, INFO_CATEGORIA } from '@/constants/categorias';
import { espaco, raio, useCores, useEstilos, type Cores } from '@/constants/theme';
import { useEstadosNaEstante, useHistorico } from '@/hooks/useLocalData';
import { buscarEventos } from '@/lib/api';
import { adicionarEvento, idDoEvento } from '@/lib/db/estante';
import { guardarPrevia } from '@/lib/previa';
import { registrarBusca, removerBusca } from '@/lib/db/searchHistory';
import type { Categoria, CategoriaEvento, Evento } from '@/types/evento';

type Estado =
  | { tipo: 'inicial' }
  | { tipo: 'carregando' }
  | { tipo: 'erro'; mensagem: string }
  | { tipo: 'vazio'; mensagem: string }
  | { tipo: 'resultados'; mensagem: string; eventos: Evento[]; ids: string[] };

function ehCategoria(v: unknown): v is Categoria {
  return typeof v === 'string' && v in INFO_CATEGORIA;
}

export default function BuscarScreen() {
  const cores = useCores();
  const styles = useEstilos(criarEstilos);
  // A categoria vive na URL (/buscar?categoria=show): assim a Estante pode abrir
  // esta aba já numa categoria.
  const params = useLocalSearchParams<{ categoria?: string }>();
  const categoria: Categoria = ehCategoria(params.categoria) ? params.categoria : 'teatro';
  const info = INFO_CATEGORIA[categoria];

  return (
    <SafeAreaView style={styles.tela} edges={['top']}>
      <View style={styles.cabecalho}>
        <Text style={styles.titulo}>Buscar</Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categorias}
        style={styles.categoriasScroll}
      >
        {CATEGORIAS.map((c) => {
          const ativa = c.id === categoria;
          return (
            <Pressable
              key={c.id}
              onPress={() => router.setParams({ categoria: c.id })}
              style={[styles.categoria, ativa && styles.categoriaAtiva]}
              accessibilityRole="tab"
              accessibilityState={{ selected: ativa }}
            >
              <Ionicons
                name={c.icone}
                size={16}
                color={ativa ? cores.fundo : c.disponivel ? cores.texto : cores.textoSuave}
              />
              <Text
                style={[
                  styles.categoriaTexto,
                  !c.disponivel && { color: cores.textoSuave },
                  ativa && { color: cores.fundo },
                ]}
              >
                {c.nome}
              </Text>
              {!c.disponivel && (
                <Text style={[styles.emBreve, ativa && { color: cores.fundo }]}>em breve</Text>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      {info.disponivel ? (
        // key: trocar de categoria recomeça a busca do zero.
        <BuscaDeEventos key={categoria} categoria={categoria as CategoriaEvento} />
      ) : (
        <EmBreve categoria={info} />
      )}
    </SafeAreaView>
  );
}

function BuscaDeEventos({ categoria }: { categoria: CategoriaEvento }) {
  const cores = useCores();
  const styles = useEstilos(criarEstilos);
  const db = useSQLiteContext();
  const info = INFO_CATEGORIA[categoria];
  const historico = useHistorico(categoria);
  const naEstante = useEstadosNaEstante();

  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState<Estado>({ tipo: 'inicial' });
  const ultimaBusca = useRef('');
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const buscar = useCallback(
    async (termo: string) => {
      const query = termo.trim();
      if (query.length < 2) return;

      Keyboard.dismiss();
      setTexto(query);
      ultimaBusca.current = query;

      // Cancela a busca anterior, se o usuário buscar de novo antes de terminar.
      controller.current?.abort();
      const atual = new AbortController();
      controller.current = atual;

      setEstado({ tipo: 'carregando' });
      registrarBusca(db, categoria, query).catch((e) => console.warn('[historico]', e));

      try {
        const res = await buscarEventos(query, categoria, atual.signal);
        if (atual.signal.aborted) return;

        if (!res.encontrado || res.resultados.length === 0) {
          setEstado({ tipo: 'vazio', mensagem: res.mensagem });
          return;
        }

        // Remove duplicatas (mesmo evento, local, cidade e data).
        const todosIds = await Promise.all(res.resultados.map((e) => idDoEvento(categoria, e)));
        const vistos = new Set<string>();
        const eventos: Evento[] = [];
        const ids: string[] = [];
        res.resultados.forEach((e, i) => {
          if (vistos.has(todosIds[i])) return;
          vistos.add(todosIds[i]);
          eventos.push(e);
          ids.push(todosIds[i]);
        });
        if (atual.signal.aborted) return;
        setEstado({ tipo: 'resultados', mensagem: res.mensagem, eventos, ids });
      } catch (e) {
        if (atual.signal.aborted) return;
        setEstado({ tipo: 'erro', mensagem: (e as Error).message });
      }
    },
    [db, categoria],
  );

  /** Toque no resultado: abre o detalhe (da estante, ou a prévia se ainda não está nela). */
  const abrir = useCallback(
    async (evento: Evento) => {
      const id = await idDoEvento(categoria, evento);
      guardarPrevia(id, evento, categoria);
      router.push({ pathname: '/item/[id]', params: { id } });
    },
    [categoria],
  );

  /** Botão "+": guarda na lista de quero ver. */
  const adicionar = useCallback(
    async (evento: Evento) => {
      try {
        await adicionarEvento(db, categoria, evento, 'quero_ver');
      } catch (e) {
        console.error('[estante]', e);
      }
    },
    [db, categoria],
  );

  const chips = [
    ...historico.map((h) => ({
      chave: h.id,
      rotulo: h.query,
      historico: true,
    })),
    ...info.sugestoes
      .filter((s) => !historico.some((h) => h.query.toLowerCase() === s.toLowerCase()))
      .map((s) => ({ chave: s, rotulo: s, historico: false })),
  ];

  return (
    <View style={styles.conteudo}>
      <View style={styles.busca}>
        <Ionicons name="search" size={18} color={cores.textoSuave} />
        <TextInput
          value={texto}
          onChangeText={setTexto}
          onSubmitEditing={() => buscar(texto)}
          placeholder={info.placeholderBusca}
          placeholderTextColor={cores.textoSuave}
          style={styles.input}
          returnKeyType="search"
          autoCorrect={false}
          maxLength={200}
          accessibilityLabel={`Buscar ${info.plural.toLowerCase()}`}
        />
        {estado.tipo === 'carregando' ? (
          <ActivityIndicator color={cores.textoSuave} size="small" />
        ) : texto.length > 0 ? (
          <Pressable onPress={() => setTexto('')} hitSlop={10} accessibilityLabel="Limpar">
            <Ionicons name="close-circle" size={18} color={cores.textoSuave} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        style={styles.chipsScroll}
        keyboardShouldPersistTaps="handled"
      >
        {chips.map((c) => (
          <Pressable
            key={c.chave}
            onPress={() => buscar(c.rotulo)}
            onLongPress={c.historico ? () => removerBusca(db, c.chave) : undefined}
            style={[styles.chip, c.historico && styles.chipHistorico]}
          >
            {c.historico && <Ionicons name="time-outline" size={13} color={cores.textoSuave} />}
            <Text style={styles.chipTexto}>{c.rotulo}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {estado.tipo === 'carregando' && (
        <View style={styles.lista}>
          <SkeletonLinha />
          <SkeletonLinha />
          <SkeletonLinha />
        </View>
      )}

      {estado.tipo === 'inicial' && (
        <Mensagem
          icone={info.icone}
          titulo={
            categoria === 'show' ? 'Qual show você viu ou quer ver?' : 'O que vamos assistir?'
          }
          texto={
            categoria === 'show'
              ? 'Busque pelo artista, banda, festival ou cidade. Shows que já aconteceram também aparecem.'
              : 'Busque pelo nome da peça, gênero ou cidade. Peças que já saíram de cartaz também aparecem.'
          }
        />
      )}

      {estado.tipo === 'vazio' && (
        <Mensagem icone="search-outline" titulo="Nada encontrado" texto={estado.mensagem} />
      )}

      {estado.tipo === 'erro' && (
        <Mensagem
          icone="warning-outline"
          titulo="Ops, algo deu errado"
          texto={estado.mensagem}
          acao={{
            rotulo: 'Tentar de novo',
            onPress: () => buscar(ultimaBusca.current),
          }}
        />
      )}

      {estado.tipo === 'resultados' && (
        <FlatList
          data={estado.eventos}
          keyExtractor={(_, i) => estado.ids[i]}
          contentContainerStyle={styles.lista}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListHeaderComponent={
            estado.mensagem ? <Text style={styles.resumo}>{estado.mensagem}</Text> : undefined
          }
          renderItem={({ item, index }) => (
            <ResultadoLinha
              evento={item}
              categoria={categoria}
              naEstante={naEstante.get(estado.ids[index])}
              onAbrir={abrir}
              onAdicionar={adicionar}
            />
          )}
        />
      )}
    </View>
  );
}

function Mensagem(props: {
  icone: React.ComponentProps<typeof Ionicons>['name'];
  titulo: string;
  texto: string;
  acao?: { rotulo: string; onPress: () => void };
}) {
  const cores = useCores();
  const styles = useEstilos(criarEstilos);
  return (
    <View style={styles.mensagem}>
      <Ionicons name={props.icone} size={44} color={cores.primaria} />
      <Text style={styles.mensagemTitulo}>{props.titulo}</Text>
      <Text style={styles.mensagemTexto}>{props.texto}</Text>
      {props.acao && (
        <Pressable onPress={props.acao.onPress} style={styles.mensagemBotao}>
          <Text style={styles.mensagemBotaoTexto}>{props.acao.rotulo}</Text>
        </Pressable>
      )}
    </View>
  );
}

const criarEstilos = (cores: Cores) =>
  StyleSheet.create({
    tela: { flex: 1, backgroundColor: cores.fundo },
    cabecalho: { paddingHorizontal: espaco.l, paddingTop: espaco.s },
    titulo: {
      fontSize: 34,
      fontWeight: '700',
      color: cores.texto,
      letterSpacing: -0.5,
    },
    categoriasScroll: { flexGrow: 0 },
    categorias: {
      gap: espaco.s,
      paddingHorizontal: espaco.l,
      paddingVertical: espaco.m,
    },
    categoria: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: cores.superficie,
      borderRadius: raio.pill,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    categoriaAtiva: { backgroundColor: cores.texto },
    categoriaTexto: { fontWeight: '600', fontSize: 14, color: cores.texto },
    emBreve: {
      fontSize: 10,
      fontWeight: '700',
      color: cores.destaque,
      textTransform: 'uppercase',
    },
    conteudo: { flex: 1 },
    busca: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.s,
      marginHorizontal: espaco.l,
      paddingHorizontal: espaco.m,
      backgroundColor: cores.superficie,
      borderRadius: 12,
      height: 42,
    },
    input: { flex: 1, fontSize: 17, color: cores.texto, paddingVertical: 0 },
    chipsScroll: { flexGrow: 0 },
    chips: {
      gap: espaco.s,
      paddingHorizontal: espaco.l,
      paddingVertical: espaco.m,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderWidth: 1,
      borderColor: cores.borda,
      borderRadius: raio.pill,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    chipHistorico: { backgroundColor: cores.superficie, borderColor: cores.superficie },
    chipTexto: { color: cores.textoSuave, fontSize: 13, fontWeight: '600' },
    lista: { paddingHorizontal: espaco.l, paddingBottom: 40 },
    resumo: { fontSize: 14, color: cores.textoSuave, marginBottom: espaco.xs },
    mensagem: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
      gap: 8,
    },
    mensagemTitulo: {
      fontSize: 20,
      fontWeight: '700',
      color: cores.texto,
      textAlign: 'center',
    },
    mensagemTexto: {
      fontSize: 15,
      color: cores.textoSuave,
      textAlign: 'center',
      lineHeight: 21,
    },
    mensagemBotao: {
      marginTop: espaco.m,
      backgroundColor: cores.primaria,
      borderRadius: raio.m,
      paddingHorizontal: 20,
      paddingVertical: 12,
    },
    mensagemBotaoTexto: {
      color: cores.sobrePrimaria,
      fontWeight: '700',
      fontSize: 15,
    },
  });
