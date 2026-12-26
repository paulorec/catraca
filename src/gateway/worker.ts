import type { FastifyBaseLogger } from 'fastify';
import type { Pool } from '../db/pool.js';
import { settleDueTickets } from '../tickets/settle.js';

/**
 * Aplica, a cada intervalo, as respostas vencidas do gateway. Todo o estado está no banco: depois
 * de reiniciar, o primeiro ciclo resolve o que venceu com o app parado.
 */
export function startGatewayWorker({
  pool,
  log,
  intervalMs = 250,
}: {
  pool: Pool;
  log: FastifyBaseLogger;
  intervalMs?: number;
}): { stop(): Promise<void> } {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let current: Promise<void>;

  async function cycle(): Promise<void> {
    try {
      const settled = await settleDueTickets(pool);
      if (settled > 0) log.info({ settled }, 'Respostas do gateway aplicadas');
    } catch (error) {
      log.error(error, 'Falha ao aplicar respostas do gateway');
    }
    // O próximo só é agendado quando este termina, para os ciclos não se sobreporem.
    if (!stopped) timer = setTimeout(run, intervalMs);
  }
  function run(): void {
    current = cycle();
  }
  run();

  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await current;
    },
  };
}
