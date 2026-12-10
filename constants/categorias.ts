import type { Ionicons } from '@expo/vector-icons';

import { useEsquema } from '@/constants/theme';
import type { Categoria } from '@/types/evento';

type NomeIcone = keyof typeof Ionicons.glyphMap;

export interface InfoCategoria {
  id: Categoria;
  nome: string;
  plural: string;
  icone: NomeIcone;
  /** false = aparece no app, mas a busca ainda não existe. */
  disponivel: boolean;
  /** Rótulos dos dois estados na estante. */
  rotuloFeito: string;
  rotuloQuero: string;
  placeholderBusca: string;
  sugestoes: string[];
  /** Cor da categoria (ícones, rótulos, botão de adicionar), nos dois modos. */
  cor: { claro: string; escuro: string };
}

export const CATEGORIAS: InfoCategoria[] = [
  {
    id: 'teatro',
    nome: 'Teatro',
    plural: 'Peças',
    icone: 'color-palette-outline',
    disponivel: true,
    rotuloFeito: 'Já vi',
    rotuloQuero: 'Quero ver',
    placeholderBusca: 'Ex.: "Hamlet em Campinas"',
    sugestoes: ['Teatro em SP', 'Musicais', 'Comédia', 'Infantil', 'Stand-up', 'Teatro no Rio'],
    cor: { claro: '#E5484D', escuro: '#FF6B6F' },
  },
  {
    id: 'show',
    nome: 'Shows',
    plural: 'Shows',
    icone: 'musical-notes-outline',
    disponivel: true,
    rotuloFeito: 'Já fui',
    rotuloQuero: 'Quero ir',
    placeholderBusca: 'Ex.: "Liniker em São Paulo"',
    sugestoes: ['Shows em SP', 'Festivais', 'Rock', 'MPB', 'Sertanejo', 'Shows no Rio'],
    cor: { claro: '#8E4EC6', escuro: '#B98AE8' },
  },
  {
    id: 'filme',
    nome: 'Filmes',
    plural: 'Filmes',
    icone: 'film-outline',
    disponivel: false,
    rotuloFeito: 'Já vi',
    rotuloQuero: 'Quero ver',
    placeholderBusca: '',
    sugestoes: [],
    cor: { claro: '#F76B15', escuro: '#FF8F4A' },
  },
  {
    id: 'serie',
    nome: 'Séries',
    plural: 'Séries',
    icone: 'tv-outline',
    disponivel: false,
    rotuloFeito: 'Já vi',
    rotuloQuero: 'Quero ver',
    placeholderBusca: '',
    sugestoes: [],
    cor: { claro: '#3E63DD', escuro: '#7C9BFF' },
  },
  {
    id: 'livro',
    nome: 'Livros',
    plural: 'Livros',
    icone: 'book-outline',
    disponivel: false,
    rotuloFeito: 'Já li',
    rotuloQuero: 'Quero ler',
    placeholderBusca: '',
    sugestoes: [],
    cor: { claro: '#30A46C', escuro: '#4CC38A' },
  },
  {
    id: 'musica',
    nome: 'Músicas',
    plural: 'Músicas',
    icone: 'headset-outline',
    disponivel: false,
    rotuloFeito: 'Já ouvi',
    rotuloQuero: 'Quero ouvir',
    placeholderBusca: '',
    sugestoes: [],
    cor: { claro: '#D6409F', escuro: '#F27AC4' },
  },
];

export const INFO_CATEGORIA = Object.fromEntries(CATEGORIAS.map((c) => [c.id, c])) as Record<
  Categoria,
  InfoCategoria
>;

/** Cor da categoria no modo atual, e um fundo clarinho dela (para ícones e selos). */
export function useCorCategoria(categoria: Categoria): { cor: string; fundo: string } {
  const esquema = useEsquema();
  const cor = INFO_CATEGORIA[categoria].cor[esquema];
  return { cor, fundo: `${cor}${esquema === 'claro' ? '1F' : '33'}` };
}

/** Ícone cheio (para o quadradinho colorido): "film-outline" → "film". */
export function iconeCheio(info: InfoCategoria): NomeIcone {
  return info.icone.replace(/-outline$/, '') as NomeIcone;
}
