import { afterAll, describe, expect, it, vi } from 'vitest';
import { CHECK_IN_MESSAGES, checkIn } from '../src/check-in/check-in.js';
import { withTransaction } from '../src/db/transaction.js';
import type { EventRecord } from '../src/events/events.js';
import { lockEvent } from '../src/events/lock.js';
import { settleTicket } from '../src/tickets/settle.js';
import { findTicketById, type Ticket } from '../src/tickets/tickets.js';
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

const reload = (ticket: Ticket) => findTicketById(pool, ticket.id);

/** Ingresso com a resposta do gateway já aplicada. */
async function settledTicket(event: EventRecord, card: string = CARDS.approved): Promise<Ticket> {
  const { id } = await buyTicket(pool, event.id, card);
  await settleTicket(pool, id);
  const ticket = await findTicketById(pool, id);
  if (!ticket) throw new Error(`Ingresso ${id} não encontrado`);
  return ticket;
}

/** O que o cancelamento (F07) fará com o evento e os ingressos dele. */
async function cancelEvent(event: EventRecord): Promise<void> {
  await pool.query(
    `UPDATE tickets
        SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END
      WHERE event_id = $1 AND status IN ('confirmed', 'pending')`,
    [event.id],
  );
  await pool.query(`UPDATE events SET status = 'cancelled', occupied_seats = 0 WHERE id = $1`, [
    event.id,
  ]);
}

describe('checkIn (R10)', () => {
  it('tem as mensagens literais do brief', () => {
    expect(CHECK_IN_MESSAGES).toEqual({
      invalid_ticket: 'Ingresso inválido para este evento',
      event_cancelled: 'Evento cancelado',
      not_confirmed: 'Ingresso não confirmado',
      already_used: 'Ingresso já utilizado',
      granted: 'Entrada liberada',
    });
  });

  it('código vazio, inexistente ou de outro evento é inválido e não consome o ingresso', async () => {
    const [event, other] = [await createPublishedEvent(pool), await createPublishedEvent(pool)];
    const ticket = await settledTicket(other);
    for (const code of ['', '   ', 'ZZZZZZZZ', ticket.code]) {
      expect(await checkIn(pool, event.id, code)).toBe('invalid_ticket');
    }
    expect(await checkIn(pool, 'evt_inexistente', ticket.code)).toBe('invalid_ticket');
    expect(await reload(ticket)).toEqual(ticket);
    expect(await checkIn(pool, other.id, ticket.code)).toBe('granted');
  });

  it('pendente e recusado não entram e não mudam', async () => {
    const event = await createPublishedEvent(pool);
    const pending = await buyTicket(pool, event.id);
    const declined = await settledTicket(event, CARDS.declined);
    for (const ticket of [pending, declined]) {
      expect(await checkIn(pool, event.id, ticket.code)).toBe('not_confirmed');
      expect(await reload(ticket)).toEqual(ticket);
    }
  });

  it('confirmado entra uma vez, sem mudar de status nem de vaga', async () => {
    const event = await createPublishedEvent(pool);
    const ticket = await settledTicket(event);
    expect(await checkIn(pool, event.id, ticket.code)).toBe('granted');
    const used = await reload(ticket);
    expect(used).toEqual({ ...ticket, checkedInAt: expect.any(Date) });
    expect(await seatCount(pool, event.id)).toEqual({ capacity: 5, occupied: 1, tickets: 1 });

    expect(await checkIn(pool, event.id, ticket.code)).toBe('already_used');
    expect(await reload(ticket)).toEqual(used);
  });

  it('ignora caixa e espaços nas pontas', async () => {
    const event = await createPublishedEvent(pool);
    const ticket = await settledTicket(event);
    const typed = ` ${ticket.code.toLowerCase()} `;
    expect(await checkIn(pool, event.id, typed)).toBe('granted');
    expect(await checkIn(pool, event.id, typed)).toBe('already_used');
  });

  it('em evento cancelado, só o código do próprio evento dá "cancelado", seja qual for o status', async () => {
    const [event, other] = [await createPublishedEvent(pool), await createPublishedEvent(pool)];
    const foreign = await settledTicket(other);
    const used = await settledTicket(event);
    await checkIn(pool, event.id, used.code);
    const own = [
      used,
      await settledTicket(event),
      await settledTicket(event, CARDS.declined),
      await buyTicket(pool, event.id),
    ];
    // Primeiro só o evento, com ingressos ainda confirmados e pendentes; depois, tudo cancelado.
    await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [event.id]);
    for (const prepare of [async () => {}, () => cancelEvent(event)]) {
      await prepare();
      for (const code of ['ZZZZZZZZ', foreign.code]) {
        expect(await checkIn(pool, event.id, code)).toBe('invalid_ticket');
      }
      for (const ticket of own) {
        const before = await reload(ticket);
        expect(await checkIn(pool, event.id, ticket.code)).toBe('event_cancelled');
        expect(await reload(ticket)).toEqual(before);
      }
    }
  });
});

describe('check-ins simultâneos', () => {
  it('o mesmo código entra uma só vez, em 10 repetições', async () => {
    const event = await createPublishedEvent(pool, { capacity: 10 });
    for (let round = 0; round < 10; round++) {
      const { code } = await settledTicket(event);
      const results = await Promise.all([1, 2].map(() => checkIn(pool, event.id, code)));
      expect(results.sort()).toEqual(['already_used', 'granted']);
    }
  });

  it('espera o cancelamento em andamento e não libera a entrada', async () => {
    const event = await createPublishedEvent(pool);
    const ticket = await settledTicket(event);
    let late: Promise<string> | undefined;
    await withTransaction(pool, async (client) => {
      await lockEvent(client, event.id);
      late = checkIn(pool, event.id, ticket.code);
      await vi.waitFor(async () => {
        const { rowCount } = await pool.query(
          `SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        expect(rowCount).toBe(1);
      });
      await client.query(`UPDATE tickets SET status = 'refunded' WHERE id = $1`, [ticket.id]);
      await client.query(
        `UPDATE events SET status = 'cancelled', occupied_seats = 0 WHERE id = $1`,
        [event.id],
      );
    });
    expect(await late).toBe('event_cancelled');
    expect((await reload(ticket))?.checkedInAt).toBeNull();
  });
});

describe('página de gestão', () => {
  const urlOf = (event: EventRecord) => `/organizador/eventos/${event.id}`;
  const get = (url: string, cookie = '') => app.inject({ url, headers: { cookie } });
  const send = (event: EventRecord, fields: Record<string, string>, cookie = '') =>
    submitForm(app, `${urlOf(event)}/check-in`, fields, cookie);
  const messageIn = (body: string) =>
    /<p id="check-in-result" role="status">([^<]*)<\/p>/.exec(body)?.[1];

  async function ownedEvent(): Promise<{ event: EventRecord; cookie: string }> {
    const { user, cookie } = await loginAs(app, pool, 'organizer');
    return { event: await createPublishedEvent(pool, { organizerId: user.id }), cookie };
  }

  it('mostra o campo em qualquer status do evento, sem mensagem antes do envio', async () => {
    const { event, cookie } = await ownedEvent();
    for (const status of ['draft', 'published', 'cancelled']) {
      await pool.query('UPDATE events SET status = $2 WHERE id = $1', [event.id, status]);
      const { body } = await get(urlOf(event), cookie);
      expect(body).toContain('<h2>Check-in</h2>');
      expect(body).toContain(`action="${urlOf(event)}/check-in"`);
      expect(body).toMatch(/Código do ingresso <input name="code"/);
      expect(body).toContain('<button>Validar</button>');
      expect(body).not.toContain('check-in-result');
    }
  });

  it('exibe cada uma das cinco mensagens, com 200', async () => {
    const { event, cookie } = await ownedEvent();
    const [ticket, pending] = [await settledTicket(event), await buyTicket(pool, event.id)];
    const expectMessage = async (fields: Record<string, string>, message: string) => {
      const response = await send(event, fields, cookie);
      expect(response.statusCode).toBe(200);
      expect(messageIn(response.body)).toBe(message);
      expect(response.body).toContain('name="code"');
    };
    const invalid: Record<string, string>[] = [{}, { code: '' }, { code: 'ZZZZZZZZ' }, { code: '\0' }];
    for (const fields of invalid) {
      await expectMessage(fields, 'Ingresso inválido para este evento');
    }
    await expectMessage({ code: pending.code }, 'Ingresso não confirmado');
    await expectMessage({ code: ticket.code }, 'Entrada liberada');
    await expectMessage({ code: ticket.code }, 'Ingresso já utilizado');
    await cancelEvent(event);
    await expectMessage({ code: ticket.code }, 'Evento cancelado');
  });

  it('não devolve à página o código digitado', async () => {
    const { event, cookie } = await ownedEvent();
    const { body } = await send(event, { code: '"><script>alert(1)</script>' }, cookie);
    expect(messageIn(body)).toBe('Ingresso inválido para este evento');
    expect(body).not.toContain('alert(1)');
  });

  it('só o dono faz check-in: os demais não veem o campo nem alteram o ingresso', async () => {
    const { event, cookie } = await ownedEvent();
    const ticket = await settledTicket(event);
    const others: [string, number][] = [
      [(await loginAs(app, pool, 'organizer')).cookie, 404],
      [(await loginAs(app, pool, 'participant')).cookie, 403],
      ['', 303],
    ];
    for (const [otherCookie, statusCode] of others) {
      expect((await get(urlOf(event), otherCookie)).body).not.toContain('name="code"');
      const response = await send(event, { code: ticket.code }, otherCookie);
      expect(response.statusCode).toBe(statusCode);
      expect(response.body).not.toContain('check-in-result');
      expect(response.body).not.toContain(ticket.code);
    }
    expect(await reload(ticket)).toEqual(ticket);
    expect(messageIn((await send(event, { code: ticket.code }, cookie)).body)).toBe('Entrada liberada');
  });
});
