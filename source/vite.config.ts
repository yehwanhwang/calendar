import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// base: './' — 어느 주소 아래에 올려도(Netlify, 하위 폴더, 미리보기) 그대로 돌아가게
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2020', outDir: 'dist', emptyOutDir: true },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'server/**/*.test.js'] },
});
