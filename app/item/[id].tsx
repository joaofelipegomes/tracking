import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { Estrelas } from '@/components/Estrelas';
import { BotaoVidro } from '@/components/BotaoVidro';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { INFO_CATEGORIA } from '@/constants/categorias';
import { espaco, raio, useCores, useEstilos, type Cores } from '@/constants/theme';
import { useItem } from '@/hooks/useLocalData';
import { abrirLink } from '@/lib/abrirLink';
import { buscarPoster } from '@/lib/api';
import {
  adicionarEvento,
  capaDeOutroItem,
  darNota,
  definirCapa,
  mudarStatus,
  removerItem,
  salvarComentario,
  type ShelfItem,
} from '@/lib/db/estante';
import { dataCurta } from '@/lib/formatar';
import { lerPrevia } from '@/lib/previa';
import type { StatusItem } from '@/lib/sync/types';
import type { Categoria, CategoriaEvento, Evento } from '@/types/evento';

export default function ItemScreen() {
  const cores = useCores();
  const styles = useEstilos(criarEstilos);
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = useItem(id);
  // Resultado da busca que ainda não está na estante.
  const previa = lerPrevia(id);

  if (item === undefined) {
    return <ActivityIndicator style={{ marginTop: 120 }} color={cores.primaria} />;
  }
  if (item === null && !previa) {
    return (
      <View style={styles.naoEncontrado}>
        <Text style={styles.texto}>Este item não está mais na sua estante.</Text>
      </View>
    );
  }

  const categoria = item?.categoria ?? previa!.categoria;
  const evento = item ? lerEvento(item) : previa!.evento;
  // key: ao trocar de item, o comentário em edição recomeça.
  return <Detalhe key={id} id={id} item={item} evento={evento} categoria={categoria} />;
}



/** Itens cuja capa já tentamos recuperar nesta sessão ("id|url"), para não repetir. */
const capasTentadas = new Set<string>();

/**
 * Item sem capa (ou com capa que não carrega): tenta a capa de outro item do
 * mesmo evento na estante (mesma turnê, outra data); se não houver, pede ao
 * servidor uma nova busca. A capa encontrada vai para todos os itens do evento.
 */
function useRecuperarCapa(item: ShelfItem | null) {
  const db = useSQLiteContext();
  const [quebrada, setQuebrada] = useState<string | null>(null);
  const categoria =
    item && (item.categoria === 'teatro' || item.categoria === 'show') ? item.categoria : null;
  const capaQuebrada = item?.poster_url === quebrada ? quebrada : null;
  const precisa =
    item !== null && categoria !== null && (!item.poster_url || capaQuebrada !== null);

  useEffect(() => {
    if (!precisa || !categoria || !item) return;
    const chave = `${item.id}|${item.poster_url ?? ''}`;
    if (capasTentadas.has(chave)) return;
    capasTentadas.add(chave);

    (async () => {
      let capa = capaQuebrada ? null : await capaDeOutroItem(db, categoria, item.titulo, capaQuebrada);
      if (!capa) {
        capa = await buscarPoster({
          nome: item.titulo,
          categoria,
          link: item.link,
        }).catch((e) => {
          console.warn('[capa] nova busca falhou:', e);
          return null;
        });
      }
      if (capa && capa !== capaQuebrada) {
        await definirCapa(db, categoria, item.titulo, capa, capaQuebrada);
      }
    })().catch((e) => console.warn('[capa]', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, precisa, categoria, item?.id, item?.titulo, item?.link, item?.poster_url, capaQuebrada]);

  return setQuebrada;
}

function Detalhe(props: {
  id: string;
  item: ShelfItem | null;
  evento: Evento | null;
  categoria: Categoria;
}) {
  const { id, item, evento, categoria } = props;
  const cores = useCores();
  const styles = useEstilos(criarEstilos);
  const db = useSQLiteContext();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const info = INFO_CATEGORIA[categoria];
  const [comentario, setComentario] = useState(item?.comentario ?? '');
  const [capaPrevia, setCapaPrevia] = useState<string | null>(null);
  const marcarCapaQuebrada = useRecuperarCapa(item);

  const titulo = item?.titulo ?? evento?.nome ?? '';
  const poster = capaPrevia ?? item?.poster_url ?? evento?.poster_url ?? null;
  const link = item?.link ?? evento?.link_ingressos ?? null;
  // Resultados ainda não salvos também precisam recuperar capas ausentes.
  useEffect(() => {
    if (item || poster || (categoria !== 'teatro' && categoria !== 'show')) return;
    let cancelado = false;
    buscarPoster({ nome: titulo, categoria, link })
      .then((url) => { if (!cancelado) setCapaPrevia(url); })
      .catch((erro) => console.warn('[capa] prévia:', erro));
    return () => { cancelado = true; };
  }, [item, poster, categoria, titulo, link]);

  const status = item?.status ?? null;
  const vi = status === 'vi';
  const valido = (t: string | null | undefined) => (t && t !== 'Não informado' ? t : null);
  const meta = [
    dataCurta(item?.data_evento ?? evento?.data_inicio),
    valido(evento?.cidade_estado) ?? item?.cidade,
    valido(evento?.genero),
  ].filter(Boolean);

  const escolherStatus = async (valor: StatusItem) => {
    try {
      if (item) {
        if (item.status !== valor) await mudarStatus(db, id, valor);
      } else if (evento && (categoria === 'teatro' || categoria === 'show')) {
        await adicionarEvento(db, categoria as CategoriaEvento, evento, valor);
      }
    } catch (e) {
      console.error('[estante]', e);
    }
  };

  const abrirMenu = () => {
    const opcoes: Parameters<typeof Alert.alert>[2] = [];
    if (link) opcoes.push({ text: 'Abrir página', onPress: () => abrirLink(link) });
    if (categoria === 'teatro' || categoria === 'show') {
      opcoes.push({ text: 'Atualizar cartaz', onPress: async () => {
        try {
          const capa = await buscarPoster({ nome: titulo, categoria, link });
          if (!capa) { Alert.alert('Cartaz não encontrado', 'Tente novamente mais tarde.'); return; }
          if (item) await definirCapa(db, categoria, titulo, capa, item.poster_url);
          setCapaPrevia(capa);
        } catch {
          Alert.alert('Não foi possível atualizar', 'Tente novamente mais tarde.');
        }
      } });
    }
    if (item) {
      opcoes.push({
        text: 'Remover da estante',
        style: 'destructive',
        onPress: async () => {
          await removerItem(db, item.id);
          router.back();
        },
      });
    }
    opcoes.push({ text: 'Cancelar', style: 'cancel' });
    Alert.alert(titulo, undefined, opcoes);
  };

  const alturaImagem = Math.min(width * 1.5, height * 0.7);
  const escolherNaLista = () => Alert.alert(titulo, 'Na sua estante', [
    { text: info.rotuloQuero, onPress: () => escolherStatus('quero_ver') },
    { text: info.rotuloFeito, onPress: () => escolherStatus('vi') },
    { text: 'Cancelar', style: 'cancel' },
  ]);

  return (
    <KeyboardAvoidingView
      style={styles.tela}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={styles.conteudo}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="never"
      >
        <View style={[styles.arte, { height: alturaImagem }]} pointerEvents="none">
          {poster && (
            <Image
              source={{ uri: poster }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              onError={() => marcarCapaQuebrada(poster)}
              accessibilityLabel={titulo}
            />
          )}
          <LinearGradient
            colors={['rgba(0,0,0,0.12)', 'transparent', 'rgba(17,28,23,0.7)', '#111C17']}
            locations={[0, 0.35, 0.72, 1]}
            style={StyleSheet.absoluteFill}
          />
        </View>
        <View style={[styles.topo, {
          minHeight: height * 0.68,
          paddingTop: Math.max(insets.top + 100, alturaImagem * 0.68),
        }]}>
          <Text style={styles.titulo} accessibilityRole="header">{titulo}</Text>
          {meta.length > 0 && <Text style={styles.meta}>{meta.join(' · ')}</Text>}
          <View style={styles.pilulas}>
            <Pilula
              icone={vi ? 'checkmark-circle' : 'bookmark'}
              rotulo={vi ? info.rotuloFeito : info.rotuloQuero}
              ativa
              vidro
              onPress={escolherNaLista}
            />
            <BotaoVidro
              rotulo="Mais opções" simbolo="ellipsis" apenasIcone
              onPress={abrirMenu}
              style={[styles.pilula, styles.pilulaRedonda]}
              accessibilityLabel="Mais opções"
            >
              <Ionicons name="ellipsis-horizontal" size={24} color="#FFFFFF" />
            </BotaoVidro>
          </View>
        </View>

        <View style={styles.corpo}>
          {valido(evento?.sinopse) && (
            <View style={styles.resumo}>
              <Text style={styles.sinopse}>{evento!.sinopse}</Text>
            </View>
          )}
          {vi && item && (
            <View style={styles.secao}>
              <Text style={styles.secaoTitulo}>Sua nota</Text>
              <Estrelas nota={item.nota} onChange={(n) => darNota(db, item.id, n)} tamanho={32} />
              {item.visto_em && (
                <Text style={styles.textoSuave}>
                  Marcado como visto em {new Date(item.visto_em).toLocaleDateString('pt-BR')}
                </Text>
              )}
            </View>
          )}

          {item && (
            <View style={styles.secao}>
              <Text style={styles.secaoTitulo}>{vi ? 'O que você achou?' : 'Anotações'}</Text>
              <TextInput
                value={comentario}
                onChangeText={setComentario}
                onEndEditing={() => salvarComentario(db, item.id, comentario)}
                onBlur={() => salvarComentario(db, item.id, comentario)}
                placeholder={vi ? 'Escreva sua opinião (opcional)' : 'Com quem ir, lembretes…'}
                placeholderTextColor={cores.textoSuave}
                multiline
                style={styles.input}
                maxLength={2000}
              />
            </View>
          )}


          <View style={styles.bloco}>
            <Text style={styles.blocoTitulo}>Informações</Text>
            <View style={styles.tabela}>
              <Linha rotulo="Local" valor={valido(evento?.local) ?? item?.subtitulo} />
              <Linha rotulo="Cidade" valor={valido(evento?.cidade_estado) ?? item?.cidade} />
              <Linha rotulo="Datas" valor={valido(evento?.datas_horarios) ?? item?.datas_texto} />
              <Linha rotulo="Preço" valor={evento?.preco_estimado} />
              <Linha rotulo="Classificação" valor={evento?.classificacao_indicativa} />
            </View>
          </View>

          {link && (
            <Pressable onPress={() => abrirLink(link)} style={styles.botaoLink}>
              <Ionicons name="open-outline" size={18} color="#FFFFFF" />
              <Text style={[styles.botaoLinkTexto, { color: '#FFFFFF' }]}>
                {evento?.situacao === 'encerrado' ? 'Abrir página' : 'Ver ingressos'}
              </Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Botão em pílula: translúcida sobre a imagem (ativa fica branca) ou sólida sobre o fundo. */
function Pilula(props: {
  icone: 'bookmark' | 'checkmark-circle';
  rotulo: string;
  ativa: boolean;
  /** true: translúcida sobre a imagem; false: sólida sobre o fundo do app. */
  vidro: boolean;
  onPress: () => void;
}) {
  const cores = useCores();
  const styles = useEstilos(criarEstilos);
  const corTexto = props.vidro
    ? props.ativa
      ? '#1C1C1E'
      : '#FFFFFF'
    : props.ativa
      ? cores.fundo
      : cores.texto;
  return (
    <BotaoVidro
      rotulo={props.rotulo}
      simbolo={props.icone === 'bookmark' ? (props.ativa ? 'bookmark.fill' : 'bookmark') : (props.ativa ? 'checkmark.circle.fill' : 'checkmark.circle')}
      onPress={props.onPress}
      selecionado={props.ativa}
      style={[
        styles.pilula,
        !props.vidro && styles.pilulaSolida,
        props.ativa && (props.vidro ? styles.pilulaAtiva : styles.pilulaSolidaAtiva),
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: props.ativa }}
    >
      <Ionicons
        name={props.ativa ? props.icone : `${props.icone}-outline`}
        size={16}
        color={corTexto}
      />
      <Text style={[styles.pilulaTexto, { color: corTexto }]}>{props.rotulo}</Text>
    </BotaoVidro>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string | null | undefined }) {
  const styles = useEstilos(criarEstilos);
  if (!valor) return null;
  return (
    <View style={styles.linha}>
      <Text style={styles.linhaRotulo}>{rotulo}</Text>
      <Text style={styles.linhaValor}>{valor}</Text>
    </View>
  );
}

/** Dados completos do evento guardados no item (null se não for um evento). */
function lerEvento(item: ShelfItem): Evento | null {
  if (item.categoria !== 'teatro' && item.categoria !== 'show') return null;
  try {
    return JSON.parse(item.dados_json) as Evento;
  } catch {
    return null;
  }
}

const criarEstilos = (tema: Cores) => {
  const cores = { ...tema, fundo: '#111C17', superficie: 'rgba(255,255,255,0.09)', texto: '#F5F5F2', textoSuave: '#B6C0B8' };
  return StyleSheet.create({
    tela: { flex: 1, backgroundColor: '#111C17' },
    conteudo: { paddingBottom: 60 },
    naoEncontrado: { padding: 32, paddingTop: 120, alignItems: 'center' },
    texto: { fontSize: 14, color: cores.textoSuave },
    textoSuave: { fontSize: 12, color: cores.textoSuave },
    arte: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden', backgroundColor: '#111C17' },
    topo: { alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: 24, paddingBottom: 28, gap: 12 },
    titulo: {
      fontSize: 34,
      lineHeight: 39,
      letterSpacing: -0.8,
      fontWeight: '600',
      color: '#FFFFFF',
      textAlign: 'center',
    },
    meta: { fontSize: 16, lineHeight: 23, color: 'rgba(255,255,255,0.85)', textAlign: 'center' },
    pilulas: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 18 },
    pilula: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 50,
      paddingHorizontal: 16,
      borderRadius: raio.pill,
      backgroundColor: 'rgba(255,255,255,0.2)',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.35)',
    },
    pilulaAtiva: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
    pilulaSolida: { backgroundColor: cores.superficie, borderColor: cores.superficie },
    pilulaSolidaAtiva: { backgroundColor: cores.texto, borderColor: cores.texto },
    pilulaRedonda: { width: 50, paddingHorizontal: 0, justifyContent: 'center' },
    pilulaTexto: { fontSize: 17, fontWeight: '600' },
    corpo: { paddingTop: espaco.xl, paddingHorizontal: espaco.l, gap: espaco.xl },
    secao: {
      backgroundColor: cores.superficie,
      borderRadius: 16,
      padding: espaco.l,
      gap: espaco.s,
    },
    secaoTitulo: { fontSize: 15, fontWeight: '700', color: cores.texto },
    input: {
      minHeight: 80,
      textAlignVertical: 'top',
      fontSize: 15,
      color: cores.texto,
      lineHeight: 21,
    },
    bloco: { gap: espaco.s },
    blocoTitulo: { fontSize: 20, fontWeight: '700', color: cores.texto },
    resumo: { padding: 18, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.15)' },
    sinopse: { fontSize: 17, color: '#F5F5F2', lineHeight: 25 },
    tabela: { backgroundColor: cores.superficie, borderRadius: 16, paddingHorizontal: espaco.l },
    linha: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: espaco.l,
      paddingVertical: espaco.m,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: cores.borda,
    },
    linhaRotulo: { fontSize: 15, color: cores.textoSuave },
    linhaValor: { fontSize: 15, color: cores.texto, flex: 1, textAlign: 'right' },
    botaoLink: {
      flexDirection: 'row',
      gap: 6,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: cores.superficie,
      borderRadius: raio.pill,
      paddingVertical: 13,
    },
    botaoLinkTexto: { fontWeight: '700', fontSize: 15 },
  });
};
