/**
 * Descobre largura e altura de uma imagem remota lendo só o começo do arquivo
 * (o cabeçalho de JPEG, PNG, GIF, WebP e AVIF traz as dimensões). Só servidor.
 */
import { fetchComTimeout } from './web';

export type Formato = 'retrato' | 'quadrado' | 'paisagem';

const TIMEOUT_MS = 3_500;
/** O JPEG pode ter EXIF grande antes das dimensões. */
const MAX_BYTES = 160_000;
/** Altura/largura a partir da qual a imagem conta como pôster (em pé). */
const RAZAO_RETRATO = 1.3;
const RAZAO_QUADRADO = 0.9;
/** Menor que isso é miniatura: fica feia esticada no card. */
const LADO_MIN = 200;

const cache = new Map<string, Promise<Formato | null>>();

/** Formato da imagem, ou null se não deu para ler (erro, tipo desconhecido, miniatura). */
export function formatoDaImagem(url: string): Promise<Formato | null> {
  let p = cache.get(url);
  if (!p) {
    p = medir(url);
    cache.set(url, p);
    // Não deixa o cache crescer sem limite num servidor de longa duração.
    if (cache.size > 2_000) cache.delete(cache.keys().next().value!);
  }
  return p;
}

async function medir(url: string): Promise<Formato | null> {
  try {
    const res = await fetchComTimeout(
      url,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; TeatroBusca/1.0)',
          Accept: 'image/*',
          Range: `bytes=0-${MAX_BYTES - 1}`,
        },
        redirect: 'follow',
      },
      TIMEOUT_MS,
    );
    if (!res.ok || !res.body) return null;
    if ((res.headers.get('content-type') ?? '').includes('text/')) return null;

    // Lê até ter bytes suficientes e corta o download (nem todo servidor respeita Range).
    const leitor = res.body.getReader();
    const partes: Uint8Array[] = [];
    let total = 0;
    while (total < MAX_BYTES) {
      const { done, value } = await leitor.read();
      if (done) break;
      partes.push(value);
      total += value.length;
      const dims = dimensoes(juntar(partes, total));
      if (dims) {
        leitor.cancel().catch(() => {});
        return classificar(dims);
      }
    }
    leitor.cancel().catch(() => {});
    return null;
  } catch {
    return null;
  }
}

function juntar(partes: Uint8Array[], total: number): Uint8Array {
  if (partes.length === 1) return partes[0];
  const b = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    b.set(p, pos);
    pos += p.length;
  }
  return b;
}

function classificar({ w, h }: { w: number; h: number }): Formato | null {
  if (w < LADO_MIN && h < LADO_MIN) return null;
  const razao = h / w;
  if (razao >= RAZAO_RETRATO && razao <= 2) return 'retrato';
  if (razao >= RAZAO_QUADRADO) return 'quadrado';
  return 'paisagem';
}

/** Dimensões a partir do cabeçalho; null se ainda faltam bytes ou o tipo é desconhecido. */
export function dimensoes(b: Uint8Array): { w: number; h: number } | null {
  const u16be = (i: number) => (b[i] << 8) | b[i + 1];
  const u16le = (i: number) => b[i] | (b[i + 1] << 8);
  const u24le = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  const u32be = (i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const ascii = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

  // PNG
  if (b.length >= 24 && b[0] === 0x89 && ascii(1, 3) === 'PNG') {
    return { w: u32be(16), h: u32be(20) };
  }
  // GIF
  if (b.length >= 10 && ascii(0, 4) === 'GIF8') {
    return { w: u16le(6), h: u16le(8) };
  }
  // WebP
  if (b.length >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const tipo = ascii(12, 4);
    if (tipo === 'VP8 ') return { w: u16le(26) & 0x3fff, h: u16le(28) & 0x3fff };
    if (tipo === 'VP8L') {
      const bits = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0;
      return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (tipo === 'VP8X') return { w: u24le(24) + 1, h: u24le(27) + 1 };
    return null;
  }
  // JPEG: percorre os segmentos até o SOF, que traz altura e largura.
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marcador = b[i + 1];
      if (marcador === 0xff) {
        i++;
        continue;
      }
      const ehSof = marcador >= 0xc0 && marcador <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marcador);
      if (ehSof) return { h: u16be(i + 5), w: u16be(i + 7) };
      if (marcador === 0x01 || (marcador >= 0xd0 && marcador <= 0xd9)) {
        i += 2;
        continue;
      }
      i += 2 + u16be(i + 2);
    }
    return null; // faltam bytes
  }
  // AVIF/HEIF: a caixa 'ispe' traz largura e altura.
  if (b.length >= 12 && ascii(4, 4) === 'ftyp') {
    for (let i = 8; i + 16 <= b.length; i++) {
      if (b[i] === 0x69 && ascii(i, 4) === 'ispe') return { w: u32be(i + 8), h: u32be(i + 12) };
    }
    return null;
  }
  return null;
}
