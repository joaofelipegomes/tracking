/**
 * Pôsteres/capas de eventos (só servidor).
 * Usado pela busca (/api/search) e pela nova tentativa de capa (/api/poster).
 */
import type { CategoriaEvento } from '@/types/evento';
import { formatoDaImagem, type Formato } from './formatoImagem';
import {
  decodeURIComponentSeguro,
  decodificarEntidades,
  ehSiteDeIngresso,
  fetchComTimeout,
  isHttpUrl,
} from './web';

export interface TavilyImagem {
  url: string;
  description: string;
}

const TAVILY_URL = 'https://api.tavily.com/search';
const TIMEOUT_TAVILY_MS = 15_000;
const TIMEOUT_OG_IMAGE_MS = 4_000;
const OG_IMAGE_MAX_BYTES = 300_000;

// prettier-ignore
const STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'no', 'na', 'nos', 'nas',
  'um', 'uma', 'com', 'por', 'para', 'the', 'of', 'and', 'peca', 'teatro', 'musical', 'espetaculo',
]);

export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tokens(texto: string): string[] {
  return normalizarTexto(texto)
    .split(' ')
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

/** Descarta logos, ícones e SVGs, que quase nunca são o pôster. */
export function pareceImagemDePoster(url: string): boolean {
  const u = url.toLowerCase();
  return !/\.svg(\?|$)|favicon|sprite|logo|icon|avatar|placeholder/.test(u);
}

/** Normaliza o campo `images` da Tavily (strings ou objetos com descrição). */
export function lerImagensTavily(bruto: unknown): TavilyImagem[] {
  const lista = Array.isArray(bruto) ? bruto : [];
  return lista
    .map((img: string | Partial<TavilyImagem>) =>
      typeof img === 'string'
        ? { url: img, description: '' }
        : { url: img?.url ?? '', description: img?.description ?? '' },
    )
    .filter((img) => isHttpUrl(img.url) && pareceImagemDePoster(img.url));
}

/**
 * Pontua cada imagem pela fração de palavras do nome do evento que aparecem na
 * descrição ou na URL dela. Só aceita quando a maioria das palavras bate,
 * para não colocar o pôster de outro evento.
 */
export function melhorImagemPara(
  nomeEvento: string,
  imagens: TavilyImagem[],
  usadas: Set<string> = new Set(),
  opcoes: { apenasUrl?: boolean } = {},
): string | null {
  let melhorUrl: string | null = null;
  let melhorScore = 0;

  for (const img of imagens) {
    if (usadas.has(img.url)) continue;
    const alvo = opcoes.apenasUrl
      ? decodeURIComponentSeguro(img.url)
      : `${img.description} ${decodeURIComponentSeguro(img.url)}`;
    const score = semelhanca(nomeEvento, alvo);
    if (score > melhorScore) {
      melhorScore = score;
      melhorUrl = img.url;
    }
  }

  return melhorScore >= LIMIAR_SEMELHANCA ? melhorUrl : null;
}

/**
 * Os cards do app são pôsteres (em pé). Separa as imagens pelo formato real:
 * cartazes verticais têm prioridade. Imagens sem medida ficam por último. Só mede as que citam algum dos nomes, porque medir custa
 * uma requisição por imagem.
 */
export interface ImagensPorFormato {
  retratos: TavilyImagem[];
  quadradas: TavilyImagem[];
  paisagens: TavilyImagem[];
  desconhecidas?: TavilyImagem[];
}

export interface ImagemEscolhida {
  url: string;
  formato: Formato | 'desconhecido';
}

/** Prefere a que tem formato de pôster; entre duas iguais, a primeira. */
export function preferirPoster(
  a: ImagemEscolhida | null,
  b: ImagemEscolhida | null,
): ImagemEscolhida | null {
  const prioridade = { retrato: 0, quadrado: 1, paisagem: 2, desconhecido: 3 };
  if (!a) return b;
  if (!b) return a;
  return prioridade[a.formato] <= prioridade[b.formato] ? a : b;
}

const MAX_IMAGENS_MEDIDAS = 24;

export async function separarPorFormato(
  imagens: TavilyImagem[],
  nomes: string[],
  opcoes: { apenasUrl?: boolean } = {},
): Promise<ImagensPorFormato> {
  const relevantes = imagens
    .filter((img) => {
      const alvo = opcoes.apenasUrl
        ? decodeURIComponentSeguro(img.url)
        : `${img.description} ${decodeURIComponentSeguro(img.url)}`;
      return nomes.some((n) => semelhanca(n, alvo) >= LIMIAR_SEMELHANCA);
    })
    .slice(0, MAX_IMAGENS_MEDIDAS);
  const formatos = await Promise.all(relevantes.map((img) => formatoDaImagem(img.url)));
  return {
    retratos: relevantes.filter((_, i) => formatos[i] === 'retrato'),
    quadradas: relevantes.filter((_, i) => formatos[i] === 'quadrado'),
    paisagens: relevantes.filter((_, i) => formatos[i] === 'paisagem'),
    desconhecidas: relevantes.filter((_, i) => formatos[i] === null),
  };
}

/** Prefere cartaz vertical, mantendo uma imagem relevante como alternativa. */
export function melhorPosterPara(
  nomeEvento: string,
  imagens: ImagensPorFormato,
  usadas: Set<string> = new Set(),
  opcoes: { apenasUrl?: boolean } = {},
): ImagemEscolhida | null {
  const ordem: [ImagemEscolhida['formato'], TavilyImagem[]][] = [
    ['retrato', imagens.retratos],
    ['quadrado', imagens.quadradas],
    ['paisagem', imagens.paisagens],
    ['desconhecido', imagens.desconhecidas ?? []],
  ];
  for (const [formato, lista] of ordem) {
    const url = melhorImagemPara(nomeEvento, lista, usadas, opcoes);
    if (url) return { url, formato };
  }
  return null;
}

/** og:image da página, com o formato medido (quase sempre é um banner 1200×630). */
export async function buscarOgPoster(pagina: string): Promise<ImagemEscolhida | null> {
  const og = await buscarOgImage(pagina);
  if (!og) return null;
  const formato = await formatoDaImagem(og);
  return { url: og, formato: formato ?? 'desconhecido' };
}

const LIMIAR_SEMELHANCA = 0.6;

/** Fração das palavras do nome (sem as genéricas) que aparecem no texto. */
function semelhanca(nomeEvento: string, texto: string): number {
  const nome = tokens(nomeEvento).filter((t) => !GENERICAS.has(t));
  if (nome.length === 0) return 0;
  const alvo = new Set(tokens(texto));
  return nome.filter((t) => alvo.has(t)).length / nome.length;
}

/** Palavras que não identificam um evento específico. */
const GENERICAS = new Set(['show', 'shows', 'turne', 'tour', 'ao', 'vivo', 'apresentacao']);

export async function buscarOgImage(pagina: string): Promise<string | null> {
  if (!isHttpUrl(pagina)) return null;
  try {
    const res = await fetchComTimeout(
      pagina,
      {
        headers: {
          // Alguns sites só devolvem as meta tags para navegadores.
          'User-Agent': 'Mozilla/5.0 (compatible; TeatroBusca/1.0)',
          Accept: 'text/html',
        },
        redirect: 'follow',
      },
      TIMEOUT_OG_IMAGE_MS,
    );
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('html')) return null;

    // As meta tags ficam no <head>: não precisa baixar a página inteira.
    const html = (await res.text()).slice(0, OG_IMAGE_MAX_BYTES);
    const conteudo = extrairMeta(html, ['og:image:secure_url', 'og:image', 'twitter:image']);
    if (!conteudo) return null;

    const absoluta = new URL(decodificarEntidades(conteudo), res.url || pagina).toString();
    return isHttpUrl(absoluta) && pareceImagemDePoster(absoluta) ? absoluta : null;
  } catch {
    return null;
  }
}

/** Lê <meta property|name="X" content="..."> em qualquer ordem de atributos. */
function extrairMeta(html: string, nomes: string[]): string | null {
  const metas = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const nome of nomes) {
    for (const tag of metas) {
      const chave = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
      if (chave?.toLowerCase() !== nome) continue;
      const conteudo = /\bcontent\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
      if (conteudo?.trim()) return conteudo.trim();
    }
  }
  return null;
}

/**
 * Nova tentativa de capa para um evento já conhecido (ex.: item da estante sem imagem).
 * Só aceita imagens que dá para ligar ao evento com segurança:
 *   1. og:image da página do evento, se for de um site de ingresso;
 *   2. og:image de páginas encontradas cujo TÍTULO cita o nome do evento;
 *   3. imagens cujo ENDEREÇO cita o nome (ex.: ".../Poster-Caju-Tour-Liniker.webp").
 * A descrição das imagens da Tavily não é usada aqui: ela é gerada a partir da
 * própria busca e "concorda" até com nomes que não existem.
 * Gasta 1 crédito da Tavily só quando o passo 1 não resolve.
 */
export async function buscarPosterDeEvento(
  params: { nome: string; categoria: CategoriaEvento; link?: string | null },
  tavilyKey?: string,
): Promise<string | null> {
  const google = await buscarPosterGoogle(params.nome, params.categoria);
  if (google) return google.url;
  // Guarda o melhor até agora; o cartaz vertical tem prioridade sobre outras proporções.
  let melhor: ImagemEscolhida | null = null;
  if (params.link && ehSiteDeIngresso(params.link)) {
    melhor = await buscarOgPoster(params.link);
    if (melhor && melhor.formato === 'retrato') return melhor.url;
  }

  if (!tavilyKey) return melhor?.url ?? null;

  const contexto = params.categoria === 'show' ? 'show' : 'peça teatro';
  const res = await fetchComTimeout(
    TAVILY_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tavilyKey}` },
      body: JSON.stringify({
        query: `${params.nome} ${contexto} cartaz pôster vertical`,
        search_depth: 'basic',
        country: 'brazil',
        include_images: true,
        max_results: 6,
      }),
    },
    TIMEOUT_TAVILY_MS,
  );
  if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
  const data = (await res.json()) as {
    results?: { title?: string; url?: string }[];
    images?: unknown;
  };

  // 2. páginas sobre o evento (sites de ingresso primeiro)
  const paginas = (data.results ?? [])
    .filter((r): r is { title: string; url: string } => !!r.url && !!r.title && isHttpUrl(r.url))
    .filter((r) => semelhanca(params.nome, r.title) >= 0.6)
    .sort((a, b) => Number(ehSiteDeIngresso(b.url)) - Number(ehSiteDeIngresso(a.url)))
    .slice(0, 3);
  for (const pagina of paginas) {
    melhor = preferirPoster(melhor, await buscarOgPoster(pagina.url));
    if (melhor && melhor.formato === 'retrato') return melhor.url;
  }

  // 3. imagem cujo endereço cita o nome
  const porFormato = await separarPorFormato(lerImagensTavily(data.images), [params.nome], {
    apenasUrl: true,
  });
  const daTavily = melhorPosterPara(params.nome, porFormato, new Set(), { apenasUrl: true });
  return preferirPoster(melhor, daTavily)?.url ?? null;
}

/** Google Imagens via SerpApi. A chave permanece exclusivamente no servidor. */
const cacheGoogle = new Map<string, { prazo: number; resultado: Promise<ImagemEscolhida | null> }>();

export async function buscarPosterGoogle(nome: string, categoria: CategoriaEvento): Promise<ImagemEscolhida | null> {
  const key = process.env.SERPAPI_API_KEY?.trim();
  if (!key) return null;
  const chave = categoria + ':' + normalizarTexto(nome);
  const anterior = cacheGoogle.get(chave);
  if (anterior && anterior.prazo > Date.now()) return anterior.resultado;
  const resultado = consultarGoogle(nome, categoria, key).catch(() => {
    cacheGoogle.delete(chave);
    // Não registre a URL da requisição: ela contém a chave.
    console.warn('[poster] Google Imagens indisponível; usando fontes alternativas.');
    return null;
  });
  cacheGoogle.set(chave, { prazo: Date.now() + 15 * 60_000, resultado });
  if (cacheGoogle.size > 300) cacheGoogle.delete(cacheGoogle.keys().next().value!);
  return resultado;
}

async function consultarGoogle(nome: string, categoria: CategoriaEvento, key: string): Promise<ImagemEscolhida | null> {
  const url = new URL('https://serpapi.com/search.json');
  url.search = new URLSearchParams({
    engine: 'google_images',
    q: nome + (categoria === 'show' ? ' show cartaz' : ' teatro cartaz'),
    hl: 'pt-br', gl: 'br', api_key: key,
    imgar: 't',
  }).toString();
  const res = await fetchComTimeout(url.toString(), {}, 12_000);
  if (!res.ok) throw new Error('Google Images HTTP ' + res.status);
  const data = await res.json() as { error?: string; images_results?: {
    original?: string; title?: string; original_width?: number; original_height?: number;
  }[] };
  if (data.error) throw new Error('Google Images não concluiu a busca');
  const candidatos = (data.images_results ?? []).filter((r) =>
    r.original && isHttpUrl(r.original) && pareceImagemDePoster(r.original) &&
    semelhanca(nome, (r.title ?? '') + ' ' + decodeURIComponentSeguro(r.original)) >= LIMIAR_SEMELHANCA
  ).slice(0, 12);
  const medidos = await Promise.all(candidatos.map(async (r) => {
    const w = r.original_width, h = r.original_height;
    const formato = w && h && w >= 200 && h / w >= 1.3 && h / w <= 2
      ? 'retrato' : await formatoDaImagem(r.original!);
    return formato === 'retrato' ? { url: r.original!, formato } as ImagemEscolhida : null;
  }));
  return medidos.find((r) => r !== null) ?? null;
}
