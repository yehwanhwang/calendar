// 개인정보처리방침·이용약관·계정 삭제 안내의 빈칸({{NAME}} 등)을 채운다.
// node tools/fill-legal.mjs NAME="나란" EMAIL="help@example.com" OPERATOR="홍길동" DATE="2027년 1월 1일" \
//   STORAGE_COMPANY="Cloudflare, Inc." STORAGE_COUNTRY="미국 등"
// 넘기지 않은 칸은 그대로 둔다. 남은 빈칸이 있으면 목록을 보여 준다.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const files = ['privacy/index.html', 'terms/index.html', 'delete-account/index.html'];
const values = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const i = a.indexOf('=');
    return [a.slice(0, i), a.slice(i + 1)];
  }),
);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let left = new Set();
for (const f of files) {
  const p = join(root, f);
  let s = readFileSync(p, 'utf8');
  for (const [k, v] of Object.entries(values)) s = s.split(`{{${k}}}`).join(k === 'STORAGE_COMPANY' ? v : esc(v));
  writeFileSync(p, s);
  for (const m of s.matchAll(/\{\{([A-Z_]+)\}\}/g)) left.add(m[1]);
}
console.log(left.size ? `남은 빈칸: ${[...left].join(', ')}` : '빈칸을 모두 채웠어요.');
process.exitCode = left.size ? 1 : 0;
