import { randomInt } from 'node:crypto';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const LENGTH = 16;

/** ID opaco e aleatório: prefixo, `_` e 16 caracteres de a-z0-9. */
export function newId(prefix: 'usr' | 'evt' | 'tkt'): string {
  const random = Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]);
  return `${prefix}_${random.join('')}`;
}
