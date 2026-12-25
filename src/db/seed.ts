import { hashPassword } from '../auth/password.js';
import type { Pool } from './pool.js';

/** Credenciais fixas de desenvolvimento, documentadas no README e no AGENTS.md. */
export const SEED_USERS = [
  {
    id: 'usr_seed_org_a',
    name: 'Organizador A',
    email: 'organizador.a@catraca.local',
    password: 'organizador-a-123',
    role: 'organizer',
  },
  {
    id: 'usr_seed_org_b',
    name: 'Organizador B',
    email: 'organizador.b@catraca.local',
    password: 'organizador-b-123',
    role: 'organizer',
  },
  {
    id: 'usr_seed_participante',
    name: 'Participante',
    email: 'participante@catraca.local',
    password: 'participante-123',
    role: 'participant',
  },
] as const;

/** Idempotente: rodar de novo restaura nome, senha e papel das contas, sem duplicar nem trocar o id. */
export async function seed(pool: Pool): Promise<void> {
  for (const user of SEED_USERS) {
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE
         SET name = EXCLUDED.name,
             password_hash = EXCLUDED.password_hash,
             role = EXCLUDED.role`,
      [user.id, user.name, user.email, await hashPassword(user.password), user.role],
    );
  }
}
