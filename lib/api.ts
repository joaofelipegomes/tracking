import type { ApiError, CategoriaEvento, SearchResponse } from '@/types/evento';

/**
 * Chama a API route do próprio projeto. URL relativa:
 * - em dev, o Expo Router aponta para o servidor do `npx expo start`;
 * - em produção (app nativo), configure o `origin` do plugin expo-router no app.json.
 */
export async function buscarEventos(
  query: string,
  categoria: CategoriaEvento,
  signal?: AbortSignal,
): Promise<SearchResponse> {
  let res: Response;
  try {
    res = await fetch('/api/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, categoria }),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error('Sem conexão. Verifique sua internet e tente de novo.');
  }

  const data = (await res.json().catch(() => null)) as SearchResponse | ApiError | null;
  if (!res.ok || !data || 'erro' in data) {
    throw new Error(
      (data && 'erro' in data && data.erro) || 'Algo deu errado na busca. Tente novamente.',
    );
  }
  return data;
}

/** Nova tentativa de capa para um evento que ficou sem imagem. */
export async function buscarPoster(params: {
  nome: string;
  categoria: CategoriaEvento;
  link: string | null;
}): Promise<string | null> {
  const res = await fetch('/api/poster', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(`poster: HTTP ${res.status}`);
  const data = (await res.json()) as { poster_url?: string | null };
  return data.poster_url ?? null;
}
