// cron 식은 wrangler.jsonc(언제 돌지)와 worker.js 의 CRONS(무엇을 할지) 두 곳에 있다. 다르면 그 일은 돌지 않는다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (name) => readFileSync(new URL(`../../cloudflare/${name}`, import.meta.url), 'utf8');
const CRON = /['"]((?:\S+ ){4}\S+)['"]/g;
const configured = [...read('wrangler.jsonc').match(/"crons":\s*\[(.*?)\]/s)[1].matchAll(CRON)].map((m) => m[1]);
const worker = read('worker.js');
const handled = [...worker.matchAll(/^ {2}'((?:\S+ ){4}\S+)':/gm)].map((m) => m[1]);

describe('cron', () => {
  it('wrangler.jsonc 와 worker.js 의 식이 같다', () => {
    expect(configured.length).toBeGreaterThan(0);
    expect([...handled].sort()).toEqual([...configured].sort());
  });

  it('쉬는 날 제안은 목요일 20시(한국)다. 클라우드플레어 요일은 1=일 … 7=토', () => {
    const line = worker.split('\n').find((l) => l.includes("'weeklyDateSuggest'"));
    const [, hour, , , day] = line.match(/'([^']+)':/)[1].split(' ');
    expect(['일', '월', '화', '수', '목', '금', '토'][Number(day) - 1]).toBe('목');
    expect(Number(hour) + 9).toBe(20);
  });
});
