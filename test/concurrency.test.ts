import { afterAll, describe, expect, it } from 'vitest';
import { updateEvent } from '../src/events/events.js';
import { purchaseTicket } from '../src/tickets/purchase.js';
import { settleTicket } from '../src/tickets/settle.js';
import { CARDS, createPublishedEvent, createTestPool, seatCount } from './support.js';

// Conexões reais: o pool do `pg` abre até 10 em paralelo.
const pool = createTestPool();
afterAll(() => pool.end());

function burst(eventId: string, size: number, card: (i: number) => string = () => CARDS.approved) {
  return Promise.all(
    Array.from({ length: size }, (_, i) =>
      purchaseTicket(
        { pool, gatewayDelayScale: 1 },
        { eventId, buyerEmail: `carga${i}@example.com`, cardNumber: card(i), participantId: null },
      ),
    ),
  );
}

describe('compras simultâneas (R07)', () => {
  it.each(Array.from({ length: 10 }, (_, i) => i + 1))(
    'rodada %i: 30 compras em 5 vagas dão 5 aceitas e 25 sold_out',
    async () => {
      const event = await createPublishedEvent(pool, { capacity: 5 });
      const results = await burst(event.id, 30);
      expect(results.filter((r) => r.ok)).toHaveLength(5);
      expect(results.filter((r) => !r.ok && r.reason === 'sold_out')).toHaveLength(25);
      expect(await seatCount(pool, event.id)).toEqual({ capacity: 5, occupied: 5, tickets: 5 });
    },
  );

  it('com aprovações e recusas no meio das compras, o contador bate com os ingressos', async () => {
    const event = await createPublishedEvent(pool, { capacity: 5 });
    let pending: string[] = [];
    for (let wave = 0; wave < 4; wave++) {
      const [results] = await Promise.all([
        burst(event.id, 20, (i) => (i % 2 ? CARDS.approved : CARDS.declined)),
        // Cada resposta chega duas vezes, ao mesmo tempo.
        ...[...pending, ...pending].map((id) => settleTicket(pool, id)),
      ]);
      const seats = await seatCount(pool, event.id);
      expect(seats.occupied).toBeLessThanOrEqual(5);
      expect(seats.occupied).toBe(seats.tickets);
      pending = results.flatMap((r) => (r.ok ? [r.ticket.id] : []));
    }
  });

  it('reduzir a lotação durante a rajada nunca deixa mais vagas ocupadas que a lotação', async () => {
    for (let round = 0; round < 3; round++) {
      const event = await createPublishedEvent(pool, { capacity: 20 });
      const [results] = await Promise.all([
        burst(event.id, 30),
        ...[15, 10, 8, 5].map((capacity) =>
          updateEvent(pool, event.organizerId, event.id, { ...event, capacity }),
        ),
      ]);
      const seats = await seatCount(pool, event.id);
      expect(seats.occupied).toBeLessThanOrEqual(seats.capacity);
      expect(seats.occupied).toBe(seats.tickets);
      expect(seats.occupied).toBe(results.filter((r) => r.ok).length);
    }
  });
});
