import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyError, FastifyInstance } from 'fastify';
import type { AppDeps } from '../app.js';
import { listEventsOnSale, toOffsetIso } from '../events/catalog.js';

const sha256 = (value: string): Buffer => createHash('sha256').update(value).digest();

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
}
