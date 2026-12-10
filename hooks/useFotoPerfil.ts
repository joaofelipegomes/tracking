import * as ImagePicker from 'expo-image-picker';
import Storage from 'expo-sqlite/kv-store';
import { useCallback, useSyncExternalStore } from 'react';

/**
 * Foto de perfil, guardada no próprio aparelho como data URI.
 * A URI que o seletor devolve aponta para o cache, que o sistema pode apagar:
 * por isso guardamos os bytes (já reduzidos), não o caminho.
 */
const CHAVE = 'perfil.foto';

let foto: string | null = Storage.getItemSync(CHAVE);
const ouvintes = new Set<() => void>();

function definir(valor: string | null) {
  foto = valor;
  if (valor) Storage.setItemSync(CHAVE, valor);
  else Storage.removeItemSync(CHAVE);
  ouvintes.forEach((o) => o());
}

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
}

export function useFotoPerfil() {
  const atual = useSyncExternalStore(assinar, () => foto);

  /** Abre a galeria com recorte quadrado. Devolve false se a pessoa cancelar. */
  const escolher = useCallback(async () => {
    const resultado = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      shape: 'oval',
      // Fotos de celular são enormes: qualidade baixa basta para um avatar pequeno.
      quality: 0.5,
      base64: true,
    });
    const asset = resultado.canceled ? null : resultado.assets[0];
    if (!asset?.base64) return false;
    definir(`data:${asset.mimeType ?? 'image/jpeg'};base64,${asset.base64}`);
    return true;
  }, []);

  const remover = useCallback(() => definir(null), []);

  return { foto: atual, escolher, remover };
}
