import type { FastifyReply, FastifyRequest } from 'fastify';
import { html } from '../web/html.js';
import { sendPage } from '../web/page.js';

// Nos hooks, `await` na resposta espera o envio terminar; sem isso, o Fastify seguiria para a rota.

async function toLogin(reply: FastifyReply, next: string): Promise<void> {
  await reply.redirect(`/entrar?next=${encodeURIComponent(next)}`, 303);
}

async function forbid(reply: FastifyReply, message: string): Promise<void> {
  await sendPage(reply, 'Acesso negado', html`<h1>${message}</h1>`, 403);
}

export async function requireOrganizer(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.user) {
    // Depois do login o navegador faz GET, e uma rota de POST da área pode não ter página.
    const isPageView = request.method === 'GET' || request.method === 'HEAD';
    await toLogin(reply, isPageView ? request.url : '/organizador');
  } else if (request.user.role !== 'organizer') {
    await forbid(reply, 'Acesso restrito a organizadores');
  }
}

export async function requireParticipant(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  if (!request.user) {
    await toLogin(reply, request.url);
  } else if (request.user.role !== 'participant') {
    await forbid(reply, 'Acesso restrito a participantes');
  }
}
