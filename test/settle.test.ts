import Fastify from 'fastify';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { withTransaction } from '../src/db/transaction.js';
import { lockEvent } from '../src/events/lock.js';
import { startGatewayWorker } from '../src/gateway/worker.js';
import { settleDueTickets, settleTicket } from '../src/tickets/settle.js';
import { findTicketById } from '../src/tickets/tickets.js';
import { buyTicket, CARDS, createPublishedEvent, createTestPool, seatCount } from './support.js';

const pool = createTestPool();
const { log } = Fastify();
afterAll(() => pool.end());
// settleDueTickets olha todos os ingressos do banco; os de outros testes atrapalhariam a contagem.
beforeEach(async () => {
  await pool.query('TRUNCATE tickets');
});

const statusOf = async (id: string) => (await findTicketById(pool, id))?.status;
const makeDue = (id: string) =>
  pool.query('UPDATE tickets SET gateway_due_at = now() WHERE id = $1', [id]);

describe('settleTicket', () => {
  it('aprovação confirma e mantém a vaga; repetida, não muda nada', async () => {
    const event = await createPublishedEvent(pool);
    const { id } = await buyTicket(pool, event.id, CARDS.approved);
    expect(await settleTicket(pool, id)).toBe(true);
    expect(await settleTicket(pool, id)).toBe(false);
    expect(await statusOf(id)).toBe('confirmed');
    expect(await seatCount(pool, event.id)).toEqual({ capacity: 5, occupied: 1, tickets: 1 });
  });

  it('recusa libera a vaga uma só vez, mesmo com respostas simultâneas', async () => {
    const event = await createPublishedEvent(pool);
    await buyTicket(pool, event.id);
    const { id } = await buyTicket(pool, event.id, CARDS.declined);
    const results = await Promise.all(Array.from({ length: 8 }, () => settleTicket(pool, id)));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await statusOf(id)).toBe('declined');
    expect(await seatCount(pool, event.id)).toEqual({ capacity: 5, occupied: 1, tickets: 1 });
  });

  it.each(['cancelled', 'refunded'])('não altera ingresso %s', async (status) => {
    const event = await createPublishedEvent(pool);
    for (const card of [CARDS.slowApproved, CARDS.slowDeclined]) {
      const { id } = await buyTicket(pool, event.id, card);
      await pool.query('UPDATE tickets SET status = $2 WHERE id = $1', [id, status]);
      await pool.query('UPDATE events SET occupied_seats = 0 WHERE id = $1', [event.id]);
      expect(await settleTicket(pool, id)).toBe(false);
      expect(await statusOf(id)).toBe(status);
      expect((await seatCount(pool, event.id)).occupied).toBe(0);
    }
  });

  it('espera quem bloqueou o evento e respeita o que foi decidido lá', async () => {
    const event = await createPublishedEvent(pool);
    const { id } = await buyTicket(pool, event.id, CARDS.declined);
    let late: Promise<boolean> | undefined;
    // O mesmo formato do cancelamento: evento primeiro, ingresso depois.
    await withTransaction(pool, async (client) => {
      await lockEvent(client, event.id);
      late = settleTicket(pool, id);
      await vi.waitFor(async () => {
        const { rowCount } = await pool.query(
          `SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        expect(rowCount).toBe(1);
      });
      await client.query(`UPDATE tickets SET status = 'cancelled' WHERE id = $1`, [id]);
      await client.query('UPDATE events SET occupied_seats = 0 WHERE id = $1', [event.id]);
    });
    expect(await late).toBe(false);
    expect(await statusOf(id)).toBe('cancelled');
  });

  it('devolve false para ingresso inexistente', async () => {
    expect(await settleTicket(pool, 'tkt_inexistente')).toBe(false);
  });
});

describe('settleDueTickets', () => {
  it('só aplica as respostas vencidas', async () => {
    const event = await createPublishedEvent(pool);
    const due = await buyTicket(pool, event.id);
    const early = await buyTicket(pool, event.id, CARDS.slowApproved);
    expect(await settleDueTickets(pool)).toBe(0);
    await makeDue(due.id);
    expect(await settleDueTickets(pool)).toBe(1);
    expect(await statusOf(due.id)).toBe('confirmed');
    expect(await statusOf(early.id)).toBe('pending');
  });

  it('a falha em um ingresso não impede os demais e é informada', async () => {
    const [broken, healthy] = [await createPublishedEvent(pool), await createPublishedEvent(pool)];
    const failing = await buyTicket(pool, broken.id, CARDS.declined);
    await makeDue(failing.id);
    // Contador inconsistente: liberar a vaga violaria a restrição do banco.
    await pool.query('UPDATE events SET occupied_seats = 0 WHERE id = $1', [broken.id]);
    const ok = await buyTicket(pool, healthy.id);
    await makeDue(ok.id);

    await expect(settleDueTickets(pool)).rejects.toMatchObject({
      errors: [{ cause: { constraint: 'events_seats_within_capacity' } }],
    });
    expect(await statusOf(failing.id)).toBe('pending');
    expect(await statusOf(ok.id)).toBe('confirmed');
  });
});

describe('startGatewayWorker', () => {
  it('resolve o que venceu com o app parado e o que vence depois; parado, não age', async () => {
    const event = await createPublishedEvent(pool);
    const before = await buyTicket(pool, event.id);
    const after = await buyTicket(pool, event.id, CARDS.declined);
    const never = await buyTicket(pool, event.id);
    await makeDue(before.id);

    const worker = startGatewayWorker({ pool, log, intervalMs: 10 });
    try {
      await vi.waitFor(async () => expect(await statusOf(before.id)).toBe('confirmed'));
      expect(await statusOf(after.id)).toBe('pending');
      await makeDue(after.id);
      await vi.waitFor(async () => expect(await statusOf(after.id)).toBe('declined'));
    } finally {
      await worker.stop();
    }
    await makeDue(never.id);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(await statusOf(never.id)).toBe('pending');
  });

  it('stop() espera o ciclo em andamento', async () => {
    const event = await createPublishedEvent(pool);
    const { id } = await buyTicket(pool, event.id);
    await makeDue(id);
    const worker = startGatewayWorker({ pool, log, intervalMs: 10 });
    await worker.stop();
    expect(await statusOf(id)).toBe('confirmed');
  });

  it('continua depois de um ciclo com erro', async () => {
    const event = await createPublishedEvent(pool);
    const { id } = await buyTicket(pool, event.id, CARDS.declined);
    await makeDue(id);
    await pool.query('UPDATE events SET occupied_seats = 0 WHERE id = $1', [event.id]);
    const error = vi.spyOn(log, 'error');
    const worker = startGatewayWorker({ pool, log, intervalMs: 10 });
    try {
      await vi.waitFor(() => expect(error).toHaveBeenCalled());
      await pool.query('UPDATE events SET occupied_seats = 1 WHERE id = $1', [event.id]);
      await vi.waitFor(async () => expect(await statusOf(id)).toBe('declined'));
    } finally {
      await worker.stop();
    }
  });
});
