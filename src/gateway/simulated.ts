type Outcome = 'approved' | 'declined';

const FAST = { minMs: 2_000, maxMs: 4_400 };
const SLOW = { minMs: 30_000, maxMs: 39_000 };

/**
 * Tabela do brief, pelo final do cartão. O teto fica abaixo do teto do brief (5 s e 40 s) porque
 * a faixa vale até a mudança de status, que ainda espera o ciclo do worker.
 */
const BY_CARD_ENDING: Record<string, { outcome: Outcome; range: typeof FAST }> = {
  '0001': { outcome: 'approved', range: FAST },
  '0002': { outcome: 'declined', range: FAST },
  '0003': { outcome: 'approved', range: SLOW },
  '0004': { outcome: 'declined', range: SLOW },
};
const OTHER = { outcome: 'declined', range: FAST } as const;

/** Decide o resultado e o atraso, sem esperar: quem chama grava os dois com a compra. */
export function simulateGateway(
  cardNumber: string,
  random: () => number = Math.random,
): { outcome: Outcome; delayMs: number } {
  const { outcome, range } = BY_CARD_ENDING[cardNumber.slice(-4)] ?? OTHER;
  return { outcome, delayMs: range.minMs + random() * (range.maxMs - range.minMs) };
}
