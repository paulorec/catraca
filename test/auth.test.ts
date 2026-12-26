import { afterAll, describe, expect, it } from 'vitest';
import { isValidEmail, normalizeEmail } from '../src/auth/email.js';
import { createSession, deleteSession, findSessionUser } from '../src/auth/sessions.js';
import { authenticate, createParticipant } from '../src/auth/users.js';
import { newId } from '../src/ids.js';
import { createTestPool, uniqueEmail } from './support.js';

const pool = createTestPool();
afterAll(() => pool.end());

const PASSWORD = 'senha-teste-123';

async function newParticipant(email = uniqueEmail()) {
  const result = await createParticipant(pool, { name: 'Ana', email, password: PASSWORD });
  if (!result.ok) throw new Error('E-mail de teste repetido');
  return result.user;
}

describe('utilitários', () => {
  it('newId gera o prefixo e 16 caracteres, sem repetir', () => {
    expect(newId('evt')).toMatch(/^evt_[a-z0-9]{16}$/);
    expect(new Set(Array.from({ length: 1000 }, () => newId('usr'))).size).toBe(1000);
  });

  it('normalizeEmail tira espaços das pontas e maiúsculas', () => {
    expect(normalizeEmail('  Ana@Example.COM ')).toBe('ana@example.com');
  });

  it.each(['ana@example.com', 'ana.b+c@sub.example.com', 'participante@catraca.local'])(
    'aceita o e-mail %s',
    (email) => expect(isValidEmail(email)).toBe(true),
  );

  it.each([
    '',
    'sem-arroba',
    '@example.com',
    'ana@',
    'ana@example',
    'ana@.com',
    'ana@example.',
    'ana@example..com',
    'ana@@example.com',
    'a na@example.com',
    `${'a'.repeat(250)}@example.com`,
  ])('rejeita o e-mail "%s"', (email) => expect(isValidEmail(email)).toBe(false));
});

describe('usuários', () => {
  it('cria participante com hash no lugar da senha', async () => {
    const user = await newParticipant();
    expect(user).toMatchObject({ name: 'Ana', role: 'participant' });
    const { rows } = await pool.query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE id = $1',
      [user.id],
    );
    expect(rows[0]!.password_hash).toMatch(/^\$2b\$/);
  });

  it('recusa e-mail repetido com outra caixa de letras', async () => {
    const { email } = await newParticipant();
    const input = { name: 'Bia', email: email.toUpperCase(), password: PASSWORD };
    expect(await createParticipant(pool, input)).toEqual({ ok: false, reason: 'email_taken' });
  });

  it('cria uma só conta em cadastros simultâneos com o mesmo e-mail', async () => {
    const input = { name: 'Ana', email: uniqueEmail(), password: PASSWORD };
    const results = await Promise.all([
      createParticipant(pool, input),
      createParticipant(pool, input),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
  });

  it('authenticate só aceita a senha certa', async () => {
    const user = await newParticipant();
    expect(await authenticate(pool, user.email.toUpperCase(), PASSWORD)).toEqual(user);
    expect(await authenticate(pool, user.email, 'senha-errada')).toBeNull();
    expect(await authenticate(pool, uniqueEmail(), PASSWORD)).toBeNull();
  });

  it('authenticate não ignora o que passa de 72 bytes', async () => {
    const email = uniqueEmail();
    const password = 'a'.repeat(72);
    await createParticipant(pool, { name: 'Ana', email, password });
    expect(await authenticate(pool, email, password)).not.toBeNull();
    expect(await authenticate(pool, email, `${password}b`)).toBeNull();
  });
});

describe('sessões', () => {
  it('encontra o usuário pelo token, sem gravar o token puro', async () => {
    const user = await newParticipant();
    const token = await createSession(pool, user.id);
    expect(await findSessionUser(pool, token)).toEqual(user);
    const { rows } = await pool.query(
      `SELECT token_hash, expires_at - created_at = interval '30 days' AS trinta_dias
         FROM sessions WHERE user_id = $1`,
      [user.id],
    );
    expect(rows).toEqual([{ token_hash: expect.stringMatching(/^[0-9a-f]{64}$/), trinta_dias: true }]);
  });

  it('não encontra sessão inexistente, expirada ou apagada', async () => {
    const user = await newParticipant();
    expect(await findSessionUser(pool, 'inexistente')).toBeNull();

    const expired = await createSession(pool, user.id);
    await pool.query('UPDATE sessions SET expires_at = now() WHERE user_id = $1', [user.id]);
    expect(await findSessionUser(pool, expired)).toBeNull();

    const deleted = await createSession(pool, user.id);
    const other = await createSession(pool, user.id);
    await deleteSession(pool, deleted);
    expect(await findSessionUser(pool, deleted)).toBeNull();
    expect(await findSessionUser(pool, other)).toEqual(user);
  });
});
