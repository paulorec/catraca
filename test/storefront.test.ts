import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../src/auth/users.js';
import { createEvent } from '../src/events/events.js';
import { formatDateTime } from '../src/format.js';
import { listParticipantTickets } from '../src/tickets/tickets.js';
import {
  buyTicket,
  CARDS,
  createPublishedEvent,
  createTestApp,
  createTestPool,
  loginAs,
  seatCount,
  submitForm,
} from './support.js';

const pool = createTestPool();
const app = await createTestApp(pool);
afterAll(async () => {
  await app.close();
  await pool.end();
});

let ana: { user: User; cookie: string };
let bia: { user: User; cookie: string };
let organizer: { user: User; cookie: string };
beforeAll(async () => {
  ana = await loginAs(app, pool, 'participant');
  bia = await loginAs(app, pool, 'participant');
  organizer = await loginAs(app, pool, 'organizer');
});

const get = (url: string, cookie = '') => app.inject({ url, headers: { cookie } });
const buy = (eventId: string, cardNumber: string, cookie: string) =>
  submitForm(app, `/eventos/${eventId}`, { cardNumber }, cookie);

describe('vitrine', () => {
  it('lista os eventos à venda para visitante, com vagas ou esgotado', async () => {
    const event = await createPublishedEvent(pool, { name: 'Jazz <b>', capacity: 1 });
    const start = `<a href="/eventos/${event.id}">Jazz &lt;b&gt;</a> · ${formatDateTime(event.startsAt)} · Bar do Teste · R$ 50,00 · `;
    expect((await get('/')).body).toContain(`${start}Vagas disponíveis: 1`);
    await buyTicket(pool, event.id);
    expect((await get('/')).body).toContain(`${start}Ingressos esgotados`);
  });

  it('rascunho e cancelado ficam fora, com 404 na página e na compra', async () => {
    const draft = await createEvent(pool, organizer.user.id, await createPublishedEvent(pool));
    const cancelled = await createPublishedEvent(pool);
    await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [cancelled.id]);
    const home = (await get('/')).body;
    for (const id of [draft.id, cancelled.id, 'evt_inexistente', '%00']) {
      expect(home).not.toContain(id);
      for (const response of [
        await get(`/eventos/${id}`),
        await buy(id, CARDS.approved, ana.cookie),
        await buy(id, '123', ana.cookie),
      ]) {
        expect(response.statusCode).toBe(404);
        expect(response.body).toContain('Evento não disponível');
      }
    }
  });
});

describe('página do evento', () => {
  it('mostra os dados e a área de compra de cada papel', async () => {
    const event = await createPublishedEvent(pool);
    const url = `/eventos/${event.id}`;
    const visitor = await get(url);
    expect(visitor.statusCode).toBe(200);
    for (const text of [
      '<h1>Jazz</h1>',
      formatDateTime(event.startsAt),
      'Bar do Teste',
      'Preço: R$ 50,00',
      'Vagas disponíveis: 5',
      `<a href="/entrar?next=%2Feventos%2F${event.id}">Entrar para comprar</a>`,
    ]) {
      expect(visitor.body).toContain(text);
    }
    expect(visitor.body).not.toContain('name="cardNumber"');

    const participant = (await get(url, ana.cookie)).body;
    expect(participant).toContain('name="cardNumber"');
    expect(participant).toContain('Comprar</button>');

    const other = (await get(url, organizer.cookie)).body;
    expect(other).toContain('Só participantes compram ingressos');
    expect(other).not.toContain('name="cardNumber"');
  });

  it('sem vaga, mostra Ingressos esgotados no lugar da compra, para todos', async () => {
    const event = await createPublishedEvent(pool, { capacity: 1 });
    await buyTicket(pool, event.id);
    for (const cookie of ['', ana.cookie, organizer.cookie]) {
      const { body } = await get(`/eventos/${event.id}`, cookie);
      expect(body).toContain('Ingressos esgotados');
      for (const text of ['cardNumber', 'Entrar para comprar', 'Só participantes', 'Vagas disp']) {
        expect(body).not.toContain(text);
      }
    }
  });
});

describe('compra pela vitrine', () => {
  it('cria um ingresso pendente do participante e leva a Meus ingressos', async () => {
    const event = await createPublishedEvent(pool);
    const buyer = await loginAs(app, pool, 'participant');
    const response = await buy(event.id, CARDS.approved, buyer.cookie);
    const tickets = await listParticipantTickets(pool, buyer.user.id);
    expect(tickets).toHaveLength(1);
    expect(tickets[0]).toMatchObject({
      eventId: event.id,
      buyerEmail: buyer.user.email,
      status: 'pending',
    });
    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(`/meus-ingressos#${tickets[0]?.id}`);
  });

  it('cartão inválido dá 422, sem devolver o número digitado', async () => {
    const event = await createPublishedEvent(pool);
    const response = await buy(event.id, '400000000000077', ana.cookie);
    expect(response.statusCode).toBe(422);
    expect(response.body).toContain('O cartão precisa ter 16 dígitos');
    expect(response.body).toContain('name="cardNumber"');
    expect(response.body).not.toContain('400000000000077');
    expect((await seatCount(pool, event.id)).occupied).toBe(0);
  });

  it('sem vaga, a tentativa enviada assim mesmo dá 409 com Ingressos esgotados', async () => {
    const event = await createPublishedEvent(pool, { capacity: 1 });
    await buyTicket(pool, event.id);
    const response = await buy(event.id, CARDS.approved, ana.cookie);
    expect(response.statusCode).toBe(409);
    expect(response.body).toContain('Ingressos esgotados');
    expect(await seatCount(pool, event.id)).toEqual({ capacity: 1, occupied: 1, tickets: 1 });
  });

  it('visitante vai para o login e organizador recebe 403, sem criar ingresso', async () => {
    const event = await createPublishedEvent(pool);
    const visitor = await buy(event.id, CARDS.approved, '');
    expect(visitor.statusCode).toBe(303);
    expect(visitor.headers.location).toBe(`/entrar?next=%2Feventos%2F${event.id}`);
    expect((await buy(event.id, CARDS.approved, organizer.cookie)).statusCode).toBe(403);
    expect(await seatCount(pool, event.id)).toEqual({ capacity: 5, occupied: 0, tickets: 0 });
  });
});

describe('Meus ingressos', () => {
  it('mostra evento, data, código e o rótulo de cada status, só dos próprios', async () => {
    const event = await createPublishedEvent(pool, { name: 'Rótulos & cia' });
    const date = formatDateTime(event.startsAt);
    for (const [status, label] of [
      ['pending', 'pendente'],
      ['confirmed', 'confirmado'],
      ['declined', 'recusado'],
      ['cancelled', 'cancelado'],
      ['refunded', 'estornado'],
    ]) {
      const { id, code } = await buyTicket(pool, event.id, CARDS.slowApproved, bia.user.id);
      await pool.query('UPDATE tickets SET status = $2 WHERE id = $1', [id, status]);
      const row = `<tr id="${id}"><td>Rótulos &amp; cia</td> <td>${date}</td> <td>${code}</td> <td>${label}</td></tr>`;
      expect((await get('/meus-ingressos', bia.cookie)).body).toContain(row);
      expect((await get('/meus-ingressos', ana.cookie)).body).not.toContain(id);
    }
  });

  it('avisa quando não há ingressos; visitante e organizador não acessam', async () => {
    const newcomer = await loginAs(app, pool, 'participant');
    const page = await get('/meus-ingressos', newcomer.cookie);
    expect(page.body).toContain('Você ainda não tem ingressos');
    expect(page.body).toContain('<a href="/meus-ingressos">Meus ingressos</a>');
    expect((await get('/meus-ingressos')).headers.location).toBe('/entrar?next=%2Fmeus-ingressos');
    const denied = await get('/meus-ingressos', organizer.cookie);
    expect(denied.statusCode).toBe(403);
    expect(denied.body).not.toContain('href="/meus-ingressos"');
  });
});
