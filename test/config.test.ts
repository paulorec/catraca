import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

describe('loadConfig', () => {
  it('usa os defaults de dev sem nenhuma variável', () => {
    expect(loadConfig({})).toMatchObject({
      port: 3000,
      partnerApiKey: 'dev-partner-key',
      gatewayMode: 'simulated',
      gatewayDelayScale: 1,
    });
  });

  it('lê as variáveis e trata valor vazio como ausente', () => {
    const config = loadConfig({ PARTNER_API_KEY: 'outra', GATEWAY_DELAY_SCALE: '0.01', PORT: '' });
    expect(config).toMatchObject({ partnerApiKey: 'outra', gatewayDelayScale: 0.01, port: 3000 });
  });

  it.each([
    { GATEWAY_MODE: 'real' },
    { GATEWAY_DELAY_SCALE: '0' },
    { GATEWAY_DELAY_SCALE: 'abc' },
    { PORT: '99999' },
  ])('rejeita valor inválido: %o', (env) => {
    expect(() => loadConfig(env)).toThrow();
  });
});
