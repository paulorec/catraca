import { randomInt } from 'node:crypto';

/** Sem os ambíguos `0`, `O`, `1`, `I` e `L`, e sem `Z`, para `ZZZZZZZZ` nunca existir (D02). */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXY';
const LENGTH = 8;

export function newTicketCode(): string {
  return Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
}
