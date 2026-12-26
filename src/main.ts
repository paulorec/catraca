import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { migrate } from './db/migrate.js';
import { createPool } from './db/pool.js';
import { seed } from './db/seed.js';
import { startGatewayWorker } from './gateway/worker.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl);
const app = await buildApp({ config, pool, logger: true });
let worker: ReturnType<typeof startGatewayWorker> | undefined;
app.addHook('onClose', async () => {
  await worker?.stop();
  await pool.end();
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close());
}

// Só abre a porta depois de migrar e semear: /health respondendo significa pronto para uso.
const applied = await migrate(pool);
app.log.info({ applied }, 'Migrations em dia');
await seed(pool);
app.log.info('Seed aplicada');
await app.listen({ host: config.host, port: config.port });
worker = startGatewayWorker({ pool, log: app.log });
