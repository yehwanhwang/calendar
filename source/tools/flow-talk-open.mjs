// 대화 탭을 열 때 옛 카드가 먼저 비치지 않는지(정리 중에는 '•••', 다시 열면 바로 지난번 모습)
//   node tools/flow-talk-open.mjs [화면 폴더] [캡처 폴더]
import fs from 'node:fs';
import { open } from './common.mjs';

const [root = 'dist', out = '/tmp/talk-open'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const { page, base, wait, errors, close } = await open({ root, port: 8798, dark: true });
const check = (name, ok, extra = '') => {
  if (!ok) process.exitCode = 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}  ${extra}`);
};
// 사본이 없는 첫 방문에 잠깐 비워 둔 모습
const BLANK = '카드0 정리없음 대화0';
// 화면이 바뀔 때마다 대화 줄기에 무엇이 보이는지 적는다
await page.evaluateOnNewDocument(() => {
  window.__seen = [];
  const look = () => {
    if (!location.hash.startsWith('#/activity') || !document.querySelector('.talk-scroll')) return;
    const cards = [...document.querySelectorAll('.talk > .talk-news .news-line')].filter((x) => x.textContent.includes('님이')).length;
    const d = document.querySelector('.talk-digest .bubble');
    const now = `카드${cards} 정리${d ? (d.textContent === '•••' ? '중' : '됨') : '없음'} 대화${document.querySelectorAll('.talk-partner').length}`;
    if (window.__seen.at(-1) !== now) window.__seen.push(now);
  };
  new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true });
});
const go = async (hash, ms) => {
  await page.evaluate((h) => ((window.__seen = []), (location.hash = h)), hash);
  await wait(ms);
  return page.evaluate(() => window.__seen);
};
try {
  await page.goto(base, { waitUntil: 'networkidle0' });
  await wait(800);
  let seen = await go('#/activity', 400);
  await page.screenshot({ path: `${out}/1-정리-중.png` });
  await wait(1200);
  seen = await page.evaluate(() => window.__seen);
  await page.screenshot({ path: `${out}/2-정리됨.png` });
  const last = seen.at(-1);
  const cards = last?.match(/카드(\d+)/)?.[1];
  check('처음 열 때 옛 카드가 비치지 않음', seen.length > 0 && /정리됨/.test(last) && seen.every((x) => x === BLANK || x.startsWith(`카드${cards} `)), seen.join(' → '));
  await go('#/', 400);
  seen = await go('#/activity', 1300);
  check('다시 열면 처음부터 지난번 모습', seen.length === 1 && seen[0] === last, seen.join(' → '));
  check('오류 없음', errors.length === 0, errors.join(' | '));
} finally {
  await close();
}
