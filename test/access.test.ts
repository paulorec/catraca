import { afterAll, describe, expect, it } from 'vitest';
import { requireParticipant } from '../src/auth/guards.js';
import {
  createTestApp,
  createTestPool,
  createUser,
  loginAs,
  sessionCookie,
  submitForm,
  TEST_PASSWORD,
  uniqueEmail,
} from './support.js';

const pool = createTestPool();
const app = await createTestApp(pool);
app.get('/teste-participante', { onRequest: requireParticipant }, async () => 'conteúdo');
app.post('/teste-participante', { onRequest: requireParticipant }, async () => 'conteúdo');
afterAll(async () => {
  await app.close();
  await pool.end();
});

const get = (url: string, cookie = '') => app.inject({ url, headers: { cookie } });

async function findUser(email: string) {
  const { rows } = await pool.query('SELECT name, role FROM users WHERE email = $1', [email]);
  return rows[0];
}

describe('navegação e sessão', () => {
  it('visitante, cookie inválido e cookie malformado veem a navegação de visitante', async () => {
    for (const cookie of ['', 'catraca_session=invalido', 'catraca_session=%zz']) {
      const response = await get('/', cookie);
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain('Entrar');
      expect(response.body).toContain('Criar conta');
      expect(response.body).not.toContain('Sair');
    }
  });

  it('participante vê o próprio nome e Sair; organizador vê também o link da área', async () => {
    const participant = await get('/', (await loginAs(app, pool, 'participant')).cookie);
    expect(participant.body).toContain('Ana');
    expect(participant.body).toContain('Sair');
    expect(participant.body).not.toContain('Área do organizador');
    const organizer = await get('/', (await loginAs(app, pool, 'organizer')).cookie);
    expect(organizer.body).toContain('Sair');
    expect(organizer.body).toContain('Área do organizador');
  });

  it('escapa o nome do usuário', async () => {
    const user = await createUser(pool, 'participant', '<b>Ana</b>');
    const login = await submitForm(app, '/entrar', { email: user.email, password: TEST_PASSWORD });
    const response = await get('/', sessionCookie(login));
    expect(response.body).toContain('&lt;b&gt;Ana&lt;/b&gt;');
  });
});

describe('cadastro', () => {
  it('mostra o formulário', async () => {
    const response = await get('/cadastro');
    expect(response.statusCode).toBe(200);
    for (const name of ['name', 'email', 'password']) {
      expect(response.body).toContain(`name="${name}"`);
    }
  });

  it('cria participante já logado, ignorando o campo role', async () => {
    const email = uniqueEmail();
    const response = await submitForm(app, '/cadastro', {
      name: '  Nova Pessoa ',
      email: email.toUpperCase(),
      password: TEST_PASSWORD,
      role: 'organizer',
    });
    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/');
    expect(response.cookies[0]).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
    expect(await findUser(email)).toEqual({ name: 'Nova Pessoa', role: 'participant' });
    const cookie = sessionCookie(response);
    expect((await get('/', cookie)).body).toContain('Nova Pessoa');
    expect((await get('/organizador', cookie)).statusCode).toBe(403);
  });

  it.each([
    [{ name: '   ' }, 'Informe o nome'],
    [{ name: 'a'.repeat(101) }, 'O nome é longo demais'],
    [{ email: 'sem-arroba' }, 'E-mail inválido'],
    [{ password: '1234567' }, 'A senha precisa ter pelo menos 8 caracteres'],
    [{ password: 'a'.repeat(73) }, 'A senha é longa demais'],
    [{ password: 'é'.repeat(37) }, 'A senha é longa demais'],
  ])('rejeita %o com "%s"', async (invalid, message) => {
    const fields = { name: 'Ana', email: uniqueEmail(), password: TEST_PASSWORD, ...invalid };
    const response = await submitForm(app, '/cadastro', fields);
    expect(response.statusCode).toBe(422);
    expect(response.body).toContain(message);
    expect(response.cookies).toEqual([]);
    expect(await findUser(fields.email)).toBeUndefined();
  });

  it('formulário rejeitado volta com o que foi digitado, exceto a senha', async () => {
    const fields = { name: 'Ana "Bia"', email: 'sem-arroba', password: 'segredo-digitado', next: '/x' };
    const { body } = await submitForm(app, '/cadastro', fields);
    expect(body).toContain('value="Ana &quot;Bia&quot;"');
    expect(body).toContain('value="sem-arroba"');
    expect(body).toContain('value="/x"');
    expect(body).not.toContain('segredo-digitado');
  });

  it('recusa e-mail já cadastrado, mesmo com outra caixa', async () => {
    const { email } = await createUser(pool, 'participant');
    const response = await submitForm(app, '/cadastro', {
      name: 'Bia',
      email: email.toUpperCase(),
      password: TEST_PASSWORD,
    });
    expect(response.statusCode).toBe(409);
    expect(response.body).toContain('E-mail já cadastrado');
    expect(response.cookies).toEqual([]);
  });

  it('volta para o next depois do cadastro', async () => {
    const response = await submitForm(app, '/cadastro', {
      name: 'Ana',
      email: uniqueEmail(),
      password: TEST_PASSWORD,
      next: '/eventos/evt_1',
    });
    expect(response.headers.location).toBe('/eventos/evt_1');
  });

  it('corpo ausente ou com caractere nulo não derruba a rota', async () => {
    expect((await app.inject({ method: 'POST', url: '/cadastro' })).statusCode).toBe(422);
    const login = await submitForm(app, '/entrar', { email: 'a\0@example.com', password: 'x' });
    expect(login.statusCode).toBe(401);
  });
});

describe('login e saída', () => {
  it('leva cada papel ao seu destino, inclusive em /entrar já logado', async () => {
    for (const [role, home] of [['organizer', '/organizador'], ['participant', '/']] as const) {
      const { email } = await createUser(pool, role);
      const response = await submitForm(app, '/entrar', { email, password: TEST_PASSWORD });
      expect(response.statusCode).toBe(303);
      expect(response.headers.location).toBe(home);
      const again = await get('/entrar', sessionCookie(response));
      expect(again.statusCode).toBe(303);
      expect(again.headers.location).toBe(home);
    }
  });

  it('responde igual a e-mail inexistente e a senha errada, sem criar sessão', async () => {
    const { email } = await createUser(pool, 'participant');
    for (const fields of [
      { email: uniqueEmail(), password: TEST_PASSWORD },
      { email, password: 'senha-errada' },
    ]) {
      const response = await submitForm(app, '/entrar', fields);
      expect(response.statusCode).toBe(401);
      expect(response.body).toContain('E-mail ou senha inválidos');
      expect(response.body).toContain(`value="${fields.email}"`);
      expect(response.body).not.toContain(fields.password);
      expect(response.cookies).toEqual([]);
    }
  });

  it('só segue next do próprio site', async () => {
    const { email } = await createUser(pool, 'organizer');
    for (const [next, destination] of [
      ['/organizador?x=1', '/organizador?x=1'],
      ['//exemplo.com', '/organizador'],
      ['/\\exemplo.com', '/organizador'],
      ['/\t/exemplo.com', '/organizador'],
      ['/a\r\nX-Injetado: 1', '/organizador'],
      ['https://exemplo.com', '/organizador'],
      ['organizador', '/organizador'],
    ] as const) {
      const response = await submitForm(app, '/entrar', { email, password: TEST_PASSWORD, next });
      expect(response.statusCode).toBe(303);
      expect(response.headers.location).toBe(destination);
    }
  });

  it('leva o next do link até o formulário e o link de cadastro', async () => {
    const { body } = await get('/entrar?next=%2Feventos%2Fevt_1');
    expect(body).toContain('name="next" value="/eventos/evt_1"');
    expect(body).toContain('href="/cadastro?next=%2Feventos%2Fevt_1"');
  });

  it('sair apaga a sessão: o cookie antigo equivale a visitante', async () => {
    const { cookie } = await loginAs(app, pool, 'organizer');
    expect((await get('/organizador', cookie)).statusCode).toBe(200);
    const response = await submitForm(app, '/sair', {}, cookie);
    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/');
    expect(response.cookies[0]).toMatchObject({ name: 'catraca_session', value: '' });
    expect((await get('/organizador', cookie)).statusCode).toBe(303);
  });
});

describe('área de organizador', () => {
  const urls = [
    '/organizador',
    '/organizador/',
    '/organizador?x=1',
    '/organizador/qualquer/coisa',
    '/%6Frganizador',
    '/%6Frganizador/qualquer',
  ];

  it.each(urls)('visitante em %s vai para /entrar com next', async (url) => {
    const response = await get(url);
    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(`/entrar?next=${encodeURIComponent(url)}`);
    expect(response.body).not.toContain('Área do organizador');
  });

  it('participante recebe 403 em todos os endereços', async () => {
    const { cookie } = await loginAs(app, pool, 'participant');
    for (const url of urls) {
      const response = await get(url, cookie);
      expect(response.statusCode).toBe(403);
      expect(response.body).toContain('Acesso restrito a organizadores');
      expect(response.body).not.toContain('Área do organizador');
    }
  });

  it('organizador vê a área, e 404 em endereço inexistente', async () => {
    const { cookie } = await loginAs(app, pool, 'organizer');
    for (const url of ['/organizador', '/organizador/', '/%6Frganizador']) {
      const response = await get(url, cookie);
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain('<h1>Área do organizador</h1>');
    }
    const missing = await get('/organizador/qualquer/coisa', cookie);
    expect(missing.statusCode).toBe(404);
    expect(missing.body).toContain('Página não encontrada');
  });

  it('POST de visitante leva next=/organizador; o de participante recebe 403', async () => {
    for (const url of ['/organizador', '/organizador/eventos/evt_1/cancelar']) {
      const response = await submitForm(app, url);
      expect(response.statusCode).toBe(303);
      expect(response.headers.location).toBe('/entrar?next=%2Forganizador');
    }
    const { cookie } = await loginAs(app, pool, 'participant');
    expect((await submitForm(app, '/organizador/eventos', {}, cookie)).statusCode).toBe(403);
  });
});

describe('requireParticipant', () => {
  it('visitante vai para /entrar; participante segue; organizador recebe 403', async () => {
    const visitor = await submitForm(app, '/teste-participante?a=1');
    expect(visitor.statusCode).toBe(303);
    expect(visitor.headers.location).toBe('/entrar?next=%2Fteste-participante%3Fa%3D1');

    const participant = await loginAs(app, pool, 'participant');
    expect((await get('/teste-participante', participant.cookie)).body).toBe('conteúdo');

    const organizer = await get('/teste-participante', (await loginAs(app, pool, 'organizer')).cookie);
    expect(organizer.statusCode).toBe(403);
    expect(organizer.body).toContain('Acesso restrito a participantes');
    expect(organizer.body).not.toContain('conteúdo');
  });
});
