/**
 * POST /api/poster
 * Body: { nome: string, categoria: 'teatro' | 'show', link?: string }
 * Resposta: { poster_url: string | null }
 *
 * Nova tentativa de achar a capa de um evento que ficou sem imagem.
 * Roda só no servidor: a chave da Tavily não vai para o app.
 */
import { buscarPosterDeEvento } from '@/server/imagens';
import type { CategoriaEvento } from '@/types/evento';

const CATEGORIAS: CategoriaEvento[] = ['teatro', 'show'];

export async function POST(request: Request): Promise<Response> {
  const tavilyKey = process.env.TAVILY_API_KEY;
  if (!tavilyKey && !process.env.SERPAPI_API_KEY) return Response.json({ erro: 'Servidor não configurado.' }, { status: 500 });

  let body: { nome?: unknown; categoria?: unknown; link?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ erro: 'Corpo da requisição inválido.' }, { status: 400 });
  }

  const nome = typeof body.nome === 'string' ? body.nome.trim() : '';
  const categoria = body.categoria as CategoriaEvento;
  if (nome.length < 2 || nome.length > 200 || !CATEGORIAS.includes(categoria)) {
    return Response.json({ erro: 'Parâmetros inválidos.' }, { status: 400 });
  }
  const link = typeof body.link === 'string' ? body.link : null;

  try {
    const poster_url = await buscarPosterDeEvento({ nome, categoria, link }, tavilyKey);
    return Response.json({ poster_url });
  } catch (e) {
    console.error('[poster] falhou:', e);
    return Response.json({ erro: 'Não foi possível buscar a capa agora.' }, { status: 502 });
  }
}
