import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { verifyPassword } from '../src/auth/password.js';
import { migrate } from '../src/db/migrate.js';
import { seed, SEED_USERS } from '../src/db/seed.js';
import { createTestPool } from './support.js';

const pool = createTestPool();
afterAll(() => pool.end());

describe('migrate', () => {
  it('não reaplica o que já foi aplicado, nem com execuções simultâneas', async () => {
    expect(await Promise.all([migrate(pool), migrate(pool)])).toEqual([[], []]);
  });

  it('desfaz a rodada inteira quando uma migration falha', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'migrations-'));
    try {
      await writeFile(join(dir, '901_ok.sql'), 'CREATE TABLE tmp_rollback (id int);');
      await writeFile(join(dir, '902_quebrada.sql'), 'ISTO NÃO É SQL;');
      await expect(migrate(pool, dir)).rejects.toThrow('902_quebrada.sql');
      const { rows } = await pool.query(
        `SELECT to_regclass('tmp_rollback') AS tabela,
                (SELECT count(*)::int FROM schema_migrations WHERE name LIKE '90%') AS registradas`,
      );
      expect(rows).toEqual([{ tabela: null, registradas: 0 }]);
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});

describe('seed', () => {
  beforeEach(async () => {
    await pool.query('TRUNCATE users CASCADE');
  });

  it('é idempotente: rodar de novo não falha, não duplica e mantém os ids', async () => {
    await seed(pool);
    await seed(pool);
    const { rows } = await pool.query('SELECT id, email, role FROM users ORDER BY id');
    expect(rows).toEqual(SEED_USERS.map(({ id, email, role }) => ({ id, email, role })));
  });

  it('grava hash, não a senha, e restaura a senha documentada', async () => {
    await seed(pool);
    await pool.query(`UPDATE users SET password_hash = 'alterado'`);
    await seed(pool);
    for (const user of SEED_USERS) {
      const { rows } = await pool.query<{ password_hash: string }>(
        'SELECT password_hash FROM users WHERE email = $1',
        [user.email],
      );
      const hash = rows[0]!.password_hash;
      expect(hash).not.toContain(user.password);
      expect(await verifyPassword(user.password, hash)).toBe(true);
    }
  });
});
