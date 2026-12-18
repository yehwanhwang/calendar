// 미리보기(데모)를 HTML 파일 하나로 묶는다 — 어디서 열어도 추가 파일 없이 돈다
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 서비스 이름은 src/lib/brand.ts 의 BRAND_NAME 한 곳에서(vite.config.ts 와 같게)
const brandName = /BRAND_NAME = '([^']+)'/.exec(readFileSync(resolve(__dirname, 'src/lib/brand.ts'), 'utf8'))?.[1] ?? '';

const stripExternal: Plugin = {
  name: 'strip-external',
  transformIndexHtml(html) {
    return html
      .replace(/\s*<script src="\.\/config\.js"><\/script>/, '')
      .replace(/\s*<link rel="manifest"[^>]*>/, '')
      .replace(/\s*<link rel="apple-touch-icon"[^>]*>/, '')
      .replace(/<link rel="icon"[^>]*>/, '<link rel="icon" href="data:," />')
      .replace('<title>%BRAND_NAME%</title>', `<title>${brandName} 미리보기</title>`)
      .replaceAll('%BRAND_NAME%', brandName);
  },
};

export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile(), stripExternal],
  publicDir: false,
  build: { target: 'es2020', outDir: 'preview', emptyOutDir: true },
});
