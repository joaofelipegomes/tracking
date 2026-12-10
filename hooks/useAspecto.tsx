import { useEffect, useSyncExternalStore } from 'react';
import { Image, StyleSheet } from 'react-native';

/**
 * Proporção das imagens (largura / altura), medida pelo próprio carregamento da
 * imagem (onLoad), o mesmo caminho que a exibe: se ela aparece na tela, a medida vem.
 * > 1 é deitada (banner), < 1 é em pé.
 */
const medidas = new Map<string, number | null>();
const ouvintes = new Set<() => void>();

/** Largura/altura acima da qual a imagem é tratada como banner. */
export const LIMITE_BANNER = 1.15;

export function registrarAspecto(uri: string, valor: number | null) {
  if (medidas.has(uri) && (medidas.get(uri) === valor || valor === null)) return;
  medidas.set(uri, valor);
  ouvintes.forEach((o) => o());
}

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
}

/** undefined enquanto não mediu; null sem imagem ou se ela não carregou. */
export function useAspecto(uri: string | null): number | null | undefined {
  return useSyncExternalStore(assinar, () =>
    uri ? (medidas.has(uri) ? medidas.get(uri)! : undefined) : null,
  );
}

const PRAZO_MS = 6_000;

/**
 * Carrega a imagem invisível só para medir. Use junto com useAspecto quando a
 * imagem ainda não está na tela. Desiste depois de alguns segundos.
 */
export function MedirImagem({ uri }: { uri: string | null }) {
  const medida = useAspecto(uri);

  useEffect(() => {
    if (!uri || medida !== undefined) return;
    const t = setTimeout(() => {
      if (!medidas.has(uri)) {
        console.warn('[aspecto] imagem não carregou a tempo:', uri);
        registrarAspecto(uri, null);
      }
    }, PRAZO_MS);
    return () => clearTimeout(t);
  }, [uri, medida]);

  if (!uri || medida !== undefined) return null;
  return (
    <Image
      source={{ uri }}
      style={styles.invisivel}
      onLoad={(e) => {
        const { width, height } = e.nativeEvent.source;
        registrarAspecto(uri, width > 0 && height > 0 ? width / height : null);
      }}
      onError={(e) => {
        console.warn('[aspecto] falhou ao carregar:', uri, e.nativeEvent.error);
        registrarAspecto(uri, null);
      }}
    />
  );
}

const styles = StyleSheet.create({
  invisivel: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
