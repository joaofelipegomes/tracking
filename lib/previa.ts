import type { CategoriaEvento, Evento } from '@/types/evento';

/**
 * Eventos da busca que ainda não estão na estante, para a tela de detalhe
 * mostrar antes de a pessoa salvar. Só em memória: some ao fechar o app.
 */
const previas = new Map<string, { evento: Evento; categoria: CategoriaEvento }>();

export function guardarPrevia(id: string, evento: Evento, categoria: CategoriaEvento) {
  previas.set(id, { evento, categoria });
}

export function lerPrevia(id: string) {
  return previas.get(id) ?? null;
}
