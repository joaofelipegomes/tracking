/**
 * Aviso simples de "a tabela X mudou", para os hooks recarregarem.
 * Disparado pelos repositórios e pelo motor de sync (dados vindos da nuvem).
 */
export type Tabela = 'shelf_items' | 'search_history';

type Listener = (tabela: Tabela) => void;
const listeners = new Set<Listener>();

export function onDbChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitDbChange(tabela: Tabela): void {
  listeners.forEach((l) => l(tabela));
}
