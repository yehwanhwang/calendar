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
});
