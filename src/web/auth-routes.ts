import type { FastifyInstance, FastifyReply } from 'fastify';
import type { AppDeps } from '../app.js';
import { isValidEmail, normalizeEmail } from '../auth/email.js';
import { SESSION_COOKIE } from '../auth/hook.js';
import { MAX_PASSWORD_BYTES } from '../auth/password.js';
import { createSession, deleteSession, SESSION_DAYS } from '../auth/sessions.js';
import { authenticate, createParticipant, type User } from '../auth/users.js';
import { html, type Html } from './html.js';
import { sendPage } from './page.js';

const MAX_NAME_LENGTH = 100;
const MIN_PASSWORD_LENGTH = 8;
const COOKIE_OPTIONS = { path: '/', httpOnly: true, sameSite: 'lax' } as const;

/** Texto de um campo do formulário ou da query; ausente ou repetido conta como vazio. */
function field(source: unknown, name: string): string {
  const value = (source as Record<string, unknown> | null | undefined)?.[name];
  // O Postgres não aceita o caractere nulo em texto.
  return typeof value === 'string' ? value.replaceAll('\0', '') : '';
}

/**
 * Só aceita caminho do próprio site. Espaços e controles também ficam de fora:
 * o navegador descarta tabs, e `/<tab>/exemplo.com` viraria `//exemplo.com`.
 */
function safeNext(next: string): string | null {
  return /^\/(?![/\\])[\x21-\x7e]*$/.test(next) ? next : null;
}

function homeOf(user: User): string {
  return user.role === 'organizer' ? '/organizador' : '/';
}

function withNext(path: string, next: string): string {
  return safeNext(next) ? `${path}?next=${encodeURIComponent(next)}` : path;
}

function errorList(errors: string[]): Html | false {
  return errors.length > 0 && html`<ul role="alert">${errors.map((e) => html`<li>${e}</li>`)}</ul>`;
}

interface FormState {
  next: string;
  name?: string;
  email?: string;
  errors?: string[];
}

function signUpForm({ next, name = '', email = '', errors = [] }: FormState): Html {
  return html`<h1>Criar conta</h1>
    ${errorList(errors)}
    <form method="post" action="/cadastro">
      <input type="hidden" name="next" value="${next}">
      <p><label>Nome <input name="name" value="${name}" maxlength="${MAX_NAME_LENGTH}" autocomplete="name" required></label></p>
      <p><label>E-mail <input type="email" name="email" value="${email}" autocomplete="email" required></label></p>
      <p><label>Senha <input type="password" name="password" minlength="${MIN_PASSWORD_LENGTH}" autocomplete="new-password" required></label></p>
      <button>Criar conta</button>
    </form>
    <p>Já tem conta? <a href="${withNext('/entrar', next)}">Entre aqui</a></p>`;
}

function signInForm({ next, email = '', errors = [] }: FormState): Html {
  return html`<h1>Entrar</h1>
    ${errorList(errors)}
    <form method="post" action="/entrar">
      <input type="hidden" name="next" value="${next}">
      <p><label>E-mail <input type="email" name="email" value="${email}" autocomplete="email" required></label></p>
      <p><label>Senha <input type="password" name="password" autocomplete="current-password" required></label></p>
      <button>Entrar</button>
    </form>
    <p>Ainda não tem conta? <a href="${withNext('/cadastro', next)}">Cadastre-se</a></p>`;
}

function signUpErrors(name: string, email: string, password: string): string[] {
  const errors: string[] = [];
  if (!name) errors.push('Informe o nome');
  else if ([...name].length > MAX_NAME_LENGTH) errors.push('O nome é longo demais');
  if (!isValidEmail(email)) errors.push('E-mail inválido');
  if ([...password].length < MIN_PASSWORD_LENGTH) {
    errors.push('A senha precisa ter pelo menos 8 caracteres');
  } else if (Buffer.byteLength(password) > MAX_PASSWORD_BYTES) {
    errors.push('A senha é longa demais');
  }
  return errors;
}

export function authRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  async function startSession(reply: FastifyReply, user: User, next: string): Promise<FastifyReply> {
    const token = await createSession(pool, user.id);
    return reply
      .setCookie(SESSION_COOKIE, token, { ...COOKIE_OPTIONS, maxAge: SESSION_DAYS * 24 * 60 * 60 })
      .redirect(safeNext(next) ?? homeOf(user), 303);
  }

  app.get('/cadastro', async (request, reply) =>
    sendPage(reply, 'Criar conta', signUpForm({ next: field(request.query, 'next') })),
  );

  app.post('/cadastro', async (request, reply) => {
    const name = field(request.body, 'name').trim();
    const email = normalizeEmail(field(request.body, 'email'));
    const password = field(request.body, 'password');
    const next = field(request.body, 'next');
    const reject = (statusCode: number, errors: string[]): FastifyReply =>
      sendPage(reply, 'Criar conta', signUpForm({ next, name, email, errors }), statusCode);

    const errors = signUpErrors(name, email, password);
    if (errors.length > 0) return reject(422, errors);

    const result = await createParticipant(pool, { name, email, password });
    if (!result.ok) return reject(409, ['E-mail já cadastrado']);
    return startSession(reply, result.user, next);
  });

  app.get('/entrar', async (request, reply) => {
    if (request.user) return reply.redirect(homeOf(request.user), 303);
    return sendPage(reply, 'Entrar', signInForm({ next: field(request.query, 'next') }));
  });

  app.post('/entrar', async (request, reply) => {
    const email = normalizeEmail(field(request.body, 'email'));
    const next = field(request.body, 'next');
    const user = await authenticate(pool, email, field(request.body, 'password'));
    if (!user) {
      const errors = ['E-mail ou senha inválidos'];
      return sendPage(reply, 'Entrar', signInForm({ next, email, errors }), 401);
    }
    return startSession(reply, user, next);
  });

  app.post('/sair', async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await deleteSession(pool, token);
    return reply.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS).redirect('/', 303);
  });
}
