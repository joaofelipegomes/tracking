/** Utilitários de rede/URL usados pelas API routes (só servidor). */

export async function fetchComTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function isHttpUrl(valor: string): boolean {
  try {
    const u = new URL(valor);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function hostDe(valor: string): string {
  try {
    return new URL(valor).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function normalizarUrl(valor: string): string {
  try {
    const u = new URL(valor);
    u.hash = '';
    return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}${u.search}`;
  } catch {
    return valor;
  }
}

export function decodeURIComponentSeguro(valor: string): string {
  try {
    return decodeURIComponent(valor);
  } catch {
    return valor;
  }
}

export function decodificarEntidades(valor: string): string {
  return valor
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/** Sites cujas páginas de evento trazem data, horário, local e preço no HTML. */
export const SITES_DE_INGRESSO = [
  'sympla.com.br',
  'eventim.com.br',
  'ingresse.com',
  'uhuu.com',
  'ingressorapido.com.br',
  'sampaingressos.com.br',
  'bilheteriaexpress.com.br',
  'ticket360.com.br',
  'showare.com.br',
  'teatrouol.com.br',
  'ticketsforfun.com.br',
  'blueticket.com.br',
  // mais usados para shows
  'ticketmaster.com.br',
  'livepass.com.br',
  'clubedoingresso.com',
  'shotgun.live',
];
export function ehSiteDeIngresso(url: string): boolean {
  const host = hostDe(url);
  return SITES_DE_INGRESSO.some((s) => host === s || host.endsWith(`.${s}`));
}
