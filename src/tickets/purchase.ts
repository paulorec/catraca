import type pg from 'pg';
import { isValidEmail, normalizeEmail } from '../auth/email.js';
import type { Pool } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';
import { simulateGateway } from '../gateway/simulated.js';
import { newId } from '../ids.js';
import { newTicketCode } from './code.js';
import { type Ticket, type TicketRow, toTicket } from './tickets.js';

const CARD_NUMBER = /^[0-9]{16}$/;
const MAX_CODE_ATTEMPTS = 5;

export interface PurchaseDeps {
  pool: Pool;
  gatewayDelayScale: number;
}

export interface PurchaseRequest {
  eventId: string;
  buyerEmail: string;
  cardNumber: string;
  /** `null` na venda por parceiro. */
  participantId: string | null;
}

export type PurchaseResult =
  | { ok: true; ticket: Ticket }
  | { ok: false; reason: 'invalid_request' | 'event_not_available' | 'sold_out' };

/**
 * Única forma de criar ingresso, para qualquer canal. O ingresso nasce pendente, já com a
 * resposta do gateway e o horário dela gravados; quem a aplica é o worker (`settle.ts`).
 */
export async function purchaseTicket(
  { pool, gatewayDelayScale }: PurchaseDeps,
  request: PurchaseRequest,
): Promise<PurchaseResult> {
  const { eventId, cardNumber } = request;
  const buyerEmail = normalizeEmail(request.buyerEmail);
  if (!isValidEmail(buyerEmail) || !CARD_NUMBER.test(cardNumber)) {
    return { ok: false, reason: 'invalid_request' };
  }

  return withTransaction(pool, async (client): Promise<PurchaseResult> => {
    // Verificar e ocupar a vaga em um só UPDATE: compras simultâneas esperam na linha do evento,
    // e o Postgres reavalia o WHERE com o contador já atualizado pela anterior.
    const { rows } = await client.query<{ price_cents: number }>(
      `UPDATE events SET occupied_seats = occupied_seats + 1
        WHERE id = $1 AND status = 'published' AND occupied_seats < capacity
        RETURNING price_cents`,
      [eventId],
    );
    const event = rows[0];
    if (!event) return { ok: false, reason: await refusalReason(client, eventId) };

    const { outcome, delayMs } = simulateGateway(cardNumber);
    const ticket = await insertTicket(client, {
      ...request,
      buyerEmail,
      priceCents: event.price_cents,
      outcome,
      delayMs: delayMs * gatewayDelayScale,
    });
    return { ok: true, ticket };
  });
}

async function refusalReason(
  client: pg.PoolClient,
  eventId: string,
): Promise<'event_not_available' | 'sold_out'> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM events WHERE id = $1 AND status = 'published'`,
    [eventId],
  );
  return rowCount ? 'sold_out' : 'event_not_available';
}

async function insertTicket(
  client: pg.PoolClient,
  input: PurchaseRequest & {
    priceCents: number;
    outcome: 'approved' | 'declined';
    delayMs: number;
  },
): Promise<Ticket> {
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const { rows } = await client.query<TicketRow>(
      `INSERT INTO tickets (id, event_id, participant_id, buyer_email, code, price_cents,
                            card_last4, gateway_outcome, gateway_due_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
               clock_timestamp() + $9::float8 * interval '1 millisecond')
       ON CONFLICT (code) DO NOTHING
       RETURNING *`,
      [
        newId('tkt'),
        input.eventId,
        input.participantId,
        input.buyerEmail,
        newTicketCode(),
        input.priceCents,
        input.cardNumber.slice(-4),
        input.outcome,
        input.delayMs,
      ],
    );
    if (rows[0]) return toTicket(rows[0]);
  }
  throw new Error(`Nenhum código de ingresso livre em ${MAX_CODE_ATTEMPTS} tentativas`);
}
