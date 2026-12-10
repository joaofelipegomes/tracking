import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { onDbChange, type Tabela } from '@/lib/db/events';
import {
  buscarItem,
  estadosNaEstante,
  listarEstante,
  type EstadoNaEstante,
  type FiltroEstante,
  type ShelfItem,
} from '@/lib/db/estante';
import { listarHistorico, type SearchHistoryRow } from '@/lib/db/searchHistory';
import type { Categoria } from '@/types/evento';

/**
 * Executa uma consulta local e a repete quando a tabela muda.
 * `chave` identifica os parâmetros: mudou a chave, consulta de novo.
 */
function useConsulta<T>(
  tabela: Tabela,
  chave: string,
  consulta: (db: SQLiteDatabase) => Promise<T>,
  inicial: T,
): T {
  const db = useSQLiteContext();
  const [valor, setValor] = useState<T>(inicial);

  useEffect(() => {
    let ativo = true;
    const carregar = () =>
      consulta(db)
        .then((v) => ativo && setValor(v))
        .catch((e) => console.error(`[db] falha ao ler ${tabela}:`, e));

    carregar();
    const parar = onDbChange((t) => {
      if (t === tabela) carregar();
    });
    return () => {
      ativo = false;
      parar();
    };
    // `consulta` muda a cada render; o que importa é a `chave`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, tabela, chave]);

  return valor;
}

export function useEstante(filtro: FiltroEstante): ShelfItem[] {
  return useConsulta(
    'shelf_items',
    `${filtro.categoria ?? ''}|${filtro.status ?? ''}`,
    (db) => listarEstante(db, filtro),
    [],
  );
}

export function useItem(id: string): ShelfItem | null | undefined {
  return useConsulta<ShelfItem | null | undefined>(
    'shelf_items',
    id,
    (db) => buscarItem(db, id),
    undefined,
  );
}

export function useEstadosNaEstante(): Map<string, EstadoNaEstante> {
  return useConsulta('shelf_items', '', estadosNaEstante, new Map());
}

export function useHistorico(categoria: Categoria): SearchHistoryRow[] {
  return useConsulta('search_history', categoria, (db) => listarHistorico(db, categoria), []);
}
