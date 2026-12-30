import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';

// 서비스 이름은 src/lib/brand.ts 의 BRAND_NAME 한 곳에서. index.html·manifest·sw.js 의 %BRAND_NAME% 을 빌드 때 채운다.
const brandName = /BRAND_NAME = '([^']+)'/.exec(readFileSync(resolve(__dirname, 'src/lib/brand.ts'), 'utf8'))?.[1] ?? '';

function brand(): Plugin {
  let outDir = 'dist';
  return {
    name: 'brand-name',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    transformIndexHtml: (html) => html.replaceAll('%BRAND_NAME%', brandName),
    closeBundle() {
      for (const f of ['manifest.webmanifest', 'sw.js']) {
        const p = resolve(outDir, f);
        if (existsSync(p)) writeFileSync(p, readFileSync(p, 'utf8').replaceAll('%BRAND_NAME%', brandName));
      }
    },
  };
}

// base: './' — 어느 주소 아래에 올려도(Netlify, 하위 폴더, 미리보기) 그대로 돌아가게
export default defineConfig({
  base: './',
  plugins: [react(), brand()],
  build: { target: 'es2020', outDir: 'dist', emptyOutDir: true },
  test: { environment: 'node', env: { TZ: 'Asia/Seoul' }, include: ['src/**/*.test.ts', 'server/**/*.test.js'] },
});
