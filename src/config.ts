export interface Config {
  host: string;
  port: number;
  databaseUrl: string;
  partnerApiKey: string;
  gatewayMode: 'simulated';
  /** Multiplica os atrasos do gateway simulado. 1 = atrasos do brief; menor que 1 só em testes. */
  gatewayDelayScale: number;
}

type Env = Record<string, string | undefined>;

export function loadConfig(env: Env = process.env): Config {
  // Variável vazia conta como ausente.
  const read = (name: string, fallback: string): string => env[name]?.trim() || fallback;

  const port = Number(read('PORT', '3000'));
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT deve ser um inteiro entre 1 e 65535');
  }

  const gatewayMode = read('GATEWAY_MODE', 'simulated');
  if (gatewayMode !== 'simulated') {
    throw new Error(`GATEWAY_MODE inválido: "${gatewayMode}" (único modo suportado: simulated)`);
  }

  const gatewayDelayScale = Number(read('GATEWAY_DELAY_SCALE', '1'));
  if (!Number.isFinite(gatewayDelayScale) || gatewayDelayScale <= 0) {
    throw new Error('GATEWAY_DELAY_SCALE deve ser um número maior que zero');
  }

  return {
    host: read('HOST', '0.0.0.0'),
    port,
    databaseUrl: read('DATABASE_URL', 'postgres://catraca:catraca@localhost:5432/catraca'),
    partnerApiKey: read('PARTNER_API_KEY', 'dev-partner-key'),
    gatewayMode,
    gatewayDelayScale,
  };
}
