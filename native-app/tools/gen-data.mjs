// 웹(source/)과 같은 공휴일·음력 자료를 Kotlin 파일로 만든다.
// 쓰는 법: cd source && npm ci && node ../native-app/tools/gen-data.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(path.resolve('package.json'));
const KoreanLunarCalendar = require('korean-lunar-calendar');
const { getHolidayPreset } = await import(path.resolve('node_modules/@hyunbinseo/holidays-kr/dist/index.js'));

const holidays = {};
// 달력에 흔히 쓰는 이름으로 (법정 명칭 → 평소 부르는 이름). 웹 src/lib/holidays.ts 와 같게.
const FRIENDLY = [['기독탄신일', '크리스마스'], ['1월 1일', '신정'], ['3ㆍ1절', '삼일절'], ['제22대국회의원선거', '국회의원 선거'], ['제21대 국회의원선거', '국회의원 선거']];
const friendly = (n) => FRIENDLY.reduce((s, [a, b]) => s.replaceAll(a, b), n);
for (let y = 2018; y <= 2030; y++) {
  try {
    Object.assign(holidays, await getHolidayPreset(String(y)));
  } catch {
    /* 자료가 없는 해 */
  }
}

// 음력 달이 시작하는 양력 날(1970-01-01 부터의 날 번호)과 그 달(연·월·윤달)
const DAY = 86400000;
const cal = new KoreanLunarCalendar();
const starts = [];
let prev = '';
const from = Date.UTC(1950, 0, 1) / DAY;
const to = Date.UTC(2051, 0, 1) / DAY;
let last = from;
for (let n = from; n < to; n++) {
  const d = new Date(n * DAY);
  if (!cal.setSolarDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())) break;
  const l = cal.getLunarCalendar();
  const key = `${l.year}-${l.month}-${l.intercalation ? 1 : 0}`;
  if (key !== prev) {
    starts.push([n, l.year, l.month, l.intercalation ? 1 : 0, l.day]);
    prev = key;
  }
  last = n;
}
// 첫 항목은 달 중간에서 시작할 수 있다 → 1일부터 시작하는 첫 달부터 쓴다
while (starts.length && starts[0][4] !== 1) starts.shift();
const packed = starts.map(([n, y, m, leap]) => [n, y * 100 + m, leap]);
const endDay = last + 1;

const hol = Object.entries(holidays)
  .sort()
  .map(([d, names]) => `        "${d}" to "${names.map(friendly).join(', ').replace(/"/g, '\\"')}",`)
  .join('\n');

const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
const lunarLines = chunk(packed.flat(), 18).map((c) => '        ' + c.join(', ') + ',').join('\n');

const out = `// 자동 생성 파일 — 고치지 말고 native-app/tools/gen-data.mjs 를 다시 돌린다.
package com.vizney.calendar.domain

internal object CalendarData {
    /** 공휴일·대체공휴일 (우주항공청 월력요항, @hyunbinseo/holidays-kr) */
    val holidays: Map<String, String> = mapOf(
${hol}
    )

    /** 음력 달 시작: [양력 날 번호, 음력 연*100+월, 윤달(1)] 반복 (korean-lunar-calendar) */
    val lunarMonths: IntArray = intArrayOf(
${lunarLines}
    )

    /** 표가 끝나는 날 번호(이 날부터는 모름) */
    const val LUNAR_END_DAY = ${endDay}
}
`;
const dest = path.resolve('../native-app/app/src/main/java/com/vizney/calendar/domain/CalendarData.kt');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, out);
console.log(`holidays ${Object.keys(holidays).length}, lunar months ${packed.length}, until ${new Date(endDay * DAY).toISOString().slice(0, 10)}`);
