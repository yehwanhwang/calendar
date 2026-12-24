// 탭 달력(직접 만드는 달력) 흐름: 새 달력 템플릿 셋(기본 달력 · 체크 달력 · 생리 주기), 기본 달력은 일정 달력과 똑같이,
// 체크 달력은 두 번 눌러 찍기, 생리 달력은 날짜 아래 원, 달력 목록(순서·숨기기), 달력이 하나일 때와 많을 때, 스티커.
// 사용: node tools/flow-tabs.mjs [dist] [캡처 폴더]
import { open } from './common.mjs';
const shots = process.argv[3];
const { page, base, wait, errors, close, clickText, text } = await open({ root: process.argv[2] || 'dist', port: 4321 });
let failed = 0;
const ok = (c, m) => {
  if (!c) failed++;
  console.log(c ? 'PASS' : 'FAIL', m);
};
const shot = async (name) => shots && (await page.screenshot({ path: `${shots}/${name}.png` }));
const day = (n) => new Date(Date.now() + 9 * 3600000 + n * 86400000).toISOString().slice(0, 10);
const bars = () => page.$$eval('.month-grid .bar', (l) => l.map((x) => x.textContent));
const dots = (kind) => page.$$eval(`.month-grid :is(.pdot, .pcheck).${kind}`, (l) => l.length);
const tabs = () => page.$$eval('.cal-tabs-scroll button', (l) => l.map((x) => x.textContent).join());
const onTab = () => page.$eval('.cal-tabs-scroll button.on', (e) => e.textContent);
const tab = (name) => clickText('.cal-tabs-scroll button', name);
/** 달력 칸 하나의 자리와 크기: 어느 탭에서나 같아야 한다 */
const grid = () => page.$eval('.month-grid', (e) => { const r = e.getBoundingClientRect(); return [r.top, r.height].map(Math.round).join(); });
/** 같은 날을 두 번 누른다 */
const twice = async (date) => {
  await page.click(`[data-date="${date}"]`);
  await page.click(`[data-date="${date}"]`);
  await wait();
};
const KEY = 'couple-calendar-demo-v11';
/** 미리보기 데이터를 바꿔 다시 연다(달력이 많을 때·하나일 때·없을 때) */
const withData = async (fn) => {
  await page.evaluate(
    (key, src) => {
      const d = JSON.parse(localStorage.getItem(key));
      new Function('d', `(${src})(d)`)(d);
      localStorage.setItem(key, JSON.stringify(d));
    },
    KEY,
    fn.toString(),
  );
  await page.reload({ waitUntil: 'networkidle0' });
  await wait(600);
};
// 이 달 안에서 예시가 비어 있는 날(예시는 오늘 -20일~+10일에 들어 있다)
const month = day(0).slice(0, 7);
const empty = [-26, -25, -24, -23, -22, -21, 14, 15, 16, 17, 18, 19, 20].map(day).find((d) => d.startsWith(month));
const phone = { width: 390, height: 844, deviceScaleFactor: 2 };

await page.setViewport(phone);
await page.goto(base + '#/', { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });
await wait(700);
ok((await tabs()) === '일정,근무,운동,생리,영양제', '탭 줄: 일정 + 만든 달력 넷');
ok(!!(await page.$('.cal-tabs-list')), '오른쪽 끝 목록 단추');
ok(!(await bars()).some((t) => /^(출근|재택|거래처)/.test(t)) && (await dots('mine')) === 0, '일정 달력에는 탭 달력의 일정·원이 안 보임');
const size = await grid();
const above = await page.evaluate(() => document.querySelector('.ticker').getBoundingClientRect().bottom <= document.querySelector('.cal-tabs').getBoundingClientRect().top);
ok(above, 'D-day 띠는 탭 줄 위');
await shot('01-일정');

// 기본 달력: 일정 달력과 같은 화면에 그 달력의 일정만. 빈 날을 누르면 그 달력에 새 일정
await tab('근무');
await wait();
const first = await bars();
ok(first.includes('출근') && first.includes('재택') && !first.some((t) => /헬스|모임/.test(t)), `기본 달력: 그 달력의 일정만 막대로(${first.length}개)`);
ok(!!(await page.$('.day-sheet')) && !(await page.$('.tab-panel')), '아래는 일정 달력과 같은 그날 시트');
ok(!(await page.$('.todo-badge')) && !!(await page.$('.ticker')), '할 일 숫자는 일정 달력에만, D-day 띠는 공통');
ok((await grid()) === size, `기본 달력: 달력 칸 크기가 일정 달력과 같음(${size})`);
await shot('02-기본달력-근무');
await page.click(`[data-date="${empty}"]`);
await wait(500);
ok(page.url().includes('/new?date=') && page.url().includes('cat=cat-shift'), '빈 날을 누르면 그 달력의 새 일정');
ok(!(await text('.screen')).includes('카테고리'), '탭 달력의 일정은 카테고리를 고르지 않음');
await page.type('[aria-label="제목"]', '외근');
await shot('03-기본달력-새일정');
await clickText('.ed-bar button', '저장');
await wait(700);
// 저장하고 돌아오면 일정 달력처럼 그날 시트가 펼쳐져 있다
ok((await onTab()) === '근무' && !!(await page.$('.day-sheet.open')) && (await text('.day-sheet')).includes('외근'), '저장하면 그 탭으로 돌아오고 그날 시트에 새 일정');
await shot('04-기본달력-그날');
await clickText('.day-sheet .rows li', '외근');
await wait(500);
ok(page.url().includes('/event/'), '일정을 누르면 일정 방');
await page.goBack();
await wait(500);
ok((await onTab()) === '근무', '돌아와도 그 탭 그대로');
await page.keyboard.press('Escape');
await wait(400);
ok((await bars()).includes('외근'), '시트를 접으면 달력에 새 막대');
await tab('일정');
await wait();
ok(!(await bars()).includes('외근'), '탭 달력에 넣은 일정은 일정 달력에 섞이지 않음');

// 체크 달력: 한 번 누르면 고르기만, 두 번 누르면 원이 찍히고 다시 두 번 누르면 지워진다
await tab('운동');
await wait();
ok((await bars()).length === 0 && (await dots('mine')) > 0 && (await dots('theirs')) > 0, '체크 달력: 막대 없이 날짜 아래 체크(내 것 + 상대 것)');
ok((await grid()) === size, '체크 달력: 달력 칸 크기가 일정 달력과 같음');
const mine = await dots('mine');
await page.click(`[data-date="${empty}"]`);
await wait(500);
ok((await dots('mine')) === mine && (await page.$eval('.day.selected', (e) => e.dataset.date)) === empty, '한 번 누르면 고르기만');
ok((await grid()) === size, '날짜를 골라도 크기 그대로');
await wait(900);
await page.click(`[data-date="${empty}"]`);
await wait();
ok((await dots('mine')) === mine + 1, '천천히 다시 눌러도 찍힘');
await twice(empty);
ok((await dots('mine')) === mine, '빠르게 두 번 누르면 지워짐');
await twice(empty);
ok((await dots('mine')) === mine + 1, '두 번 누르면 체크가 찍힘');
await shot('05-원찍는달력-운동');
await twice(empty);
ok((await dots('mine')) === mine, '다시 두 번 누르면 지워짐');
const theirs = await dots('theirs');
await clickText('.tp-chip', '하늘');
await wait();
ok((await dots('theirs')) === theirs + 1, '아래 칩으로 상대 것 넣기');
await clickText('.tp-chip', '하늘');
await wait();
ok((await dots('theirs')) === theirs, '상대 것 빼기');
await tab('영양제');
await wait();
ok((await dots('mine')) > 0 && (await dots('theirs')) === 0, '함께 쓰는 달력은 체크 하나');
await shot('06-원찍는달력-함께');

// 생리 달력: 날짜 아래 원(생리·예정·가임기·배란일, 아무것도 없는 날은 옅은 원)
await tab('생리');
await wait();
ok((await dots('fertile')) > 0 && (await dots('ovul')) > 0 && (await dots('none')) > 0 && (await bars()).length === 0, '생리 달력: 가임기·배란일 원과 옅은 빈 원');
ok((await grid()) === size, '생리 달력: 달력 칸 크기가 일정 달력과 같음');
const sub = () => page.$eval('.tp-sub', (e) => e.textContent);
const act = () => page.$$eval('.tp-chip', (l) => l.map((x) => x.textContent).join());
await page.evaluate(() => document.querySelector('.day:has(.pdot.none)').click());
await wait();
ok(/^다음 생리 \d+월 \d+일 · (오늘|D-\d+)$/.test(await sub()), `아무 날도 아니면 다음 생리 D-day: ${await sub()}`);
await shot('07-생리');
const before = await dots('rec');
await page.click(`[data-date="${day(0)}"]`);
await wait();
await clickText('.tp-chip', '생리 시작');
await wait();
ok((await page.$eval('.tp-sub', (e) => e.textContent)) === '생리 1일째' && (await dots('rec')) > before, '오늘 시작 → 생리 1일째, 분홍 원');
await clickText('.tp-chip', '기록 지우기');
await wait();
ok((await dots('rec')) === before, '첫날에서 기록 지우기');
await clickText('.tp-chip', '생리 시작');
await wait();
await page.click(`[data-date="${day(1)}"]`);
await wait();
ok((await act()) === '여기까지' && (await grid()) === size, '가운데 날은 여기까지, 크기 그대로');
await clickText('.tp-chip', '여기까지');
await wait();
ok((await act()) === '이 날 빼기' && (await dots('rec')) === before + 2, '여기까지 → 뒤가 빠짐');
await shot('07-생리-여기까지');
await page.click(`[data-date="${day(0)}"]`);
await wait();
await clickText('.tp-chip', '기록 지우기');
await wait();
const twiceOn = async (date) => {
  await wait();
  await wait();
  await page.click(`[data-date="${date}"]`);
  await page.click(`[data-date="${date}"]`);
  await wait();
};
const isRec = (date) => page.$eval(`[data-date="${date}"]`, (e) => !!e.querySelector('.pdot.rec'));
await twiceOn(day(0));
ok((await isRec(day(0))) && (await page.$eval('.tp-sub', (e) => e.textContent)) === '생리 1일째', '생리 달력: 빈 날을 두 번 누르면 시작');
await twiceOn(day(1));
ok(!(await isRec(day(1))) && (await isRec(day(0))), '채워진 날을 두 번 누르면 그 하루만 빠짐');
await twiceOn(day(1));
ok(await isRec(day(1)), '바로 옆 날을 두 번 누르면 하루 이어짐');
await shot('07-생리-두번');
await page.click(`[data-date="${day(0)}"]`);
await wait();
await clickText('.tp-chip', '기록 지우기');
await wait();
ok((await dots('rec')) === before, '두 번 눌러 넣은 기록도 지우기');

// 달력 목록: 이 달 요약, 고르기, 순서·숨기기
await page.click('.cal-tabs-list');
await wait(500);
const rows = await page.$$eval('.cal-list .row', (l) => l.map((x) => x.textContent));
ok(rows.some((t) => /^근무이 달 일정 \d+개/.test(t)) && rows.some((t) => /^운동지우 \d+ · 하늘 \d+/.test(t)) && rows.some((t) => /^생리예정 D-\d+/.test(t)), '목록에 달력마다 이 달 한 줄');
await shot('08-달력-목록');
await clickText('.sheet .tint-btn', '순서·숨기기');
await wait();
await page.click('[aria-label="영양제 위로"]');
await wait();
await page.click('[aria-label="운동 탭 줄에 보이기"]');
await wait();
await page.click('[aria-label="근무 아래로"]');
await wait();
await shot('09-순서-숨기기');
await clickText('.sheet .tint-btn', '완료');
await wait();
await page.keyboard.press('Escape');
await wait(400);
ok((await tabs()) === '일정,근무,영양제,생리', `숨긴 달력은 탭 줄에서 빠지고 순서가 바뀜(기본 달력도): ${await tabs()}`);
await page.click('.cal-tabs-list');
await wait(500);
await clickText('.cal-list .row', '운동');
await wait(500);
ok((await tabs()).includes(',운동') && (await dots('mine')) > 0, '숨긴 달력도 목록에서 열 수 있음');

// 새 달력: 틀 고르기(생리 달력은 이미 있어 빠진다)
await page.click('.cal-tabs-list');
await wait(500);
await clickText('.cal-list .row', '새 달력');
await wait(500);
ok((await page.$$eval('.cal-tpl .row', (l) => l.map((x) => x.querySelector('.k').firstChild.textContent).join())) === '기본 달력,체크 달력', '새 달력 틀: 기본 달력 · 체크 달력(생리 주기는 이미 있어 빠짐)');
await shot('10-새달력-템플릿');
await clickText('.cal-tpl .row', '체크 달력');
await wait(500);
await page.type('[aria-label="달력 이름"]', '독서');
await shot('11-새달력-원찍기');
await clickText('.sheet .tint-btn', '추가');
await wait(600);
ok((await onTab()) === '독서', '만들면 바로 그 달력이 열림');
await twice(empty);
ok((await dots('mine')) === 1, '새 달력에 두 번 눌러 찍기');
await page.click('.cal-tabs-list');
await wait(500);
await clickText('.cal-list .row', '새 달력');
await wait(500);
await clickText('.cal-tpl .row', '기본 달력');
await wait(500);
await page.type('[aria-label="달력 이름"]', '아이');
await shot('12-새달력-기본달력');
await clickText('.sheet .tint-btn', '추가');
await wait(900);
ok((await onTab()) === '아이' && !!(await page.$('.day-sheet')), '기본 달력을 만들면 일정 달력과 같은 화면이 열림');
await page.click(`[data-date="${empty}"]`);
await wait(500);
ok(page.url().includes('/new?date='), '새 기본 달력의 빈 날 → 새 일정');
await page.goBack();
await wait(500);

// 생리 달력이 없으면 틀이 셋
await withData((d) => {
  for (const m of d.members) {
    if (m.prefs.calTabs) m.prefs.calTabs.list = m.prefs.calTabs.list.filter((t) => t.kind !== 'period');
    if (m.prefs.marks) delete m.prefs.marks.period;
  }
});
await page.click('.cal-tabs-list');
await wait(500);
await clickText('.cal-list .row', '새 달력');
await wait(500);
ok((await page.$$('.cal-tpl .row')).length === 3, '생리 달력이 없으면 틀이 셋(기본 달력 · 체크 달력 · 생리 주기)');
await shot('13-새달력-템플릿-셋');
await clickText('.cal-tpl .row', '생리 주기');
await wait(600);
ok((await onTab()) === '생리' && (await dots('none')) > 0, '생리 주기는 고르면 바로 만들어짐');

// 달력이 많을 때: 탭 줄은 옆으로 밀리고 목록 단추는 그대로
await withData((d) => {
  const t = d.members[0].prefs.calTabs;
  t.list = [...t.list, ...['독서2', '약', '물주기', '용돈', '산책', '청소'].map((name, i) => ({ id: `cal-more-${i}`, name, kind: 'mark', color: ['pink', 'indigo', 'mint', 'yellow', 'brown', 'green'][i] }))];
});
const fit = await page.$eval('.cal-tabs-scroll', (e) => [e.scrollWidth > e.clientWidth, e.parentElement.querySelector('.cal-tabs-list').getBoundingClientRect().right <= window.innerWidth]);
ok(fit[0] && fit[1], '달력이 많으면 탭 줄이 옆으로 넘기고 목록 단추는 화면 안에');
await shot('14-달력-많을때');
await page.click('.cal-tabs-list');
await wait(500);
await clickText('.cal-list .row', '청소');
await wait(500);
ok((await page.$eval('.cal-tabs-scroll button.on', (e) => e.getBoundingClientRect().right)) <= 390 - 48 - 20, '목록에서 고른 달력이 탭 줄에 보이게 밀림');

// 달력이 하나일 때, 없을 때
await withData((d) => {
  d.events = d.events.filter((e) => !d.categories.some((c) => c.tab && c.id === e.categoryId));
  d.categories = d.categories.filter((c) => !c.tab);
  for (const m of d.members) if (m.prefs.calTabs) m.prefs.calTabs.list = m.prefs.calTabs.list.filter((t) => t.id === 'cal-gym').map((t) => ({ ...t, hidden: false }));
});
ok((await tabs()) === '일정,운동', '달력이 하나여도 같은 모양');
await shot('15-달력-하나');
await withData((d) => {
  for (const m of d.members) if (m.prefs.calTabs) m.prefs.calTabs.list = [];
});
ok(!(await page.$('.cal-tabs')), '만든 달력이 없으면 탭 줄이 없음');

await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });
await wait(600);
await page.evaluate((d) => document.querySelector(`[data-date="${d}"]`).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })), day(3));
await wait(500);
ok((await text('.sticker-sheet')).includes('🎂'), '상대가 붙인 스티커가 창에 보임');
await page.click('.sticker-on button');
await wait();
ok((await page.$$('.sticker-on button')).length === 0, '상대가 붙인 스티커도 떨어짐');
await page.keyboard.press('Escape');
await wait(400);
// 일정 달력 칸에는 안 보이지만 그날 한 마디(칸 이름표·고른 날 한 줄)에는 탭 달력에 넣은 것이 말로 나온다
const said = await page.$eval(`[data-date="${day(3)}"]`, (e) => e.getAttribute('aria-label'));
ok(/근무 출근·거래처 미팅/.test(said) && /하늘 운동/.test(said), `일정 달력의 그날 한 마디에 탭 달력에 넣은 것이 말로: ${said}`);

await page.goto(base + '#/settings', { waitUntil: 'networkidle0' });
await wait(500);
const rowsOf = (label) => page.$$eval('.group-label', (l, label) => [...(l.find((x) => x.textContent === label)?.nextElementSibling?.querySelectorAll('.row') ?? [])].map((x) => x.textContent), label);
const catRows = await rowsOf('카테고리');
const tabRows = await rowsOf('탭 달력');
ok(tabRows.some((t) => t.startsWith('근무기본 달력')) && tabRows.some((t) => t.startsWith('운동체크')) && !catRows.some((t) => t.startsWith('근무')), `설정: 탭 달력 묶음에 종류가 보이고, 기본 달력은 카테고리 목록에 없음: ${tabRows.join('|')}`);
await clickText('.row', '근무');
await wait(500);
ok((await text('.sheet')).includes('달력 고치기'), '기본 달력을 누르면 달력 고치기(이름·색·알림)');
await shot('16-달력-고치기');
await page.keyboard.press('Escape');
await wait(400);

await page.goto(base + '#/', { waitUntil: 'networkidle0' });
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await wait(600);
await tab('근무');
await wait(500);
await shot('17-넓은화면-기본달력');
await tab('운동');
await wait(500);
const wideMine = await dots('mine');
await twice(empty);
ok((await dots('mine')) === wideMine + 1, '넓은 화면: 두 번 눌러 찍기');
await shot('18-넓은화면-원찍기');
await tab('생리');
await wait(500);
await shot('19-넓은화면-생리');

// 작은 폰(360×640)에서도 아래 한 줄이 넘치지 않고 크기가 같다
await page.setViewport({ width: 360, height: 640, deviceScaleFactor: 2 });
await wait(500);
const small = await grid();
await shot('20-작은폰-생리');
await tab('운동');
await wait();
const inside = await page.$$eval('.tp-chip', (l) => l.every((x) => x.getBoundingClientRect().right <= window.innerWidth - 8));
ok((await grid()) === small && inside, '작은 폰: 크기가 같고 칩이 화면 안');
await shot('21-작은폰-체크');
await tab('일정');
await wait();
ok((await grid()) === small, '작은 폰: 일정 달력도 같은 크기');

console.log('errors', errors);
await close();
process.exit(failed || errors.length ? 1 : 0);
