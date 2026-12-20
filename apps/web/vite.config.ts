/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, Plugin } from 'vite';

/** Remplace __API_URL__ dans index.html (préconnexion et préchargement du catalogue, US-10). */
const apiUrlInHtml = (apiUrl: string, siteUrl: string): Plugin => ({
  name: 'secondtech-api-url',
  transformIndexHtml: (html) =>
    html.replaceAll('__API_URL__', apiUrl.replace(/\/$/, '')).replaceAll('__SITE_URL__', siteUrl.replace(/\/$/, '')),
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [
      react(),
      apiUrlInHtml(env.VITE_API_URL ?? 'http://localhost:3000', env.VITE_SITE_URL ?? 'http://localhost:5173'),
    ],
    server: { port: 5173 },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test-setup.ts'],
      coverage: {
        include: ['src/**/*.{ts,tsx}'],
        exclude: [
          'src/main.tsx',
          'src/**/*.test.{ts,tsx}',
          'src/test-setup.ts',
          'src/test-utils.tsx',
          'src/vite-env.d.ts',
        ],
        thresholds: { lines: 80, branches: 75, functions: 75, statements: 80 },
      },
    },
  };
});
