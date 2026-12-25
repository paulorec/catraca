import bcrypt from 'bcryptjs';

const ROUNDS = 10;
/** Limite do bcrypt: ele ignora, sem avisar, os bytes além deste. */
export const MAX_PASSWORD_BYTES = 72;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, ROUNDS);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
