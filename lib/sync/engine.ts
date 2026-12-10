import * as Crypto from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { emitDbChange } from '@/lib/db/events';
import type {
  ChangeSet,
  EntidadeSync,
  RegistroSync,
  RemoteSyncAdapter,
  ResultadoSync,
} from './types';

/**
 * Colunas que sincronizam em cada tabela (whitelist: o que vem da rede nunca
 * vira nome de coluna sem passar por aqui). Ao adicionar coluna numa migração,
 * adicione aqui também.
 */
const COLUNAS: Record<EntidadeSync, readonly string[]> = {
  shelf_items: [
    'id', 'categoria', 'titulo', 'subtitulo', 'cidade', 'data_evento', 'datas_texto',
    'poster_url', 'link', 'dados_json', 'status', 'nota', 'comentario', 'visto_em',
    'created_at', 'updated_at', 'deleted_at',
  ],
  search_history: ['id', 'categoria', 'query', 'created_at', 'updated_at', 'deleted_at'],
};

const ENTIDADES = Object.keys(COLUNAS) as EntidadeSync[];

let emAndamento: Promise<ResultadoSync> | null = null;

/**
 * Sincroniza em duas etapas:
 *   1. push: envia linhas `pending` e as marca `synced`
 *      (só se não foram editadas de novo durante o envio);
 *   2. pull: aplica mudanças do servidor com "last write wins" por updated_at.
 * Chamadas concorrentes reaproveitam a mesma execução.
 */
export function sincronizar(db: SQLiteDatabase, remote: RemoteSyncAdapter): Promise<ResultadoSync> {
  emAndamento ??= executar(db, remote).finally(() => {
    emAndamento = null;
  });
  return emAndamento;
}

async function executar(db: SQLiteDatabase, remote: RemoteSyncAdapter): Promise<ResultadoSync> {
  const deviceId = await obterDeviceId(db);

  // 1. push
  const pendentes: ChangeSet = {};
  let enviados = 0;
  for (const entidade of ENTIDADES) {
    const cols = COLUNAS[entidade].join(', ');
    const rows = await db.getAllAsync<RegistroSync>(
      `SELECT ${cols} FROM ${entidade} WHERE sync_status = 'pending'`,
    );
    if (rows.length) {
      pendentes[entidade] = rows;
      enviados += rows.length;
    }
  }

  if (enviados > 0) {
    await remote.push(pendentes, deviceId);
    await db.withTransactionAsync(async () => {
      for (const entidade of ENTIDADES) {
        for (const r of pendentes[entidade] ?? []) {
          await db.runAsync(
            `UPDATE ${entidade} SET sync_status = 'synced' WHERE id = ? AND updated_at = ?`,
            r.id,
            r.updated_at,
          );
        }
      }
    });
  }

  // 2. pull
  const since = await lerEstado(db, 'last_pulled_at');
  const { changes, serverTime } = await remote.pull(since ? Number(since) : null, deviceId);

  let recebidos = 0;
  await db.withTransactionAsync(async () => {
    for (const entidade of ENTIDADES) {
      for (const registro of changes[entidade] ?? []) {
        await aplicarRemoto(db, entidade, registro);
        recebidos++;
      }
    }
    await gravarEstado(db, 'last_pulled_at', String(serverTime));
  });

  for (const entidade of ENTIDADES) {
    if (pendentes[entidade]?.length || changes[entidade]?.length) emitDbChange(entidade);
  }

  return { enviados, recebidos };
}

/** Upsert que só sobrescreve se o registro remoto for mais novo (last write wins). */
async function aplicarRemoto(db: SQLiteDatabase, entidade: EntidadeSync, registro: RegistroSync) {
  const cols = COLUNAS[entidade];
  const valores = cols.map((c) => normalizarValor(registro[c]));
  const placeholders = cols.map(() => '?').join(', ');
  const updates = cols
    .filter((c) => c !== 'id')
    .map((c) => `${c} = excluded.${c}`)
    .join(', ');

  await db.runAsync(
    `INSERT INTO ${entidade} (${cols.join(', ')}, sync_status)
     VALUES (${placeholders}, 'synced')
     ON CONFLICT(id) DO UPDATE SET ${updates}, sync_status = 'synced'
     WHERE excluded.updated_at > ${entidade}.updated_at`,
    valores,
  );
}

function normalizarValor(v: unknown): string | number | null {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string' || typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return JSON.stringify(v);
}

async function obterDeviceId(db: SQLiteDatabase): Promise<string> {
  const existente = await lerEstado(db, 'device_id');
  if (existente) return existente;
  const novo = Crypto.randomUUID();
  await gravarEstado(db, 'device_id', novo);
  return novo;
}

async function lerEstado(db: SQLiteDatabase, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM sync_state WHERE key = ?',
    key,
  );
  return row?.value ?? null;
}

async function gravarEstado(db: SQLiteDatabase, key: string, value: string): Promise<void> {
  await db.runAsync(
    `INSERT INTO sync_state (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    key,
    value,
  );
}
