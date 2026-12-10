import type { ChangeSet, PullResult, RemoteSyncAdapter } from './types';

/**
 * Adaptador HTTP para o backend futuro. Contrato esperado do servidor:
 *
 *   POST {baseUrl}/sync/push
 *     body: { deviceId, changes: { shelf_items?: [...], search_history?: [...] } }
 *     O servidor faz upsert por (user_id, id) mantendo o registro com maior updated_at,
 *     e grava server_updated_at = now() em cada linha alterada.
 *
 *   GET  {baseUrl}/sync/pull?since=<ms>&deviceId=<id>
 *     resposta: { changes: { ... }, serverTime: <ms> }
 *     Devolve linhas com server_updated_at > since (incluindo tombstones).
 *
 * O usuário vem do token (getToken). Pode ser Supabase, Firebase, uma API
 * própria etc.: só esta classe muda.
 */
export class HttpRemoteAdapter implements RemoteSyncAdapter {
  constructor(
    private readonly baseUrl: string,
    private readonly getToken: () => Promise<string | null>,
  ) {}

  private async headers(): Promise<Record<string, string>> {
    const token = await this.getToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }

  async push(changes: ChangeSet, deviceId: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/sync/push`, {
      method: 'POST',
      headers: await this.headers(),
      body: JSON.stringify({ deviceId, changes }),
    });
    if (!res.ok) throw new Error(`push falhou: HTTP ${res.status}`);
  }

  async pull(since: number | null, deviceId: string): Promise<PullResult> {
    const params = new URLSearchParams({ deviceId });
    if (since !== null) params.set('since', String(since));
    const res = await fetch(`${this.baseUrl}/sync/pull?${params}`, {
      headers: await this.headers(),
    });
    if (!res.ok) throw new Error(`pull falhou: HTTP ${res.status}`);
    return (await res.json()) as PullResult;
  }
}
