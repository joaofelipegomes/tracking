import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

/** Tokens de cor. Os dois modos têm as mesmas chaves. */
export interface Cores {
  fundo: string;
  superficie: string;
  /** Cards elevados (branco com sombra no claro; cinza um pouco mais claro no escuro). */
  cartao: string;
  /** Sombra dos cards: só aparece no modo claro. */
  sombra: number;
  texto: string;
  textoSuave: string;
  borda: string;
  primaria: string;
  /** Texto e ícones sobre a cor primária (botões e chips ativos). */
  sobrePrimaria: string;
  primariaSuave: string;
  destaque: string;
  destaqueSuave: string;
  sucesso: string;
  sucessoSuave: string;
  erro: string;
  skeleton: string;
}

/** Claro: branco, com superfícies em cinza bem leve. */
const claro: Cores = {
  fundo: '#FFFFFF',
  superficie: '#F4F4F5',
  cartao: '#FFFFFF',
  sombra: 0.08,
  texto: '#18181B',
  textoSuave: '#6B6B72',
  borda: '#E4E4E7',
  primaria: '#8E1B2B', // vinho de cortina de teatro
  sobrePrimaria: '#FFFFFF',
  primariaSuave: '#F6E5E7',
  destaque: '#B8862E', // dourado
  destaqueSuave: '#F8EFDC',
  sucesso: '#2F6B4F',
  sucessoSuave: '#E2F0E8',
  erro: '#B3261E',
  skeleton: '#ECECEE',
};

/**
 * Escuro: cinza escuro (não preto). O vinho fica mais claro para ter contraste
 * sobre o cinza; os tons "suaves" viram versões escuras da cor.
 */
const escuro: Cores = {
  fundo: '#1C1C1E',
  superficie: '#2C2C2E',
  cartao: '#2C2C2E',
  sombra: 0,
  texto: '#F2F2F3',
  textoSuave: '#A1A1A8',
  borda: '#3A3A3C',
  primaria: '#E27D8B',
  sobrePrimaria: '#1C1C1E',
  primariaSuave: '#46242A',
  destaque: '#D9AE55',
  destaqueSuave: '#3B3121',
  sucesso: '#6BC29A',
  sucessoSuave: '#1D3A2C',
  erro: '#FF6B60',
  skeleton: '#38383A',
};

export const paletas = { claro, escuro };

export type Esquema = 'claro' | 'escuro';

/** Segue o modo do sistema (claro/escuro). */
export function useEsquema(): Esquema {
  return useColorScheme() === 'dark' ? 'escuro' : 'claro';
}

export function useCores(): Cores {
  return paletas[useEsquema()];
}

/**
 * Estilos que dependem das cores. Uso, fora do componente:
 *   const criarEstilos = (cores: Cores) => StyleSheet.create({ ... });
 * e dentro dele:
 *   const styles = useEstilos(criarEstilos);
 * Cada fábrica roda no máximo uma vez por modo.
 */
const cacheEstilos = new WeakMap<object, Partial<Record<Esquema, unknown>>>();

export function useEstilos<T>(fabrica: (cores: Cores) => T): T {
  const esquema = useEsquema();
  return useMemo(() => {
    let porModo = cacheEstilos.get(fabrica);
    if (!porModo) cacheEstilos.set(fabrica, (porModo = {}));
    return (porModo[esquema] ??= fabrica(paletas[esquema])) as T;
  }, [fabrica, esquema]);
}

export const raio = { p: 8, m: 14, g: 20, pill: 999 };

export const espaco = { xs: 4, s: 8, m: 12, l: 16, xl: 24 };
