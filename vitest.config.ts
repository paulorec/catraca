import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    // Todos os arquivos de teste usam o mesmo banco; em paralelo, um interferiria no outro.
    fileParallelism: false,
  },
});
