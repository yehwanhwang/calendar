// 예시 데이터 화면 흐름(폰 크기): 탭·새 일정·일정 방·반복(격주·끝·이 날만)·장소·미리 알림·여러 날 복사·할 일·메모·검색·일기·설정.
// 사용: node tools/flow.mjs [dist] [캡처 폴더]
import { day, open } from './common.mjs';
const shots = process.argv[3];
const { page, base, wait, text, clickText, errors, close } = await open({ root: process.argv[2] || new URL('../dist', import.meta.url).pathname, port: 4198 });
let failed = 0;
const check = (name, ok, extra = '') => {
  if (!ok) failed++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
};
const go = async (hash) => {
  await page.goto(base + '#' + hash, { waitUntil: 'networkidle0' });
  await wait(250);
};
const demo = () => page.evaluate(() => JSON.parse(localStorage.getItem('couple-calendar-demo-v12')));
const shot = async (name) => shots && (await page.screenshot({ path: `${shots}/${name}.png` }));
const fill = (sel, v) =>
  page.$eval(
    sel,
    (el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    },
    v,
  );
const url = () => page.url();
const evs = async (title) => (await demo()).events.filter((e) => e.title === title);
const rows = () => page.$$eval('.ev-row', (r) => r.map((x) => x.textContent));
const barDays = (title) => page.$$eval('.bar', (b, t) => b.filter((x) => x.textContent.includes(t)).length, title);

await go('/');
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });
await wait(500);

const tabs = await page.$$eval('.tabbar button', (b) => b.map((x) => x.getAttribute('aria-label').split(',')[0]));
check('아래 탭: 일정·일기·대화·메모', tabs.join(',') === '일정,일기,대화,메모', tabs.join(','));

// 빈 날: 처음엔 고르기만, 다시 누르면 새 일정(앱과 같게)
const blank = day(9); // 일요일(예시의 평일에는 출근이 있다)
await page.click(`[data-date="${blank}"]`);
await wait();
check('빈 날을 처음 누르면 고르기만', !url().includes('/new') && (await page.$eval('.grip-date', (e) => e.textContent)).includes('27일'));
await page.click(`[data-date="${blank}"]`);
await wait();
check('다시 누르면 그 날짜로 새 일정', url().includes(`/new?date=${blank}`));

// 새 일정: 장소·미리 알림
await page.type('.title-input', '테스트 저녁');
await page.type('[aria-label="장소"]', '성수동 어느집');
if (!(await page.$('[aria-label="시작 시간"]'))) {
  await page.click('.switch');
  await wait();
}
await fill('[aria-label="시작 시간"]', '14:30');
await wait(200);
check('끝 시간이 따라감 (1시간)', (await page.$eval('[aria-label="끝 시간"]', (e) => e.value)) === '15:30');
await page.select('[aria-label="미리 알림"]', '30');
await shot('01-새일정');
await clickText('.ed-bar button', '저장');
await wait(500);
check('저장하면 그날 목록에', (await rows()).some((t) => t.includes('테스트 저녁')));
let [e] = await evs('테스트 저녁');
check('장소·미리 알림 저장', e.place === '성수동 어느집' && e.remind === 30, JSON.stringify([e.place, e.remind]));
await clickText('.ev-row', '테스트 저녁');
check('일정 방: 장소를 누르면 지도, 30분 전 알림', (await page.$eval('.d-place', (a) => a.href)).startsWith('https://map.naver.com/p/search/') && (await text()).includes('30분 전 알림'));
await shot('02-일정방');

// 대화: 엔터로 보내기, 한글 조합 중에는 안 보냄
await page.type('.composer textarea', '좋아요');
await page.keyboard.press('Enter');
await wait();
check('엔터로 보내기', (await page.$$eval('.bubble', (b) => b.map((x) => x.textContent))).includes('좋아요'));
await page.type('.composer textarea', '조합');
await page.evaluate(() => document.querySelector('.composer textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true, bubbles: true })));
await wait();
check('한글 조합 중 엔터는 안 보냄', (await page.$eval('.composer textarea', (x) => x.value)) === '조합');

// 여러 날 복사
await page.click('.nav [aria-label="일정 복사"]');
await wait();
for (const d of ['29', '31']) await clickText('.copy-grid button', d);
await shot('03-복사');
await clickText('.sheet .tint-btn', '2일에 복사');
await wait(600);
const copies = (await evs('테스트 저녁')).map((x) => x.startDate).sort();
check('여러 날 복사', copies.join() === '2026-12-27,2026-12-29,2026-12-31', copies.join());

// 반복: 격주·끝나는 날
await go('/new?date=2026-12-01&title=격주모임');
await page.select('[aria-label="반복"]', 'biweekly');
await wait();
await clickText('.tint-btn', '계속');
await fill('[aria-label="반복이 끝나는 날"]', '2026-12-29');
await wait(200);
await shot('04-반복');
await clickText('.ed-bar button', '저장');
await wait(500);
await page.keyboard.press('Escape');
await wait(500);
[e] = await evs('격주모임');
check('격주 + 끝나는 날', e.repeat === 'weekly' && e.repeatEvery === 2 && e.repeatUntil === '2026-12-29' && (await barDays('격주모임')) === 3, `${await barDays('격주모임')}번`);
// 이 날만 고치기
await go(`/event/${e.id}?d=2026-12-15`);
await clickText('.nav .tint-btn', '편집');
await shot('05-이날만');
await clickText('.dialog button', '이 날만');
await wait();
await fill('.title-input', '격주모임(장소 바뀜)');
await clickText('.ed-bar button', '저장');
await wait(600);
[e] = await evs('격주모임');
const [one] = await evs('격주모임(장소 바뀜)');
check('이 날만 고치기: 따로 된 일정 + 원래 반복에서 그날만 빠짐', one?.startDate === '2026-12-15' && one.repeat === 'none' && e.skipDates.join() === '2026-12-15');
// 이 날부터 뒤로 지우기
await go(`/event/${e.id}?d=2026-12-29`);
await clickText('.nav .tint-btn', '삭제');
await clickText('.dialog button', '이 날부터 뒤로 모두');
await wait(600);
[e] = await evs('격주모임');
check('이 날부터 뒤로 지우기', e?.repeatUntil === '2026-12-28', e?.repeatUntil);

// 고친 게 있으면 뒤로 가기에도 묻는다
await go('/');
for (let i = 0; i < 2; i++) {
  await page.click('[data-date="2026-12-13"]');
  await wait();
}
await page.type('.title-input', '버릴 일정');
const goBack = () => page.evaluate(() => history.back());
await goBack();
await wait(500);
check('고치다 뒤로 가면 버릴지 물음', (await text()).includes('작성 중인 일정을 버릴까요?') && url().includes('/new'), url());
await clickText('.dialog button', '취소');
await wait(300);
check('취소하면 쓰던 그대로', (await page.$eval('.title-input', (x) => x.value)) === '버릴 일정');
await goBack();
await wait(500);
await page.click('.dialog .destructive');
await wait(600);
check('버리기 → 저장 없이 나감', !url().includes('/new') && !(await evs('버릴 일정')).length, url());

// 음력 매년
await go('/new?date=2026-12-12&title=음력');
await page.select('[aria-label="반복"]', 'lunar_yearly');
await wait();
const lunar = await page.$$('.lunar-row select');
await lunar[0].select('11');
await lunar[1].select('1');
await wait();
check('음력 11월 1일 → 양력 안내', /올해는 양력 \d+월 \d+일/.test(await text()));
await clickText('.ed-bar button', '저장');
await wait(500);

// 할 일: 내 것만, 눌러서 고치고 지우기
await go(`/?d=${day(0)}`);
const todos = () => page.$$eval('.todo-item .txt', (l) => l.map((x) => x.value || x.textContent));
const theirs = (await demo()).events.filter((x) => x.categoryId === 'cat-todo' && x.startDate === day(0) && x.createdBy === 'demo-b').flatMap((x) => x.checklist.map((c) => c.text));
check('상대 할 일은 안 보임', theirs.length > 0 && !(await todos()).some((t) => theirs.includes(t)), `상대: ${theirs.join()} / 보임: ${(await todos()).join()}`);
await page.type('.todo-add input', '우체국');
await page.keyboard.press('Enter');
await wait();
await clickText('.todo-item button.txt', '우체국');
await page.keyboard.press('End');
await page.keyboard.type(' 가기');
await shot('09-할일');
await page.keyboard.press('Enter');
await wait();
check('할 일 눌러서 고치기', (await todos()).includes('우체국 가기'), (await todos()).join());
await clickText('.todo-item button.txt', '우체국 가기');
await page.click('.todo-item .txt-x');
await wait();
check('X 로 지우기', !(await todos()).some((t) => t.includes('우체국')));

// 메모: 저장·버릴지 묻기
await go('/memo');
await page.click('[aria-label="새 메모"]');
await wait();
await page.type('.sheet .title-input', '여권 번호');
await page.type('.sheet textarea', '서랍 둘째 칸');
await clickText('.sheet .tint-btn', '취소');
check('메모 취소하면 버릴지 물음', (await text()).includes('쓰던 메모를 버릴까요?'));
await clickText('.dialog button', '취소');
await clickText('.sheet .tint-btn', '완료');
await wait();
check('메모 저장', (await text()).includes('여권 번호'));

// 일기: 쓰다 닫으면 묻기
await go('/diary');
await wait(400);
check('일기 피드', (await page.$$('.post')).length >= 2);
await page.click('[aria-label="새 일기"]');
await wait();
await page.type('.sheet textarea', '한강에서 자전거');
await page.keyboard.press('Escape');
await wait();
check('일기 쓰다 Esc → 버릴지 물음', (await text()).includes('쓰던 일기를 버릴까요?'));
await clickText('.dialog button', '취소');
await clickText('.sheet .tint-btn', '올리기');
await wait(800);
check('일기 올림', (await text()).includes('한강에서 자전거'));

// 검색: 일정·메모·일기·대화
await go('/search');
const find = async (q) => {
  await fill('.search-field input', q);
  await wait(600);
  return text();
};
check('검색: 메모', (await find('둘째 칸')).includes('서랍 둘째 칸'));
check('검색: 일기', (await find('자전거')).includes('한강에서 자전거'));
check('검색: 장소', (await find('성수동 어느집')).includes('테스트 저녁'));
await shot('06-검색');

// 기념일 화면 주소가 열린다(알림을 누르면 여기로)
const ann = (await demo()).events.find((x) => x.isAnniversary);
await go(`/anniversary?e=${ann.id}`);
await wait(800);
check('기념일 화면', !!(await page.$('.ann-view .dday')));

// 설정: 프로필, 내려받기
await go('/settings');
await clickText('button.row', '지우');
check('내 프로필 창', (await text()).includes('내 프로필') && !!(await page.$('.profile-pic')));
await shot('07-프로필');
await page.keyboard.press('Escape');
await wait();
check('내 데이터 내려받기', (await text()).includes('내 데이터 내려받기'));
await shot('08-설정');
check('콘솔 오류 없음', errors.length === 0, errors.join(' | '));
await close();
process.exit(failed ? 1 : 0);
