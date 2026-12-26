/** Horário de Brasília, fixo: não depende do fuso do servidor. */
export const OFFSET = '-03:00';
export const OFFSET_MS = -3 * 60 * 60 * 1000;

/** 123456 vira `R$ 1.234,56`, com espaço comum. */
export function formatBRL(cents: number): string {
  const reais = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+$)/g, '.');
  return `R$ ${reais},${String(cents % 100).padStart(2, '0')}`;
}

/** Valor para o campo de preço, no formato que `parsePriceToCents` aceita: `1234,56`. */
export function formatPriceInput(cents: number): string {
  return formatBRL(cents).replace(/^R\$ |\./g, '');
}

/** Aceita `100`, `100,5`, `100,00` e `100.00`, sem separador de milhar. Não valida limites. */
export function parsePriceToCents(value: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

/** Valor para `<input type="datetime-local">`: `2027-01-15T21:00`. */
export function formatDateTimeLocal(date: Date): string {
  return new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 16);
}

/** `15/01/2027 21:00`. */
export function formatDateTime(date: Date): string {
  const [day = '', time = ''] = formatDateTimeLocal(date).split('T');
  return `${day.split('-').reverse().join('/')} ${time}`;
}

/** Lê o valor de `<input type="datetime-local">`; `null` se o formato ou a data não existir. */
export function parseDateTimeLocal(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00${OFFSET}`);
  // Date aceita 31/02 e o transforma em março; na volta, a diferença aparece.
  if (Number.isNaN(date.getTime()) || formatDateTimeLocal(date) !== value) return null;
  return date;
}
