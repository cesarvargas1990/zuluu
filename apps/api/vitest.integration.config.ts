import { tmpdir } from 'node:os';
import { join } from 'node:path';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.int.spec.ts'],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    env: {
      NODE_ENV: 'test',
      AUTH_RATE_LIMIT: '10000',
      // Almacén privado temporal para las pruebas de gestión documental.
      DOCUMENTOS_STORAGE_PATH: join(tmpdir(), 'zulu-documentos-int'),
      // Clave ficticia: las pruebas de documentos verifican el ciclo con cifrado en reposo.
      DOCUMENTOS_ENC_KEY: Buffer.alloc(32, 7).toString('base64'),
    },
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
