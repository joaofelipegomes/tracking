/**
 * Tipos compartilhados entre a API route (servidor) e o app (cliente).
 * Este arquivo não pode importar nada específico de servidor nem de React Native.
 */

/** Categorias da estante. Só as de evento ao vivo têm busca implementada por enquanto. */
export type Categoria = 'teatro' | 'show' | 'filme' | 'serie' | 'livro' | 'musica';

/** Categorias com busca por eventos (Tavily + Gemini). */
export type CategoriaEvento = Extract<Categoria, 'teatro' | 'show'>;

/**
 * Situação da temporada/apresentação, calculada pelas datas.
 * 'indefinido' quando as fontes não deixam claro.
 */
export type SituacaoEvento = 'em_cartaz' | 'encerrado' | 'indefinido';

/** Um evento (peça ou show) como a IA extraiu dos resultados da busca. */
export interface EventoExtraido {
  /** Nome da peça, ou artista/turnê do show. */
  nome: string;
  situacao: SituacaoEvento;
  sinopse: string;
  genero: string;
  classificacao_indicativa: string | null;
  /** Teatro, casa de show, estádio ou espaço cultural. */
  local: string;
  cidade_estado: string;
  datas_horarios: string;
  /**
   * Datas em "AAAA-MM-DD". Apresentação de um dia só: início = fim.
   * Temporada: primeiro e último dia. null quando a fonte não informa.
   */
  data_inicio: string | null;
  data_fim: string | null;
  preco_estimado: string | null;
  /** Página de ingressos; em eventos encerrados, a melhor página sobre o evento. */
  link_ingressos: string;
}

/** Evento como chega ao app: com o pôster já resolvido. */
export interface Evento extends EventoExtraido {
  poster_url: string | null;
}

/** Formato estrito que o Gemini devolve (Structured Output). */
export interface ExtracaoIA {
  encontrado: boolean;
  mensagem: string;
  resultados: EventoExtraido[];
}

export interface SearchRequest {
  query: string;
  categoria?: CategoriaEvento;
}

/** Resposta da rota POST /api/search. */
export interface SearchResponse {
  encontrado: boolean;
  mensagem: string;
  resultados: Evento[];
}

export interface ApiError {
  erro: string;
}
