const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** "2026-12-05" → "5 dez 2026" */
export function dataCurta(iso: string | null | undefined): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [ano, mes, dia] = iso.split('-').map(Number);
  return `${dia} ${MESES[mes - 1]} ${ano}`;
}

/** "hoje", "amanhã", "em 10 dias"; null se a data já passou ou é inválida. */
export function diasAte(iso: string | null | undefined): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  // Data de hoje no fuso do Brasil, como no servidor.
  const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const dias = Math.round((Date.parse(iso) - Date.parse(hoje)) / 86_400_000);
  if (dias < 0) return null;
  if (dias === 0) return 'hoje';
  if (dias === 1) return 'amanhã';
  return `em ${dias} dias`;
}

/** Ano de uma data "AAAA-MM-DD". */
export function ano(iso: string | null | undefined): string | null {
  return iso && /^\d{4}/.test(iso) ? iso.slice(0, 4) : null;
}
