// 미리보기(데모)를 HTML 파일 하나로 묶는다 — 어디서 열어도 추가 파일 없이 돈다
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

const stripExternal: Plugin = {
  name: 'strip-external',
  transformIndexHtml(html) {
    return html
      .replace(/\s*<script src="\.\/config\.js"><\/script>/, '')
      .replace(/\s*<link rel="manifest"[^>]*>/, '')
      .replace(/\s*<link rel="apple-touch-icon"[^>]*>/, '')
      .replace(/<link rel="icon"[^>]*>/, '<link rel="icon" href="data:," />')
      .replace('<title>부부 캘린더</title>', '<title>부부 캘린더 미리보기</title>');
  },
};

export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile(), stripExternal],
  publicDir: false,
  build: { target: 'es2020', outDir: 'preview', emptyOutDir: true },
});
