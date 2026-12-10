import * as Crypto from 'expo-crypto';

/** Normaliza texto para comparar: sem acento, minúsculo, só letras e números. */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Id determinístico a partir de uma chave natural.
 * Se você salvar a mesma peça offline no celular e no tablet, as duas cópias
 * terão o mesmo id, e a sincronização as trata como um único registro
 * (sem duplicar nem precisar de merge por outro campo).
 */
export async function idDeterministico(prefixo: string, chaveNatural: string): Promise<string> {
  const hash = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    normalizar(chaveNatural),
  );
  return `${prefixo}_${hash.slice(0, 32)}`;
}

export function agora(): number {
  return Date.now();
}
