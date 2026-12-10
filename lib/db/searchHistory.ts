import type { SQLiteDatabase } from 'expo-sqlite';

import type { SyncStatus } from '@/lib/sync/types';
import type { Categoria } from '@/types/evento';
import { emitDbChange } from './events';
import { agora, idDeterministico } from './ids';

export interface SearchHistoryRow {
  id: string;
  categoria: Categoria;
  query: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  sync_status: SyncStatus;
}

const LIMITE_VISIVEL = 8;

export async function listarHistorico(
  db: SQLiteDatabase,
  categoria: Categoria,
): Promise<SearchHistoryRow[]> {
  return db.getAllAsync<SearchHistoryRow>(
    `SELECT * FROM search_history WHERE deleted_at IS NULL AND categoria = ?
     ORDER BY updated_at DESC LIMIT ?`,
    categoria,
    LIMITE_VISIVEL,
  );
}

/** Registra a busca; buscar de novo a mesma coisa só a move para o topo. */
export async function registrarBusca(
  db: SQLiteDatabase,
  categoria: Categoria,
  query: string,
): Promise<void> {
  // Teatro mantém o formato de id antigo (antes de existirem categorias).
  const chave = categoria === 'teatro' ? query : `${categoria}|${query}`;
  const id = await idDeterministico('busca', chave);
  const t = agora();
  await db.runAsync(
    `INSERT INTO search_history (id, categoria, query, created_at, updated_at, deleted_at, sync_status)
     VALUES (?, ?, ?, ?, ?, NULL, 'pending')
     ON CONFLICT(id) DO UPDATE SET
       query = excluded.query, updated_at = excluded.updated_at,
       deleted_at = NULL, sync_status = 'pending'`,
    id,
    categoria,
    query.trim(),
    t,
    t,
  );
  emitDbChange('search_history');
}

export async function removerBusca(db: SQLiteDatabase, id: string): Promise<void> {
  const t = agora();
  await db.runAsync(
    `UPDATE search_history SET deleted_at = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
    t,
    t,
    id,
  );
  emitDbChange('search_history');
}
