/**
 * POST /api/search
 *
 * Roda SOMENTE no servidor. As chaves (GEMINI_API_KEY, TAVILY_API_KEY) são lidas
 * de process.env aqui e nunca chegam ao bundle do app.
 *
 * Body: { query: string, categoria?: 'teatro' | 'show' } (padrão: teatro)
 *
 * Fluxo:
 *   1. Tavily: duas buscas (web aberta + sites de ingresso), com imagens.
 *   1b. Lê as páginas dos sites de ingresso (datas, local e preço completos).
 *   2. Gemini (Structured Output): extrai os eventos em JSON estrito, só com dados reais.
 *   3. Pôster: casa cada evento com uma imagem da Tavily; se não houver, tenta og:image.
 */
import type {
  ApiError,
  CategoriaEvento,
  Evento,
  EventoExtraido,
  ExtracaoIA,
  SearchRequest,
  SearchResponse,
  SituacaoEvento,
} from '@/types/evento';
import {
  buscarOgPoster,
  buscarPosterGoogle,
  lerImagensTavily,
  melhorPosterPara,
  normalizarTexto,
  preferirPoster,
  separarPorFormato,
  type TavilyImagem,
} from '@/server/imagens';
import {
  SITES_DE_INGRESSO,
  decodificarEntidades,
  ehSiteDeIngresso,
  fetchComTimeout,
  hostDe,
  isHttpUrl,
  normalizarUrl,
} from '@/server/web';

/** O que muda entre teatro e shows: as buscas e o que a IA deve procurar. */
interface ConfigCategoria {
  /** Busca na web aberta (notícias, perfis, temporadas passadas). */
  buscaAberta: (q: string) => string;
  /** Busca restrita aos sites de ingresso. */
  buscaIngressos: (q: string) => string;
  /** Descrição do que extrair, para a IA. */
  oQue: string;
  /** Regras específicas da categoria, para a IA. */
  regras: string;
  nadaEncontrado: (q: string) => string;
}

const CONFIG: Record<CategoriaEvento, ConfigCategoria> = {
  teatro: {
    buscaAberta: (q) => `${q} peça teatral elenco direção`,
    buscaIngressos: (q) => `${q} teatro`,
    oQue: 'espetáculos teatrais (peças, musicais, stand-up, infantis, dança)',
    regras: `- "nome": nome da peça.
- "local": teatro ou espaço cultural.
- "sinopse": do que trata a peça.`,
    nadaEncontrado: (q) =>
      `Não encontramos espetáculos para "${q}". Tente outro nome, gênero ou cidade.`,
  },
  show: {
    buscaAberta: (q) => `${q} show turnê apresentação`,
    buscaIngressos: (q) => `${q} show`,
    oQue: 'shows e apresentações musicais (shows de artistas e bandas, turnês, festivais)',
    regras: `- "nome": artista ou banda e, se houver, o nome da turnê/festival (ex.: "Liniker — Caju Tour"). Festivais: o nome do festival.
- "local": casa de show, estádio, arena ou espaço.
- "sinopse": o que é o show (turnê, álbum, participações, line-up do festival).
- "genero": gênero musical.
- Cada data de uma turnê (dia/cidade) é um item separado.`,
    nadaEncontrado: (q) =>
      `Não encontramos shows para "${q}". Tente outro artista, gênero ou cidade.`,
  },
};

const CATEGORIAS_VALIDAS = Object.keys(CONFIG) as CategoriaEvento[];

const TAVILY_URL = 'https://api.tavily.com/search';
// O Google aposenta modelos com frequência: troque via GEMINI_MODEL no .env, sem mexer no código.
const GEMINI_MODEL_PADRAO = 'gemini-3.5-flash-lite';
// Usados quando o principal está sobrecarregado (503), comum no plano gratuito.
// (gemini-2.5-flash-lite responde 404 para contas novas.)
const GEMINI_MODELOS_RESERVA = ['gemini-3.1-flash-lite', 'gemini-3.6-flash'];
const GEMINI_TENTATIVAS_POR_MODELO = 2;
const GEMINI_PRAZO_TOTAL_MS = 55_000;
const geminiUrl = (modelo: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`;

const QUERY_MIN = 2;
const QUERY_MAX = 200;
const MAX_RESULTADOS = 10;
const MAX_FONTES = 14;
const TIMEOUT_TAVILY_MS = 15_000;
const TIMEOUT_GEMINI_MS = 30_000;

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function POST(request: Request): Promise<Response> {
  const geminiKey = process.env.GEMINI_API_KEY;
  const tavilyKey = process.env.TAVILY_API_KEY;
  if (!geminiKey || !tavilyKey) {
    console.error('[search] GEMINI_API_KEY ou TAVILY_API_KEY não configuradas');
    return erro(500, 'O servidor de busca não está configurado.');
  }

  let body: Partial<SearchRequest>;
  try {
    body = await request.json();
  } catch {
    return erro(400, 'Corpo da requisição inválido.');
  }

  const query = typeof body.query === 'string' ? body.query.trim() : '';
  if (query.length < QUERY_MIN || query.length > QUERY_MAX) {
    return erro(400, `Digite entre ${QUERY_MIN} e ${QUERY_MAX} caracteres.`);
  }

  const categoria = body.categoria ?? 'teatro';
  if (!CATEGORIAS_VALIDAS.includes(categoria)) {
    return erro(400, 'Categoria de busca inválida.');
  }
  const config = CONFIG[categoria];

  // Passo 1: busca web + imagens
  let tavily: TavilyResposta;
  try {
    tavily = await buscarTavily(query, config, tavilyKey);
  } catch (e) {
    console.error('[search] Tavily falhou:', e);
    return erro(502, 'Não foi possível pesquisar agora. Tente novamente em instantes.');
  }

  if (tavily.results.length === 0) {
    return Response.json(semResultados(query, config));
  }

  // Passo 1b: o trecho da Tavily costuma cortar datas e preços. Nos sites de
  // ingresso, lê a página em si (como o ChatGPT faz ao navegar).
  tavily.results = await enriquecerComPaginas(tavily.results);

  // Passo 2: extração estruturada
  let extracao: ExtracaoIA;
  try {
    extracao = await extrairComGemini(query, config, tavily, geminiKey);
  } catch (e) {
    console.error('[search] Gemini falhou:', e);
    return erro(502, 'Não foi possível organizar os resultados agora. Tente novamente.');
  }

  // Remove eventos cujo link não veio da busca (a IA não pode inventar links).
  const eventos = filtrarLinksReais(extracao.resultados, tavily.results).slice(0, MAX_RESULTADOS);
  if (!extracao.encontrado || eventos.length === 0) {
    return Response.json({
      encontrado: false,
      mensagem: extracao.mensagem || semResultados(query, config).mensagem,
      resultados: [],
    } satisfies SearchResponse);
  }

  // Passo 3: pôster
  const comPoster = await anexarPosters(eventos, tavily.images, categoria);

  return Response.json({
    encontrado: true,
    mensagem: extracao.mensagem,
    resultados: comPoster,
  } satisfies SearchResponse);
}

function erro(status: number, mensagem: string): Response {
  return Response.json({ erro: mensagem } satisfies ApiError, { status });
}

function semResultados(query: string, config: ConfigCategoria): SearchResponse {
  return { encontrado: false, mensagem: config.nadaEncontrado(query), resultados: [] };
}

// ---------------------------------------------------------------------------
// Passo 1: Tavily
// ---------------------------------------------------------------------------

interface TavilyResultado {
  title: string;
  url: string;
  content: string;
  /** Texto visível da página, lido por nós (só em sites de ingresso). */
  pagina?: string;
}

interface TavilyResposta {
  results: TavilyResultado[];
  images: TavilyImagem[];
}

/**
 * Duas buscas em paralelo, juntadas e sem URLs repetidas:
 *  - web aberta: acha também eventos que já passaram (notícias, perfis, agendas);
 *  - sites de ingresso: páginas de evento com datas, local e preço.
 * Com uma só busca genérica, palavras como "teatro ingressos" pesam mais que o
 * nome buscado e a Tavily devolve páginas genéricas.
 */
async function buscarTavily(
  query: string,
  config: ConfigCategoria,
  apiKey: string,
): Promise<TavilyResposta> {
  // 'advanced' (2 créditos cada) é bem mais preciso para nomes pouco conhecidos:
  // nos testes, 'basic' devolvia páginas genéricas sobre teatro.
  const buscas = await Promise.allSettled([
    buscarTavilyUma(config.buscaAberta(query), apiKey),
    buscarTavilyUma(config.buscaIngressos(query), apiKey, SITES_DE_INGRESSO),
  ]);

  const ok = buscas.flatMap((b) => (b.status === 'fulfilled' ? [b.value] : []));
  if (ok.length === 0) {
    throw (buscas[0] as PromiseRejectedResult).reason;
  }

  const urlsVistas = new Set<string>();
  const results = ok
    .flatMap((r) => r.results)
    .filter((r) => {
      const chave = normalizarUrl(r.url);
      if (urlsVistas.has(chave)) return false;
      urlsVistas.add(chave);
      return true;
    })
    .slice(0, MAX_FONTES);

  const imagensVistas = new Set<string>();
  const images = ok
    .flatMap((r) => r.images)
    .filter((img) => !imagensVistas.has(img.url) && imagensVistas.add(img.url));

  return { results, images };
}

async function buscarTavilyUma(
  query: string,
  apiKey: string,
  somenteDominios?: string[],
): Promise<TavilyResposta> {
  const res = await fetchComTimeout(
    TAVILY_URL,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query,
        search_depth: 'advanced',
        // Prioriza resultados do Brasil (sem excluir os de fora).
        country: 'brazil',
        ...(somenteDominios ? { include_domains: somenteDominios } : {}),
        include_images: true,
        // As descrições ajudam a casar cada imagem com a peça certa.
        include_image_descriptions: true,
        max_results: 8,
      }),
    },
    TIMEOUT_TAVILY_MS,
  );

  if (!res.ok) {
    throw new Error(`Tavily HTTP ${res.status}: ${await res.text().catch(() => '')}`);
  }

  const data = (await res.json()) as {
    results?: Partial<TavilyResultado>[];
    images?: unknown;
  };

  const results = (data.results ?? [])
    .filter((r): r is TavilyResultado => typeof r.url === 'string' && isHttpUrl(r.url))
    .map((r) => ({ title: r.title ?? '', url: r.url, content: r.content ?? '' }));

  // Com include_image_descriptions a Tavily devolve objetos; sem, strings.
  const images = lerImagensTavily(data.images);

  return { results, images };
}

// ---------------------------------------------------------------------------
// Passo 1b: leitura das páginas de ingresso
// ---------------------------------------------------------------------------

const MAX_PAGINAS_LIDAS = 5;
const TIMEOUT_PAGINA_MS = 5_000;
const MAX_TEXTO_PAGINA = 2_500;

async function enriquecerComPaginas(results: TavilyResultado[]): Promise<TavilyResultado[]> {
  const alvos = new Set(
    results
      .filter((r) => ehSiteDeIngresso(r.url))
      .slice(0, MAX_PAGINAS_LIDAS)
      .map((r) => r.url),
  );
  return Promise.all(
    results.map(async (r) => {
      if (!alvos.has(r.url)) return r;
      const pagina = await lerTextoDaPagina(r.url);
      return pagina ? { ...r, pagina } : r;
    }),
  );
}

async function lerTextoDaPagina(url: string): Promise<string | null> {
  try {
    const res = await fetchComTimeout(
      url,
      {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TeatroBusca/1.0)', Accept: 'text/html' },
        redirect: 'follow',
      },
      TIMEOUT_PAGINA_MS,
    );
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('html')) return null;
    const html = (await res.text()).slice(0, 600_000);
    const texto = decodificarEntidades(
      html
        .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' '),
    )
      .replace(/\s+/g, ' ')
      .trim();
    return texto.length > 80 ? texto.slice(0, MAX_TEXTO_PAGINA) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Passo 2: Gemini com Structured Output
// ---------------------------------------------------------------------------

function instrucaoDoSistema(config: ConfigCategoria): string {
  return `Você extrai informações de ${config.oQue} a partir de resultados de busca na web.

O usuário quer encontrar eventos tanto em cartaz/futuros quanto os que JÁ ACONTECERAM. Inclua os dois.

Regras obrigatórias:
- Use APENAS informações explícitas nos resultados fornecidos. Nunca invente datas, locais, preços, classificação, descrições ou links.
${config.regras}
- "situacao": compare as datas encontradas com a data de hoje. "em_cartaz" se há apresentações hoje ou no futuro; "encerrado" se todas as datas já passaram; "indefinido" se as fontes não deixam claro.
- "data_inicio" e "data_fim" no formato AAAA-MM-DD. Apresentação de um dia só: as duas iguais. Temporada: primeiro e último dia. Use null quando a data (incluindo o ano) não estiver explícita nem puder ser deduzida com segurança da fonte.
- "link_ingressos" deve ser exatamente uma das URLs fornecidas nos resultados: a página de ingressos se houver; senão (ou se o evento já aconteceu), a melhor página sobre o evento.
- Use null em "classificacao_indicativa" e "preco_estimado" quando a informação não estiver explícita.
- Nos campos de texto obrigatórios sem informação, use "Não informado".
- Liste cada evento uma única vez, mesmo que apareça em vários resultados; combine as informações das fontes.
- Apresentações em DIAS AVULSOS são itens SEPARADOS, um por dia: se a fonte lista datas específicas (ex.: "5/12 às 15h30 no Teatro A" e "6/12 às 18h no Teatro B"), crie um item para cada data, cada um com seu próprio local, horário, preço e link (a página de ingressos daquela data, se houver). Repita nome, sinopse e gênero em cada um.
- Uma TEMPORADA com horários recorrentes (ex.: "sextas e sábados às 21h, até 20/12") é UM item só, com o período em "datas_horarios", "data_inicio" e "data_fim".
- Montagens/edições diferentes (outra companhia ou outro ano) são itens separados.
- O "Conteúdo da página", quando presente, é a página completa do site de ingressos: é a fonte mais confiável para datas, horários, local e preço.
- Quando o usuário busca por um nome, só inclua eventos com esse nome ou claramente relacionados; ignore homônimos que não são eventos (jogos, personagens, empresas).
- Ignore resultados que não sejam eventos da categoria (notícias genéricas, listas sem dados, outros assuntos).
- "sinopse" com no máximo 3 frases, em português.
- Se nada for encontrado, retorne encontrado=false, resultados=[] e uma mensagem amigável em português sugerindo outra busca.
- Se encontrar, retorne encontrado=true e uma "mensagem" curta resumindo o que foi encontrado.`;
}

const CAMPOS_EVENTO = [
  'nome',
  'situacao',
  'sinopse',
  'genero',
  'classificacao_indicativa',
  'local',
  'cidade_estado',
  'datas_horarios',
  'data_inicio',
  'data_fim',
  'preco_estimado',
  'link_ingressos',
] as const satisfies readonly (keyof EventoExtraido)[];

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    encontrado: { type: 'BOOLEAN' },
    mensagem: { type: 'STRING' },
    resultados: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          nome: { type: 'STRING' },
          situacao: { type: 'STRING', enum: ['em_cartaz', 'encerrado', 'indefinido'] },
          sinopse: { type: 'STRING' },
          genero: { type: 'STRING' },
          classificacao_indicativa: { type: 'STRING', nullable: true },
          local: { type: 'STRING' },
          cidade_estado: { type: 'STRING' },
          datas_horarios: { type: 'STRING' },
          data_inicio: { type: 'STRING', nullable: true },
          data_fim: { type: 'STRING', nullable: true },
          preco_estimado: { type: 'STRING', nullable: true },
          link_ingressos: { type: 'STRING' },
        },
        required: CAMPOS_EVENTO,
        propertyOrdering: CAMPOS_EVENTO,
      },
    },
  },
  required: ['encontrado', 'mensagem', 'resultados'],
  propertyOrdering: ['encontrado', 'mensagem', 'resultados'],
} as const;

async function extrairComGemini(
  query: string,
  config: ConfigCategoria,
  tavily: TavilyResposta,
  apiKey: string,
): Promise<ExtracaoIA> {
  const hoje = new Date().toISOString().slice(0, 10);
  const fontes = tavily.results
    .map(
      (r, i) =>
        `[${i + 1}] ${r.title}\nURL: ${r.url}\n${r.content}` +
        (r.pagina ? `\nConteúdo da página: ${r.pagina}` : ''),
    )
    .join('\n\n---\n\n');

  const prompt = `Data de hoje: ${hoje}.
Busca do usuário: "${query}"

Resultados da busca:

${fontes}`;

  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: instrucaoDoSistema(config) }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    },
  });

  // Tenta o modelo principal; se estiver sobrecarregado (503/429) ou fora do ar,
  // espera e tenta de novo, depois passa para os modelos reserva.
  const principal = process.env.GEMINI_MODEL?.trim() || GEMINI_MODEL_PADRAO;
  const modelos = [principal, ...GEMINI_MODELOS_RESERVA.filter((m) => m !== principal)];
  const prazo = Date.now() + GEMINI_PRAZO_TOTAL_MS;
  let ultimoErro: unknown;

  // Rodadas: cada modelo uma vez por rodada. Um modelo sobrecarregado (503)
  // costuma continuar assim por alguns segundos, então é melhor passar logo
  // para o próximo do que insistir nele.
  const indisponiveis = new Set<string>(); // 404: não existe para esta conta
  for (let rodada = 1; rodada <= GEMINI_TENTATIVAS_POR_MODELO; rodada++) {
    if (rodada > 1) await esperar(1_000);
    for (const modelo of modelos) {
      if (indisponiveis.has(modelo)) continue;
      const restante = prazo - Date.now();
      if (restante < 3_000) throw ultimoErro ?? new Error('Gemini: tempo esgotado');

      try {
        return await chamarGemini(modelo, body, apiKey, Math.min(TIMEOUT_GEMINI_MS, restante));
      } catch (e) {
        ultimoErro = e;
        const status = e instanceof GeminiHttpError ? e.status : 0;
        console.warn(`[search] Gemini ${modelo} (rodada ${rodada}) falhou:`, status || e);

        if (status === 400 || status === 401 || status === 403) throw e; // erro nosso/da chave
        if (status === 404) indisponiveis.add(modelo);
      }
    }
  }
  throw ultimoErro;
}

class GeminiHttpError extends Error {
  constructor(
    readonly status: number,
    corpo: string,
  ) {
    super(`Gemini HTTP ${status}: ${corpo.slice(0, 500)}`);
  }
}

async function chamarGemini(
  modelo: string,
  body: string,
  apiKey: string,
  timeoutMs: number,
): Promise<ExtracaoIA> {
  const res = await fetchComTimeout(
    geminiUrl(modelo),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body,
    },
    timeoutMs,
  );

  if (!res.ok) {
    throw new GeminiHttpError(res.status, await res.text().catch(() => ''));
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const texto = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!texto) throw new Error('Gemini retornou resposta vazia');

  return normalizarExtracao(JSON.parse(texto));
}

function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const SITUACOES: SituacaoEvento[] = ['em_cartaz', 'encerrado', 'indefinido'];

/** Defesa extra: mesmo com schema, garante tipos e troca strings vazias por null. */
function normalizarExtracao(bruto: unknown): ExtracaoIA {
  const obj = (bruto ?? {}) as Partial<ExtracaoIA>;
  const texto = (v: unknown, padrao = 'Não informado') =>
    typeof v === 'string' && v.trim() ? v.trim() : padrao;
  const opcional = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

  const resultados = Array.isArray(obj.resultados) ? obj.resultados : [];
  return {
    encontrado: obj.encontrado === true,
    mensagem: texto(obj.mensagem, ''),
    resultados: resultados.map((r) => {
      let inicio = dataIso(r.data_inicio);
      let fim = dataIso(r.data_fim);
      if (inicio && fim && fim < inicio) [inicio, fim] = [fim, inicio];
      const situacaoIA = SITUACOES.includes(r.situacao) ? r.situacao : 'indefinido';
      return {
        nome: texto(r.nome),
        situacao: calcularSituacao(inicio, fim, situacaoIA),
        sinopse: texto(r.sinopse),
        genero: texto(r.genero),
        classificacao_indicativa: opcional(r.classificacao_indicativa),
        local: texto(r.local),
        cidade_estado: texto(r.cidade_estado),
        datas_horarios: texto(r.datas_horarios),
        data_inicio: inicio,
        data_fim: fim,
        preco_estimado: opcional(r.preco_estimado),
        link_ingressos: texto(r.link_ingressos, ''),
      };
    }),
  };
}

/** Aceita só "AAAA-MM-DD" que seja uma data real. */
function dataIso(v: unknown): string | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
}

/** Temporada iniciada há mais que isso, sem data de fim conhecida, é dada como encerrada. */
const DIAS_TEMPORADA_SEM_FIM = 180;

/**
 * A situação vem das datas (calculada aqui, que é mais confiável que a IA).
 * Sem datas, fica a avaliação da IA.
 */
function calcularSituacao(
  inicio: string | null,
  fim: string | null,
  daIA: SituacaoEvento,
): SituacaoEvento {
  // Data de hoje no fuso do Brasil, onde estão as peças.
  const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

  // Com data de fim (inclui apresentação de um dia, em que início = fim).
  if (fim) return fim < hoje ? 'encerrado' : 'em_cartaz';
  // Só com início: futura está em cartaz; muito antiga, encerrada.
  if (inicio) {
    if (inicio >= hoje) return 'em_cartaz';
    const dias = (Date.parse(hoje) - Date.parse(inicio)) / 86_400_000;
    if (dias > DIAS_TEMPORADA_SEM_FIM) return 'encerrado';
  }
  return daIA;
}

/**
 * Aceita o link só se ele for uma das URLs da busca ou estiver no mesmo domínio
 * de uma delas. Peças com link inventado são descartadas.
 */
function filtrarLinksReais(eventos: EventoExtraido[], fontes: TavilyResultado[]): EventoExtraido[] {
  const urls = new Set(fontes.map((f) => normalizarUrl(f.url)));
  const hosts = new Set(fontes.map((f) => hostDe(f.url)).filter(Boolean));

  return eventos.filter((p) => {
    if (!isHttpUrl(p.link_ingressos)) return false;
    return urls.has(normalizarUrl(p.link_ingressos)) || hosts.has(hostDe(p.link_ingressos));
  });
}

// ---------------------------------------------------------------------------
// Passo 3: Pôster
// ---------------------------------------------------------------------------

async function anexarPosters(
  eventos: EventoExtraido[],
  imagens: TavilyImagem[],
  categoria: CategoriaEvento,
): Promise<Evento[]> {
  // Vários cards podem ser a MESMA peça (um por dia de apresentação): eles podem
  // compartilhar pôster. O que não pode é a mesma imagem em peças DIFERENTES.
  const nomeDe = (p: EventoExtraido) => normalizarTexto(p.nome);
  const donoDaImagem = new Map<string, string>(); // imagem -> nome da peça

  // 3a. Tavily: imagem cuja descrição/URL menciona o nome da peça. Prefere em pé,
  // prioriza capas verticais e mantém as alternativas relevantes.
  const porFormato = await separarPorFormato(
    imagens,
    eventos.map((e) => e.nome),
  );
  const escolhidas = eventos.map((evento) => {
    const usadasPorOutras = new Set(
      [...donoDaImagem].filter(([, dono]) => dono !== nomeDe(evento)).map(([img]) => img),
    );
    const melhor = melhorPosterPara(evento.nome, porFormato, usadasPorOutras);
    if (melhor) donoDaImagem.set(melhor.url, nomeDe(evento));
    return melhor;
  });

  // 3b. Fallback em paralelo: og:image da página de ingressos. Só quando a página
  // é de uma peça só: se peças diferentes vêm do mesmo link (lista, matéria de blog),
  // o og:image é a capa da matéria, não o pôster.
  const eventosPorLink = agrupar(eventos, (p) => normalizarUrl(p.link_ingressos), nomeDe);
  const resultado = await Promise.all(
    eventos.map(async (evento, i) => {
      const linkExclusivo = eventosPorLink.get(normalizarUrl(evento.link_ingressos))?.size === 1;
      // Só busca o og:image se a Tavily não deu um pôster vertical.
      const google = await buscarPosterGoogle(evento.nome, categoria);
      const escolhida = google ?? escolhidas[i];
      const og =
        linkExclusivo && (!escolhida || escolhida.formato !== 'retrato')
          ? await buscarOgPoster(evento.link_ingressos)
          : null;
      return { ...evento, poster_url: preferirPoster(escolhida, og)?.url ?? null };
    }),
  );

  // Mesma imagem em peças diferentes é sinal de imagem genérica: descarta.
  const eventosPorImagem = agrupar(resultado, (p) => p.poster_url ?? '', nomeDe);
  const validados = resultado.map((p) =>
    p.poster_url && (eventosPorImagem.get(p.poster_url)?.size ?? 0) > 1
      ? { ...p, poster_url: null }
      : p,
  );

  // Cards do mesmo evento (mesma turnê/peça, só muda a data) usam a mesma capa:
  // quem ficou sem imagem herda a de um "irmão".
  const capaPorNome = new Map<string, string>();
  for (const p of validados) {
    if (p.poster_url && !capaPorNome.has(nomeDe(p))) capaPorNome.set(nomeDe(p), p.poster_url);
  }
  return validados.map((p) =>
    p.poster_url ? p : { ...p, poster_url: capaPorNome.get(nomeDe(p)) ?? null },
  );
}

/** Para cada chave, o conjunto de peças distintas (por nome) que a usam. */
function agrupar<T>(
  itens: T[],
  chave: (item: T) => string,
  nome: (item: T) => string,
): Map<string, Set<string>> {
  const mapa = new Map<string, Set<string>>();
  for (const item of itens) {
    const k = chave(item);
    if (!mapa.has(k)) mapa.set(k, new Set());
    mapa.get(k)!.add(nome(item));
  }
  return mapa;
}
