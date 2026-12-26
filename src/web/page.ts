import type { FastifyReply } from 'fastify';
import type { Html } from './html.js';
import { layout } from './layout.js';

/** Envia uma página com o layout e a navegação do usuário atual. */
export function sendPage(
  reply: FastifyReply,
  title: string,
  content: Html,
  statusCode = 200,
): FastifyReply {
  return reply
    .code(statusCode)
    .type('text/html; charset=utf-8')
    .send(layout(title, content, reply.request.user));
}
