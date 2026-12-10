import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Schema local versionado via PRAGMA user_version.
 * Para mudar o schema, ADICIONE uma migração nova no fim: nunca edite as antigas,
 * pois aparelhos já instalados não as rodam de novo.
 *
 * Toda tabela sincronizável tem as mesmas colunas de controle:
 *   id           TEXT  determinístico (mesmo item = mesmo id em todos os aparelhos)
 *   created_at   INTEGER ms
 *   updated_at   INTEGER ms, usado para "last write wins" na sincronização
 *   deleted_at   INTEGER ms | NULL: soft delete (vira "tombstone" que também sincroniza)
 *   sync_status  'pending' | 'synced': o que ainda precisa subir para a nuvem
 */
type Migracao = string | ((db: SQLiteDatabase) => Promise<void>);

const MIGRATIONS: Migracao[] = [
  // v1: peças salvas + histórico de busca
  `
  CREATE TABLE IF NOT EXISTS saved_plays (
    id             TEXT PRIMARY KEY NOT NULL,
    nome_peca      TEXT NOT NULL,
    teatro         TEXT NOT NULL,
    cidade_estado  TEXT NOT NULL,
    poster_url     TEXT,
    link_ingressos TEXT NOT NULL,
    peca_json      TEXT NOT NULL,
    status         TEXT NOT NULL DEFAULT 'quero_ver',
    nota           INTEGER,
    comentario     TEXT,
    assistido_em   INTEGER,
    created_at     INTEGER NOT NULL,
    updated_at     INTEGER NOT NULL,
    deleted_at     INTEGER,
    sync_status    TEXT NOT NULL DEFAULT 'pending'
  );
  CREATE INDEX IF NOT EXISTS idx_saved_plays_sync ON saved_plays (sync_status);
  CREATE INDEX IF NOT EXISTS idx_saved_plays_lista ON saved_plays (deleted_at, updated_at);

  CREATE TABLE IF NOT EXISTS search_history (
    id          TEXT PRIMARY KEY NOT NULL,
    query       TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL,
    deleted_at  INTEGER,
    sync_status TEXT NOT NULL DEFAULT 'pending'
  );
  CREATE INDEX IF NOT EXISTS idx_search_history_sync ON search_history (sync_status);

  CREATE TABLE IF NOT EXISTS sync_state (
    key   TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  `,

  // v2: a "estante" substitui saved_plays e guarda qualquer categoria.
  async (db) => {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS shelf_items (
        id          TEXT PRIMARY KEY NOT NULL,
        categoria   TEXT NOT NULL,            -- teatro | show | filme | serie | livro | musica
        titulo      TEXT NOT NULL,
        subtitulo   TEXT,                     -- local (eventos); autor/artista no futuro
        cidade      TEXT,
        data_evento TEXT,                     -- AAAA-MM-DD do evento/lançamento
        datas_texto TEXT,                     -- datas como a fonte descreve
        poster_url  TEXT,
        link        TEXT,
        dados_json  TEXT NOT NULL,            -- dados completos da categoria
        status      TEXT NOT NULL,            -- vi | quero_ver
        nota        REAL,                     -- 1 a 5 (REAL para permitir meia estrela)
        comentario  TEXT,
        visto_em    INTEGER,                  -- ms: quando marcou como visto
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL,
        deleted_at  INTEGER,
        sync_status TEXT NOT NULL DEFAULT 'pending'
      );
      CREATE INDEX IF NOT EXISTS idx_shelf_sync ON shelf_items (sync_status);
      CREATE INDEX IF NOT EXISTS idx_shelf_lista ON shelf_items (deleted_at, categoria, updated_at);

      ALTER TABLE search_history ADD COLUMN categoria TEXT NOT NULL DEFAULT 'teatro';
    `);

    // Copia as peças salvas (convertendo para o formato novo) e remove a tabela antiga.
    const antigas = await db.getAllAsync<Record<string, unknown>>('SELECT * FROM saved_plays');
    for (const p of antigas) {
      const peca = JSON.parse(String(p.peca_json)) as Record<string, unknown>;
      const evento = {
        nome: peca.nome_peca,
        situacao: peca.situacao ?? 'indefinido',
        sinopse: peca.sinopse,
        genero: peca.genero,
        classificacao_indicativa: peca.classificacao_indicativa ?? null,
        local: peca.teatro,
        cidade_estado: peca.cidade_estado,
        datas_horarios: peca.datas_horarios,
        data_inicio: peca.data_inicio ?? null,
        data_fim: peca.data_fim ?? null,
        preco_estimado: peca.preco_estimado ?? null,
        link_ingressos: peca.link_ingressos,
        poster_url: peca.poster_url ?? null,
      };
      await db.runAsync(
        `INSERT OR IGNORE INTO shelf_items
          (id, categoria, titulo, subtitulo, cidade, data_evento, datas_texto, poster_url, link,
           dados_json, status, nota, comentario, visto_em, created_at, updated_at, deleted_at, sync_status)
         VALUES (?, 'teatro', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        String(p.id),
        String(p.nome_peca),
        String(p.teatro),
        String(p.cidade_estado),
        (peca.data_inicio as string | undefined) ?? null,
        (peca.datas_horarios as string | undefined) ?? null,
        (p.poster_url as string | null) ?? null,
        String(p.link_ingressos),
        JSON.stringify(evento),
        p.status === 'assisti' ? 'vi' : 'quero_ver',
        (p.nota as number | null) ?? null,
        (p.comentario as string | null) ?? null,
        (p.assistido_em as number | null) ?? null,
        Number(p.created_at),
        Number(p.updated_at),
        (p.deleted_at as number | null) ?? null,
      );
    }
    await db.execAsync('DROP TABLE saved_plays;');
  },
];

export const DATABASE_NAME = 'tracking.db';

export async function migrateDbIfNeeded(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL;');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let versao = row?.user_version ?? 0;

  while (versao < MIGRATIONS.length) {
    const migracao = MIGRATIONS[versao];
    const proxima = versao + 1;
    await db.withTransactionAsync(async () => {
      if (typeof migracao === 'string') await db.execAsync(migracao);
      else await migracao(db);
      await db.execAsync(`PRAGMA user_version = ${proxima}`);
    });
    versao = proxima;
  }
}
