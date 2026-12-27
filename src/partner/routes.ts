import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyError, FastifyInstance } from 'fastify';
import type { AppDeps } from '../app.js';
import { listEventsOnSale, toOffsetIso } from '../events/catalog.js';
import { purchaseTicket } from '../tickets/purchase.js';
import { findTicketById } from '../tickets/tickets.js';
import { field } from '../web/forms.js';

const PURCHASE_ERROR_STATUS = {
  invalid_request: 422,
  event_not_available: 404,
  sold_out: 409,
} as const;

const sha256 = (value: string): Buffer => createHash('sha256').update(value).digest();

/** Confere só a forma do corpo; o conteúdo dos campos é validado por `purchaseTicket`. */
function readPurchase(body: unknown): { buyerEmail: string; cardNumber: string } | null {
  if (typeof body !== 'object' || body === null) return null;
  const { buyerEmail, cardNumber } = body as Record<string, unknown>;
  if (typeof buyerEmail !== 'string' || typeof cardNumber !== 'string') return null;
  return { buyerEmail, cardNumber };
}

/**
 * Escopo `/api/partner`, no contrato fixo do brief. A chave é conferida no onRequest, antes da
 * leitura do corpo, e o notFoundHandler próprio a faz valer também em rota desconhecida.
 */
export async function partnerApi(
  scope: FastifyInstance,
  { config, pool }: AppDeps,
): Promise<void> {
  const expectedKey = sha256(config.partnerApiKey);
  scope.addHook('onRequest', async (request, reply) => {
    const key = request.headers['x-api-key'];
    // Os resumos têm sempre o mesmo tamanho, como o timingSafeEqual exige.
    if (typeof key !== 'string' || !timingSafeEqual(sha256(key), expectedKey)) {
      await reply.code(401).send({ error: 'unauthorized' });
    }
  });

  // O app aceita formulários; aqui, só JSON.
  scope.removeAllContentTypeParsers();
  scope.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    scope.getDefaultJsonParser('error', 'error'),
  );

  scope.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'not_found' }));
  scope.setErrorHandler<FastifyError>((error, request, reply) => {
    // Só a leitura do corpo gera erro 4xx neste escopo: JSON quebrado, vazio ou de outro tipo.
    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) return reply.code(422).send({ error: 'invalid_request' });
    request.log.error(error, 'Falha na API de parceiros');
    return reply.code(500).send({ error: 'internal_error' });
  });

  scope.get('/events', async () => {
    const events = await listEventsOnSale(pool);
    return events.map(({ id, name, startsAt, priceCents, availableSeats }) => ({
      id,
      name,
      startsAt: toOffsetIso(startsAt),
      priceCents,
      availableSeats,
    }));
  });

  scope.post('/events/:eventId/purchases', async (request, reply) => {
    const purchase = readPurchase(request.body);
    const result = purchase
      ? await purchaseTicket(
          { pool, gatewayDelayScale: config.gatewayDelayScale },
          { ...purchase, eventId: field(request.params, 'eventId'), participantId: null },
        )
      : ({ ok: false, reason: 'invalid_request' } as const);
    if (!result.ok) {
      return reply.code(PURCHASE_ERROR_STATUS[result.reason]).send({ error: result.reason });
    }
    const { id, code, status } = result.ticket;
    return reply.code(202).send({ ticketId: id, code, status });
  });

  // De qualquer canal de venda.
  scope.get('/tickets/:ticketId', async (request, reply) => {
    const ticket = await findTicketById(pool, field(request.params, 'ticketId'));
    if (!ticket) return reply.code(404).send({ error: 'ticket_not_found' });
    const { id, code, eventId, status, checkedInAt } = ticket;
    return { ticketId: id, code, eventId, status, checkedIn: checkedInAt !== null };
  });
}
