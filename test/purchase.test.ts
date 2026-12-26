import { afterAll, describe, expect, it, vi } from 'vitest';
import { withTransaction } from '../src/db/transaction.js';
import {
  availableSeats,
  findEventOnSale,
  listEventsOnSale,
  toOffsetIso,
} from '../src/events/catalog.js';
import { createEvent, updateEvent } from '../src/events/events.js';
import { lockEvent } from '../src/events/lock.js';
import { newTicketCode } from '../src/tickets/code.js';
import { purchaseTicket } from '../src/tickets/purchase.js';
import {
  findTicketByCode,
  findTicketById,
  listParticipantTickets,
  type Ticket,
} from '../src/tickets/tickets.js';
import {
  buyTicket,
  CARDS,
  createPublishedEvent,
  createTestPool,
  createUser,
  seatCount,
} from './support.js';

// Espia o gerador real, para simular colisões de código.
vi.mock('../src/tickets/code.js', async (importActual) => {
  const actual = await importActual<typeof import('../src/tickets/code.js')>();
  return { newTicketCode: vi.fn(actual.newTicketCode) };
});

const pool = createTestPool();
afterAll(() => pool.end());

const deps = { pool, gatewayDelayScale: 1 };
const setStatus = (id: string, status: string) =>
  pool.query('UPDATE events SET status = $2 WHERE id = $1', [id, status]);

describe('withTransaction e lockEvent', () => {
  it('desfaz tudo no erro e o repassa', async () => {
    const event = await createPublishedEvent(pool);
    await expect(
      withTransaction(pool, async (client) => {
        await client.query('UPDATE events SET occupied_seats = 1 WHERE id = $1', [event.id]);
        throw new Error('interrompida');
      }),
    ).rejects.toThrow('interrompida');
    expect((await seatCount(pool, event.id)).occupied).toBe(0);
  });

  it('bloqueia o evento até o fim da transação', async () => {
    const event = await createPublishedEvent(pool);
    await withTransaction(pool, async (client) => {
      expect(await lockEvent(client, event.id)).toEqual(event);
      expect(await lockEvent(client, 'evt_inexistente')).toBeNull();
      await expect(
        pool.query('SELECT 1 FROM events WHERE id = $1 FOR UPDATE NOWAIT', [event.id]),
      ).rejects.toMatchObject({ code: '55P03' });
    });
  });
});

describe('catálogo', () => {
  it('calcula as vagas disponíveis, zero em evento cancelado', () => {
    const seats = { capacity: 5, occupiedSeats: 2 };
    expect(availableSeats({ ...seats, status: 'draft' })).toBe(3);
    expect(availableSeats({ ...seats, status: 'published' })).toBe(3);
    expect(availableSeats({ ...seats, status: 'cancelled' })).toBe(0);
  });

  it('só devolve publicados, inclusive esgotados, por data de início', async () => {
    const organizerId = (await createUser(pool, 'organizer')).id;
    const soon = new Date(Date.now() + 5 * 864e5);
    const later = await createPublishedEvent(pool, { organizerId });
    const soldOut = await createPublishedEvent(pool, { organizerId, startsAt: soon, capacity: 1 });
    await buyTicket(pool, soldOut.id);
    const cancelled = await createPublishedEvent(pool, { organizerId });
    await setStatus(cancelled.id, 'cancelled');
    const draft = await createEvent(pool, organizerId, later);

    const listed = (await listEventsOnSale(pool)).filter((e) => e.organizerId === organizerId);
    expect(listed.map((e) => [e.id, e.availableSeats])).toEqual([
      [soldOut.id, 0],
      [later.id, 5],
    ]);
    expect(await findEventOnSale(pool, later.id)).toEqual({ ...later, availableSeats: 5 });
    for (const id of [cancelled.id, draft.id, 'evt_inexistente']) {
      expect(await findEventOnSale(pool, id)).toBeNull();
    }
  });

  it('formata a data da API no horário de Brasília', () => {
    expect(toOffsetIso(new Date('2027-01-16T00:00:00Z'))).toBe('2027-01-15T21:00:00-03:00');
  });
});

describe('purchaseTicket', () => {
  it('cria um ingresso pendente, ocupa a vaga e grava a resposta do gateway', async () => {
    const event = await createPublishedEvent(pool);
    const { id: participantId } = await createUser(pool, 'participant');
    const result = await purchaseTicket(deps, {
      eventId: event.id,
      buyerEmail: ' Ana@Example.com ',
      cardNumber: CARDS.slowDeclined,
      participantId,
    });
    expect(result).toEqual({
      ok: true,
      ticket: {
        id: expect.stringMatching(/^tkt_[a-z0-9]{16}$/),
        eventId: event.id,
        participantId,
        buyerEmail: 'ana@example.com',
        code: expect.stringMatching(/^[2-9A-HJKMNP-Y]{8}$/),
        status: 'pending',
        priceCents: 5000,
        checkedInAt: null,
        createdAt: expect.any(Date),
      },
    });
    expect(await seatCount(pool, event.id)).toEqual({ capacity: 5, occupied: 1, tickets: 1 });

    const { rows } = await pool.query(
      `SELECT card_last4, gateway_outcome,
              extract(epoch FROM gateway_due_at - created_at)::float8 AS delay
         FROM tickets WHERE event_id = $1`,
      [event.id],
    );
    expect(rows).toEqual([
      { card_last4: '0004', gateway_outcome: 'declined', delay: expect.any(Number) },
    ]);
    expect(rows[0].delay).toBeGreaterThanOrEqual(30);
    expect(rows[0].delay).toBeLessThan(40);
  });

  it('aplica gatewayDelayScale ao atraso', async () => {
    const event = await createPublishedEvent(pool);
    await purchaseTicket(
      { pool, gatewayDelayScale: 0.001 },
      {
        eventId: event.id,
        buyerEmail: 'ana@example.com',
        cardNumber: CARDS.slowApproved,
        participantId: null,
      },
    );
    const { rows } = await pool.query(
      `SELECT gateway_due_at < created_at + interval '2 seconds' AS short
         FROM tickets WHERE event_id = $1`,
      [event.id],
    );
    expect(rows).toEqual([{ short: true }]);
  });

  it('devolve o primeiro motivo: requisição, evento e só então vaga', async () => {
    const lotado = await createPublishedEvent(pool, { capacity: 1 });
    await buyTicket(pool, lotado.id);
    const cancelado = await createPublishedEvent(pool, { capacity: 1 });
    await buyTicket(pool, cancelado.id);
    await setStatus(cancelado.id, 'cancelled');
    const rascunho = await createEvent(pool, lotado.organizerId, lotado);

    const attempt = async (eventId: string, cardNumber: string, buyerEmail = 'ana@example.com') => {
      const result = await purchaseTicket(deps, {
        eventId,
        cardNumber,
        buyerEmail,
        participantId: null,
      });
      return result.ok ? 'ok' : result.reason;
    };
    expect(await attempt('evt_inexistente', '123')).toBe('invalid_request');
    expect(await attempt(lotado.id, CARDS.approved, 'sem-arroba')).toBe('invalid_request');
    for (const id of ['evt_inexistente', rascunho.id, cancelado.id]) {
      expect(await attempt(id, CARDS.approved)).toBe('event_not_available');
    }
    expect(await attempt(lotado.id, CARDS.approved)).toBe('sold_out');
    expect(await seatCount(pool, lotado.id)).toEqual({ capacity: 1, occupied: 1, tickets: 1 });
    expect((await seatCount(pool, rascunho.id)).occupied).toBe(0);
  });

  it.each([
    '400000000000001',
    '40000000000000001',
    '4000 0000 0000 0001',
    '400000000000000a',
    '4000000000000001\n',
    '٤٠٠٠٠٠٠٠٠٠٠٠٠٠٠١',
    '',
  ])('recusa o cartão %j sem ocupar vaga', async (cardNumber) => {
    const event = await createPublishedEvent(pool);
    expect(
      await purchaseTicket(deps, {
        eventId: event.id,
        buyerEmail: 'ana@example.com',
        cardNumber,
        participantId: null,
      }),
    ).toEqual({ ok: false, reason: 'invalid_request' });
    expect(await seatCount(pool, event.id)).toEqual({ capacity: 5, occupied: 0, tickets: 0 });
  });

  it('grava o preço vigente em cada compra', async () => {
    const event = await createPublishedEvent(pool, { priceCents: 10_000 });
    const before = await buyTicket(pool, event.id);
    await updateEvent(pool, event.organizerId, event.id, { ...event, priceCents: 15_000 });
    const after = await buyTicket(pool, event.id);
    expect((await findTicketById(pool, before.id))?.priceCents).toBe(10_000);
    expect(after.priceCents).toBe(15_000);
  });

  it('gera outro código se houver colisão; sem código livre, desfaz a compra', async () => {
    const event = await createPublishedEvent(pool);
    const { code } = await buyTicket(pool, event.id);
    vi.mocked(newTicketCode).mockReturnValueOnce(code);
    expect((await buyTicket(pool, event.id)).code).not.toBe(code);

    for (let i = 0; i < 5; i++) vi.mocked(newTicketCode).mockReturnValueOnce(code);
    await expect(buyTicket(pool, event.id)).rejects.toThrow('Nenhum código');
    expect(await seatCount(pool, event.id)).toEqual({ capacity: 5, occupied: 2, tickets: 2 });
  });
});

describe('consultas de ingresso', () => {
  it('acha por id e por código, sem diferenciar caixa nem espaços nas pontas', async () => {
    const event = await createPublishedEvent(pool);
    const ticket = await buyTicket(pool, event.id);
    expect(await findTicketById(pool, ticket.id)).toEqual(ticket);
    expect(await findTicketByCode(pool, `  ${ticket.code.toLowerCase()} `)).toEqual(ticket);
    expect(await findTicketById(pool, 'tkt_inexistente')).toBeNull();
    expect(await findTicketByCode(pool, 'ZZZZZZZZ')).toBeNull();
  });

  it('lista só os do participante, os mais recentes primeiro', async () => {
    const event = await createPublishedEvent(pool, { name: 'Lista' });
    const ana = await createUser(pool, 'participant');
    const bia = await createUser(pool, 'participant');
    const tickets: Ticket[] = [];
    for (const { id } of [ana, bia, ana]) {
      tickets.push(await buyTicket(pool, event.id, CARDS.approved, id));
    }
    await buyTicket(pool, event.id);
    const extra = { eventName: 'Lista', startsAt: event.startsAt };
    expect(await listParticipantTickets(pool, ana.id)).toEqual([
      { ...tickets[2], ...extra },
      { ...tickets[0], ...extra },
    ]);
  });
});
