import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../src/auth/users.js';
import { createEvent, type EventRecord, findOwnedEvent } from '../src/events/events.js';
import { formatDateTime, formatDateTimeLocal } from '../src/format.js';
import { html } from '../src/web/html.js';
import { sendManagementPage } from '../src/web/organizer/management-page.js';
import { type ManagementSection, managementSections } from '../src/web/organizer/sections.js';
import { createTestApp, createTestPool, loginAs, submitForm } from './support.js';

const pool = createTestPool();
const app = await createTestApp(pool);
let noticeEvent: EventRecord;
app.get('/teste-aviso', (_request, reply) =>
  sendManagementPage(reply, pool, noticeEvent, { notices: { 'check-in': 'Aviso <1>' } }),
);
afterAll(async () => {
  await app.close();
  await pool.end();
});

let a: { user: User; cookie: string };
let b: { user: User; cookie: string };
beforeAll(async () => {
  a = await loginAs(app, pool, 'organizer');
  b = await loginAs(app, pool, 'organizer');
});

const LIST = '/organizador';
const CREATE = '/organizador/eventos';
const startsAt = new Date(Math.floor(Date.now() / 60_000) * 60_000 + 30 * 864e5);
const yesterday = formatDateTimeLocal(new Date(Date.now() - 864e5));
const fields = {
  name: 'Jazz',
  startsAt: formatDateTimeLocal(startsAt),
  venue: 'Bar do Teste',
  capacity: '5',
  price: '50,00',
};

const get = (url: string, cookie = '') => app.inject({ url, headers: { cookie } });
const urlOf = (event: EventRecord) => `/organizador/eventos/${event.id}`;
const reload = (event: EventRecord) => findOwnedEvent(pool, event.organizerId, event.id);

function newEvent(name = 'Jazz'): Promise<EventRecord> {
  return createEvent(pool, a.user.id, {
    name,
    startsAt,
    venue: 'Bar do Teste',
    capacity: 5,
    priceCents: 5000,
  });
}

async function setStatus(event: EventRecord, status: EventRecord['status']): Promise<void> {
  await pool.query('UPDATE events SET status = $2 WHERE id = $1', [event.id, status]);
}

async function countEvents(): Promise<number> {
  const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM events');
  return rows[0]?.n ?? -1;
}

const invalidFields: [Partial<typeof fields>, string][] = [
  [{ name: ' ' }, 'Informe o nome'],
  [{ venue: '' }, 'Informe o local'],
  [{ startsAt: 'x' }, 'Informe uma data válida'],
  [{ startsAt: yesterday }, 'A data de início precisa estar no futuro'],
  [{ capacity: '2.5' }, 'A lotação precisa ser um número inteiro de 1 a 1.000.000'],
  [{ price: '10,555' }, 'O preço precisa ser maior que zero e ter até 2 casas decimais'],
];

describe('lista e criação', () => {
  it('mostra o formulário de criação', async () => {
    const { statusCode, body } = await get(`${CREATE}/novo`, a.cookie);
    expect(statusCode).toBe(200);
    for (const name of Object.keys(fields)) expect(body).toContain(`name="${name}"`);
  });

  it('cria rascunho, leva à gestão e lista só para o dono', async () => {
    const name = 'Só de A <b>';
    const response = await submitForm(app, CREATE, { ...fields, name }, a.cookie);
    expect(response.statusCode).toBe(303);
    const url = String(response.headers.location);
    expect(url).toMatch(/^\/organizador\/eventos\/evt_[a-z0-9]{16}$/);

    const page = await get(url, a.cookie);
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('<h1>Só de A &lt;b&gt;</h1>');
    for (const text of ['Status: rascunho', 'Preço: R$ 50,00', 'Lotação: 5']) {
      expect(page.body).toContain(text);
    }
    expect(page.body).toContain(`Início: ${formatDateTime(startsAt)}`);

    const list = await get(LIST, a.cookie);
    expect(list.body).toContain('href="/organizador/eventos/novo"');
    expect(list.body).toContain(
      `<a href="${url}">Só de A &lt;b&gt;</a> · ${formatDateTime(startsAt)} · rascunho`,
    );
    expect((await get(LIST, b.cookie)).body).not.toContain('Só de A');
  });

  it.each(invalidFields)('rejeita %o com "%s", sem gravar', async (invalid, message) => {
    const before = await countEvents();
    const sent = { ...fields, name: 'Digitado "assim"', ...invalid };
    const response = await submitForm(app, CREATE, sent, a.cookie);
    expect(response.statusCode).toBe(422);
    expect(response.body).toContain(message);
    for (const [name, value] of Object.entries(sent)) {
      expect(response.body).toContain(`name="${name}" value="${value.replaceAll('"', '&quot;')}"`);
    }
    expect(await countEvents()).toBe(before);
  });

  it('corpo ausente dá 422', async () => {
    const response = await app.inject({ method: 'POST', url: CREATE, headers: { cookie: a.cookie } });
    expect(response.statusCode).toBe(422);
  });
});

describe('edição', () => {
  it('mostra o formulário preenchido e grava os cinco campos, também em evento publicado', async () => {
    const event = await newEvent();
    await setStatus(event, 'published');
    const { body } = await get(urlOf(event), a.cookie);
    for (const [name, value] of Object.entries(fields)) {
      expect(body).toContain(`name="${name}" value="${value}"`);
    }

    const newStart = new Date(startsAt.getTime() + 864e5);
    const response = await submitForm(
      app,
      urlOf(event),
      { name: 'Blues', startsAt: formatDateTimeLocal(newStart), venue: 'Teatro', capacity: '7', price: '70,50' },
      a.cookie,
    );
    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(urlOf(event));
    expect(await reload(event)).toEqual({
      ...event,
      name: 'Blues',
      startsAt: newStart,
      venue: 'Teatro',
      capacity: 7,
      priceCents: 7050,
      status: 'published',
    });
    const page = await get(urlOf(event), a.cookie);
    expect(page.body).toContain('Status: publicado');
    expect(page.body).toContain('Preço: R$ 70,50');
  });

  it.each(invalidFields)('rejeita %o com "%s", sem gravar', async (invalid, message) => {
    const event = await newEvent();
    const sent = { ...fields, name: 'Outro nome', ...invalid };
    const response = await submitForm(app, urlOf(event), sent, a.cookie);
    expect(response.statusCode).toBe(422);
    expect(response.body).toContain(message);
    expect(response.body).toContain(`name="name" value="${sent.name}"`);
    expect(response.body).toContain('<h1>Jazz</h1>');
    expect(await reload(event)).toEqual(event);
  });

  it('recusa lotação menor que as vagas ocupadas e devolve o que foi digitado', async () => {
    const event = await newEvent();
    await pool.query('UPDATE events SET occupied_seats = 3 WHERE id = $1', [event.id]);
    const sent = { ...fields, name: 'Nome novo', capacity: '2' };
    const response = await submitForm(app, urlOf(event), sent, a.cookie);
    expect(response.statusCode).toBe(409);
    expect(response.body).toContain('A lotação não pode ser menor que as vagas ocupadas');
    expect(response.body).toContain('name="name" value="Nome novo"');
    expect(await reload(event)).toEqual({ ...event, occupiedSeats: 3 });
  });
});

describe('publicação', () => {
  it('publica uma vez só; o botão existe só no rascunho', async () => {
    const event = await newEvent();
    const publishUrl = `${urlOf(event)}/publicar`;
    expect((await get(urlOf(event), a.cookie)).body).toContain('<button>Publicar</button>');

    const first = await submitForm(app, publishUrl, {}, a.cookie);
    expect(first.statusCode).toBe(303);
    expect(first.headers.location).toBe(urlOf(event));

    const second = await submitForm(app, publishUrl, {}, a.cookie);
    expect(second.statusCode).toBe(409);
    expect(second.body).toContain('Só rascunho pode ser publicado');
    expect(second.body).toContain('Status: publicado');
    expect(second.body).not.toContain('<button>Publicar</button>');
  });
});

describe('evento cancelado', () => {
  it('não mostra ações e recusa edição, mesmo inválida, e publicação', async () => {
    const event = await newEvent();
    await setStatus(event, 'cancelled');
    const page = await get(urlOf(event), a.cookie);
    expect(page.body).toContain('Status: cancelado');
    expect(page.body).not.toContain('name="capacity"');
    expect(page.body).not.toContain('<button>Publicar</button>');

    for (const sent of [fields, { ...fields, name: '' }]) {
      const edit = await submitForm(app, urlOf(event), sent, a.cookie);
      expect(edit.statusCode).toBe(409);
      expect(edit.body).toContain('Evento cancelado não pode ser alterado');
      expect(edit.body).not.toContain('name="capacity"');
    }
    expect((await submitForm(app, `${urlOf(event)}/publicar`, {}, a.cookie)).statusCode).toBe(409);
    expect(await reload(event)).toEqual({ ...event, status: 'cancelled' });
    expect((await get(LIST, a.cookie)).body).toContain('· cancelado');
  });
});

describe('isolamento', () => {
  it('evento alheio e inexistente dão o mesmo 404, em GET e em cada POST', async () => {
    const event = await newEvent('Segredo');
    const missing = '/organizador/eventos/evt_naoexiste00000000';
    const expected = await get(missing, b.cookie);
    expect(expected.statusCode).toBe(404);
    expect(expected.body).toContain('Evento não encontrado');
    for (const url of [urlOf(event), missing, '/organizador/eventos/%00']) {
      for (const response of [
        await get(url, b.cookie),
        await submitForm(app, url, { ...fields, name: 'Invadido' }, b.cookie),
        await submitForm(app, url, { ...fields, name: '' }, b.cookie),
        await submitForm(app, `${url}/publicar`, {}, b.cookie),
      ]) {
        expect(response.statusCode).toBe(404);
        expect(response.body).toBe(expected.body);
      }
    }
    expect(await reload(event)).toEqual(event);
  });

  it('participante recebe 403 e visitante vai para /entrar, sem dados do evento', async () => {
    const event = await newEvent('Reservado');
    const participant = await get(urlOf(event), (await loginAs(app, pool, 'participant')).cookie);
    expect(participant.statusCode).toBe(403);
    const visitor = await get(urlOf(event));
    expect(visitor.statusCode).toBe(303);
    expect(visitor.headers.location).toBe(`/entrar?next=${encodeURIComponent(urlOf(event))}`);
    for (const { body } of [participant, visitor]) expect(body).not.toContain('Reservado');
  });
});

describe('seções da gestão', () => {
  it('a seção registrada recebe o evento relido do banco e o aviso dela', async () => {
    noticeEvent = await newEvent('Desatualizado');
    await pool.query(`UPDATE events SET name = 'Atual' WHERE id = $1`, [noticeEvent.id]);
    const registered = managementSections as ManagementSection[];
    registered.push({
      id: 'check-in',
      render: async ({ event, notice }) => html`<p>Seção de ${event.name}: ${notice ?? 'sem aviso'}</p>`,
    });
    try {
      expect((await get('/teste-aviso')).body).toContain('Seção de Atual: Aviso &lt;1&gt;');
      const page = await get(urlOf(noticeEvent), a.cookie);
      expect(page.body).toContain('Seção de Atual: sem aviso');
    } finally {
      registered.pop();
    }
  });
});
