import { randomUUID } from 'node:crypto';
import type { Queryable } from '../db/pool.js';
import { newId } from '../ids.js';
import { normalizeEmail } from './email.js';
import { hashPassword, MAX_PASSWORD_BYTES, verifyPassword } from './password.js';

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'organizer' | 'participant';
}

export type CreateParticipantResult =
  | { ok: true; user: User }
  | { ok: false; reason: 'email_taken' };

/** Comparado quando o e-mail não existe, para o tempo de resposta não revelar isso. */
const unknownUserHash = hashPassword(randomUUID());

/** O papel é sempre `participant`: contas de organizador só nascem na seed. */
export async function createParticipant(
  db: Queryable,
  input: { name: string; email: string; password: string },
): Promise<CreateParticipantResult> {
  // A restrição de unicidade decide, e não uma consulta prévia: vale também para cadastros simultâneos.
  const { rows } = await db.query<User>(
    `INSERT INTO users (id, name, email, password_hash, role)
     VALUES ($1, $2, $3, $4, 'participant')
     ON CONFLICT ON CONSTRAINT users_email_key DO NOTHING
     RETURNING id, name, email, role`,
    [newId('usr'), input.name, normalizeEmail(input.email), await hashPassword(input.password)],
  );
  const user = rows[0];
  return user ? { ok: true, user } : { ok: false, reason: 'email_taken' };
}

export async function authenticate(
  db: Queryable,
  email: string,
  password: string,
): Promise<User | null> {
  const { rows } = await db.query<User & { password_hash: string }>(
    'SELECT id, name, email, role, password_hash FROM users WHERE email = $1',
    [normalizeEmail(email)],
  );
  const row = rows[0];
  const matches = await verifyPassword(password, row?.password_hash ?? (await unknownUserHash));
  // Acima do limite, o bcrypt compararia só o começo da senha.
  if (!row || !matches || Buffer.byteLength(password) > MAX_PASSWORD_BYTES) return null;
  return { id: row.id, name: row.name, email: row.email, role: row.role };
}
