import type { RemoteSyncAdapter } from './types';

/**
 * Backend de sincronização. Enquanto for `null`, o app funciona só localmente
 * e os registros ficam com sync_status = 'pending', prontos para subir.
 *
 * Para ligar a nuvem no futuro:
 *
 *   import { HttpRemoteAdapter } from './remote';
 *   export const remoteAdapter = new HttpRemoteAdapter(
 *     'https://seu-backend.com/api',
 *     async () => pegarTokenDoUsuario(),
 *   );
 *
 * Na primeira sincronização, tudo que foi criado offline sobe automaticamente.
 */
export const remoteAdapter: RemoteSyncAdapter | null = null;
