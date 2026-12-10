import type { SQLiteDatabase } from 'expo-sqlite';

import type { StatusItem, SyncStatus } from '@/lib/sync/types';
import type { Categoria, Evento } from '@/types/evento';
import { emitDbChange } from './events';
import { agora, idDeterministico } from './ids';

/** Linha da tabela shelf_items, igual ao banco. */
export interface ShelfItem {
  id: string;
  categoria: Categoria;
  titulo: string;
  subtitulo: string | null;
  cidade: string | null;
  data_evento: string | null;
  datas_texto: string | null;
  poster_url: string | null;
  link: string | null;
  dados_json: string;
  status: StatusItem;
  nota: number | null;
  comentario: string | null;
  visto_em: number | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  sync_status: SyncStatus;
}

/** Estado de um item na estante, para marcar os cards da busca. */
export interface EstadoNaEstante {
  status: StatusItem;
  nota: number | null;
}

/**
 * Id do evento na estante: mesmo nome, local, cidade e data = mesmo item.
 * (O prefixo "peca" do teatro mantém os ids das peças salvas antes da estante.)
 */
export function idDoEvento(categoria: Categoria, e: Evento): Promise<string> {
  const prefixo = categoria === 'teatro' ? 'peca' : categoria;
  return idDeterministico(prefixo, `${e.nome}|${e.local}|${e.cidade_estado}|${e.data_inicio ?? ''}`);
}

export interface FiltroEstante {
  categoria?: Categoria;
  status?: StatusItem;
}

export async function listarEstante(
  db: SQLiteDatabase,
  filtro: FiltroEstante = {},
): Promise<ShelfItem[]> {
  const onde = ['deleted_at IS NULL'];
  const params: string[] = [];
  if (filtro.categoria) {
    onde.push('categoria = ?');
    params.push(filtro.categoria);
  }
  if (filtro.status) {
    onde.push('status = ?');
    params.push(filtro.status);
  }
  return db.getAllAsync<ShelfItem>(
    `SELECT * FROM shelf_items WHERE ${onde.join(' AND ')}
     ORDER BY COALESCE(visto_em, created_at) DESC`,
    params,
  );
}

export async function buscarItem(db: SQLiteDatabase, id: string): Promise<ShelfItem | null> {
  return db.getFirstAsync<ShelfItem>(
    'SELECT * FROM shelf_items WHERE id = ? AND deleted_at IS NULL',
    id,
  );
}

export async function estadosNaEstante(db: SQLiteDatabase): Promise<Map<string, EstadoNaEstante>> {
  const rows = await db.getAllAsync<{ id: string; status: StatusItem; nota: number | null }>(
    'SELECT id, status, nota FROM shelf_items WHERE deleted_at IS NULL',
  );
  return new Map(rows.map((r) => [r.id, { status: r.status, nota: r.nota }]));
}

/**
 * Coloca um evento na estante com o status escolhido (ou muda o status, se já estiver).
 * Mantém nota e comentário existentes.
 */
export async function adicionarEvento(
  db: SQLiteDatabase,
  categoria: Categoria,
  evento: Evento,
  status: StatusItem,
): Promise<string> {
  const id = await idDoEvento(categoria, evento);
  const t = agora();
  await db.runAsync(
    `INSERT INTO shelf_items
       (id, categoria, titulo, subtitulo, cidade, data_evento, datas_texto, poster_url, link,
        dados_json, status, visto_em, created_at, updated_at, deleted_at, sync_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'pending')
     ON CONFLICT(id) DO UPDATE SET
       poster_url  = COALESCE(excluded.poster_url, shelf_items.poster_url),
       link        = excluded.link,
       dados_json  = excluded.dados_json,
       status      = excluded.status,
       visto_em    = CASE WHEN excluded.status = 'vi'
                          THEN COALESCE(shelf_items.visto_em, excluded.visto_em) ELSE NULL END,
       updated_at  = excluded.updated_at,
       deleted_at  = NULL,
       sync_status = 'pending'`,
    id,
    categoria,
    evento.nome,
    evento.local,
    evento.cidade_estado,
    evento.data_inicio,
    evento.datas_horarios,
    evento.poster_url,
    evento.link_ingressos,
    JSON.stringify(evento),
    status,
    status === 'vi' ? t : null,
    t,
    t,
  );
  await compartilharCapa(db, categoria, evento.nome);
  emitDbChange('shelf_items');
  return id;
}

/**
 * Itens com o mesmo título na mesma categoria são o mesmo evento em datas
 * diferentes (ex.: cidades de uma turnê): a capa é a mesma.
 */
const MESMO_EVENTO = `categoria = ? AND lower(trim(titulo)) = lower(trim(?)) AND deleted_at IS NULL`;

/** Capa de outro item do mesmo evento, se algum tiver. */
export async function capaDeOutroItem(
  db: SQLiteDatabase,
  categoria: Categoria,
  titulo: string,
  excetoUrl?: string | null,
): Promise<string | null> {
  const row = await db.getFirstAsync<{ poster_url: string }>(
    `SELECT poster_url FROM shelf_items
     WHERE ${MESMO_EVENTO} AND poster_url IS NOT NULL AND poster_url != ?
     ORDER BY updated_at DESC LIMIT 1`,
    categoria,
    titulo,
    excetoUrl ?? '',
  );
  return row?.poster_url ?? null;
}

/** Quem está sem capa herda a de outro item do mesmo evento. */
async function compartilharCapa(db: SQLiteDatabase, categoria: Categoria, titulo: string) {
  const capa = await capaDeOutroItem(db, categoria, titulo);
  if (capa) await aplicarCapa(db, categoria, titulo, capa, null);
}

/**
 * Grava a capa em todos os itens do mesmo evento que estão sem capa
 * (ou com a capa `quebrada`, que não carregou).
 */
async function aplicarCapa(
  db: SQLiteDatabase,
  categoria: Categoria,
  titulo: string,
  capa: string,
  quebrada: string | null,
): Promise<number> {
  const r = await db.runAsync(
    `UPDATE shelf_items
       SET poster_url = ?, dados_json = json_set(dados_json, '$.poster_url', ?),
           updated_at = ?, sync_status = 'pending'
     WHERE ${MESMO_EVENTO} AND (poster_url IS NULL OR poster_url = ?)`,
    capa,
    capa,
    agora(),
    categoria,
    titulo,
    quebrada ?? '',
  );
  return r.changes;
}

/** Versão pública: grava a capa encontrada e avisa as telas. */
export async function definirCapa(
  db: SQLiteDatabase,
  categoria: Categoria,
  titulo: string,
  capa: string,
  quebrada: string | null,
): Promise<void> {
  if ((await aplicarCapa(db, categoria, titulo, capa, quebrada)) > 0) {
    emitDbChange('shelf_items');
  }
}

export async function mudarStatus(db: SQLiteDatabase, id: string, status: StatusItem) {
  const t = agora();
  await db.runAsync(
    `UPDATE shelf_items
       SET status = ?, visto_em = CASE WHEN ? = 'vi' THEN COALESCE(visto_em, ?) ELSE NULL END,
           updated_at = ?, sync_status = 'pending'
     WHERE id = ?`,
    status,
    status,
    t,
    t,
    id,
  );
  emitDbChange('shelf_items');
}

/** Nota de 1 a 5, ou null para tirar a nota. */
export async function darNota(db: SQLiteDatabase, id: string, nota: number | null) {
  await db.runAsync(
    `UPDATE shelf_items SET nota = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
    nota,
    agora(),
    id,
  );
  emitDbChange('shelf_items');
}

export async function salvarComentario(db: SQLiteDatabase, id: string, comentario: string) {
  await db.runAsync(
    `UPDATE shelf_items SET comentario = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
    comentario.trim() || null,
    agora(),
    id,
  );
  emitDbChange('shelf_items');
}

/** Soft delete: vira tombstone, para a remoção também chegar à nuvem. */
export async function removerItem(db: SQLiteDatabase, id: string) {
  const t = agora();
  await db.runAsync(
    `UPDATE shelf_items SET deleted_at = ?, updated_at = ?, sync_status = 'pending' WHERE id = ?`,
    t,
    t,
    id,
  );
  emitDbChange('shelf_items');
}
