/**
 * Contrato da sincronização local ↔ nuvem.
 * Hoje o app roda 100% local; quando existir backend, basta implementar
 * RemoteSyncAdapter (veja remote.ts) e ligá-lo em lib/sync/config.ts.
 */

export type SyncStatus = 'pending' | 'synced';

/** Estado do item na estante: já viu/leu/ouviu, ou quer ver. */
export type StatusItem = 'vi' | 'quero_ver';

/** Tabelas que sincronizam. Cada uma vira uma "coleção" no backend. */
export type EntidadeSync = 'shelf_items' | 'search_history';

/**
 * Registro como trafega na rede: a linha do banco sem `sync_status`
 * (que é um estado só local). Tombstones vão com `deleted_at` preenchido.
 */
export interface RegistroSync {
  id: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  [campo: string]: unknown;
}

export type ChangeSet = Partial<Record<EntidadeSync, RegistroSync[]>>;

export interface PullResult {
  changes: ChangeSet;
  /** Relógio do servidor no momento do pull; vira o `since` do próximo pull. */
  serverTime: number;
}

export interface RemoteSyncAdapter {
  /** Envia criações, edições e remoções locais. Deve ser idempotente (upsert por id). */
  push(changes: ChangeSet, deviceId: string): Promise<void>;
  /** Busca tudo que mudou no servidor desde `since` (null = tudo). */
  pull(since: number | null, deviceId: string): Promise<PullResult>;
}

export interface ResultadoSync {
  enviados: number;
  recebidos: number;
}
