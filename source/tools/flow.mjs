import { open } from './common.mjs';
const root = process.argv[2] || new URL('../dist', import.meta.url).pathname;
const { page, base, wait, text, clickText, errors, close } = await open({ root, port: 4198 });
const check = (name, ok, extra = '') => console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
const go = async (hash) => { await page.goto(base + '#' + hash, { waitUntil: 'networkidle0' }); await wait(250); };
const demo = () => page.evaluate(() => JSON.parse(localStorage.getItem('couple-calendar-demo-v5')));

await go('/');
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });
await wait();

// 탭 4개와 오른쪽 위 설정
const tabs = await page.$$eval('.tabbar button', (b) => b.map((x) => x.innerText.replace(/\d+/g, '').trim()));
check('아래 탭: 일정·일기·알림·메모', tabs.join(',') === '일정,일기,알림,메모', tabs.join(','));
check('알림 배지 3 (안 본 하늘 기록)', (await page.$eval('.tabbar .badge-num', (e) => e.textContent)) === '3');
await page.click('[aria-label="설정"]');
await wait();
check('톱니바퀴 → 설정', page.url().endsWith('#/settings') && (await text()).includes('카테고리 추가'));

// 새 일정: 카테고리 고르기 → 추가 → 그 날짜의 달력으로
await go('/new?date=2026-12-10');
await page.type('.title-input', '테스트 저녁');
await clickText('.chip', '하늘');
await clickText('.ed-bar button', '저장');
await wait(500);
check('추가 후 달력으로, 그 날짜 선택', !page.url().includes('/new') && (await page.$eval('.grip-date', (e) => e.textContent)).includes('12월 10일'));
check('그날 목록에 보임', (await page.$$eval('.ev-row', (r) => r.map((x) => x.textContent))).some((t) => t.includes('테스트 저녁') && t.includes('하늘')));

// 일정 방: 엔터로 보내기, Shift+엔터는 줄바꿈
await clickText('.ev-row', '테스트 저녁');
await page.type('.composer textarea', '좋아요');
await page.keyboard.press('Enter');
await wait();
check('엔터로 댓글 보내기', (await page.$$eval('.bubble', (b) => b.map((x) => x.textContent))).includes('좋아요') && (await page.$eval('.composer textarea', (e) => e.value)) === '');
await page.type('.composer textarea', '첫 줄');
await page.keyboard.down('Shift');
await page.keyboard.press('Enter');
await page.keyboard.up('Shift');
await page.type('.composer textarea', '둘째 줄');
check('Shift+엔터는 줄 바꿈', (await page.$eval('.composer textarea', (e) => e.value)) === '첫 줄\n둘째 줄');
await page.keyboard.press('Enter');
await wait();
check('여러 줄도 엔터로 보내기', (await page.$$eval('.bubble', (b) => b.map((x) => x.textContent))).includes('첫 줄\n둘째 줄'));
// 한글 조합 중 엔터는 보내지 않음 (keyCode 229)
await page.type('.composer textarea', '조합');
await page.evaluate(() => {
  const ta = document.querySelector('.composer textarea');
  ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true, bubbles: true }));
});
await wait();
check('한글 조합 중 엔터는 안 보냄', (await page.$eval('.composer textarea', (e) => e.value)) === '조합');
await page.evaluate(() => { const ta = document.querySelector('.composer textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(ta, ''); ta.dispatchEvent(new Event('input', { bubbles: true })); });

await clickText('.bubble', '좋아요');
await page.click('.tapback button:nth-child(2)');
await wait();
check('반응 달기', (await page.$$('.reactions button')).length >= 1);

// 편집: 매주 월·수 반복
await clickText('.nav .tint-btn', '편집');
await page.select('.repeat-select', 'weekly');
await wait();
await clickText('.days-pick button', '월');
await clickText('.days-pick button', '수');
await clickText('.ed-bar button', '저장');
await wait(500);
await page.click('.room-sum-head');
await wait();
check('매주 여러 요일 반복', (await text()).includes('반복') && /매주 .*월.*수/.test(await text()), (await page.$eval('.room-sum', (e) => e.innerText)).replace(/\n/g, ' / '));
await go('/?d=2026-12-10');
check('날짜를 받아 열면 그날 목록이 펼쳐짐', !!(await page.$('.day-sheet.open')));
await page.keyboard.press('Escape'); // 접으면 달력에 막대
await wait(400);
const bars = await page.$$eval('.bar', (els) => els.filter((e) => e.textContent.includes('테스트 저녁')).length);
check('달력 막대가 여러 날에 (월·수·목)', bars >= 8, String(bars));

// 편집 화면: 뒤로(Esc)·취소는 이 화면만 닫는다. 고친 게 있으면 버릴지 묻는다
await go('/');
await page.click('[aria-label="이 날에 일정 추가"]').catch(async () => { await page.click('.sheet-grip .grip-text'); await wait(300); await page.click('[aria-label="이 날에 일정 추가"]'); });
await wait();
check('새 일정 화면 열림', page.url().includes('#/new'));
await page.keyboard.press('Escape');
await wait(400);
check('안 고쳤으면 뒤로 → 바로 달력', !page.url().includes('#/new') && !(await page.$('.dialog')), page.url());
await go('/new?date=2026-12-15');
await page.type('.title-input', '버릴 일정');
await page.keyboard.press('Escape');
await wait(300);
check('고쳤으면 뒤로 → 버릴지 물음', (await text()).includes('작성 중인 일정을 버릴까요?') && page.url().includes('#/new'));
await page.keyboard.press('Escape');
await wait(300);
check('한 번 더 뒤로 → 묻는 창만 닫힘', !(await page.$('.dialog')) && (await page.$eval('.title-input', (e) => e.value)) === '버릴 일정');
await clickText('.ed-bar button', '취소');
await page.click('.dialog .destructive');
await wait(400);
check('버리기 → 저장 없이 닫힘', !page.url().includes('#/new') && !(await demo()).events.some((e) => e.title === '버릴 일정'), page.url());

// 시작 시간을 옮기면 끝 시간도 같은 길이로 따라간다
await go('/new?date=2026-12-15');
await page.$eval('[aria-label="시작 시간"]', (el) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  set.call(el, '14:30');
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await wait(200);
check('끝 시간이 따라감 (1시간)', (await page.$eval('[aria-label="끝 시간"]', (e) => e.value)) === '15:30');
check('오전·오후로 크게 보임', (await text()).includes('오후 2:30') && (await text()).includes('오후 3:30'));
await go('/');

// 음력 매년
await go('/new?date=2026-12-12');
await page.type('.title-input', '음력 테스트');
await page.select('.repeat-select', 'lunar_yearly');
await wait();
const lunarSelects = await page.$$('.lunar-row select');
await lunarSelects[0].select('11');
await lunarSelects[1].select('1');
await wait();
check('음력 11월 1일 → 양력 안내', /올해는 양력 \d+월 \d+일/.test(await text()));
await clickText('.ed-bar button', '저장');
await wait(500);
await clickText('.ev-row', '음력 테스트');
await page.click('.room-sum-head');
await wait();
check('음력 일정 저장', (await text()).includes('음력 11월 1일 매년 반복'));

// 지우기 → 달력으로
await clickText('.nav .tint-btn', '편집');
await clickText('.ed-delete', '일정 삭제');
check('확인 창 뜸', (await page.$('.dialog')) !== null);
await page.click('.dialog .destructive');
await wait(600);
check('지운 뒤 달력으로', /#\/(\?.*)?$/.test(page.url()) && !(await text()).includes('음력 테스트'), page.url());

// 알림 탭: 내 기록은 '내가', 하늘 기록은 새 알림
await go('/activity');
const act = await text();
check('알림: 최신순 기록', act.includes('내가 댓글을 남겼어요') && act.includes('내가 일정을 바꿨어요') && act.includes('하늘님이 메모를 고쳤어요'));
check('알림: 새 알림 표시', (await page.$$('.act-row.unread')).length === 3);
await wait(300);
check('알림 탭을 보면 배지가 사라짐', (await page.$('.tabbar .badge-num')) === null);
await clickText('.act-row', '친구 모임');
check('알림 눌러 일정으로', page.url().includes('#/event/') && (await text()).includes('친구 모임'));

// 메모 → 일정으로 + 알림 기록
await go('/memo');
await page.click('[aria-label="새 메모"]');
await wait();
await page.type('.sheet .title-input', '강릉 여행');
await page.type('.sheet textarea', '커피거리');
await clickText('.sheet .tint-btn', '완료');
await wait();
check('메모 저장', (await text()).includes('강릉 여행'));
await clickText('.memo-row', '강릉 여행');
await clickText('.sheet button.row', '이 메모로 일정 만들기');
check('메모 → 새 일정 제목', (await page.$eval('.title-input', (e) => e.value)) === '강릉 여행');

// 기념일 한 줄이 넘어가는지
await go('/');
const t1 = await page.$eval('.ticker-item:last-child .t', (e) => e.textContent);
await wait(4600);
const t2 = await page.$eval('.ticker-item:last-child .t', (e) => e.textContent);
check('기념일 한 줄이 4초 뒤 다음 것으로', t1 !== t2, `${t1} → ${t2}`);

// 카테고리 가리기 (나에게만)
await page.click('[aria-label="카테고리"]'); await wait();
await clickText('.sheet button.row', '운동');
await clickText('.sheet .tint-btn', '완료');
check('운동 가리면 헬스 막대 사라짐', !(await page.$$eval('.bar', (b) => b.map((x) => x.textContent))).includes('헬스'));

// 하늘로 보기: 할 일 적기
await go('/settings');
await clickText('.segmented button', '하늘로 보기');
await go('/?d=2026-12-18');
await page.type('.todo-add input', '우체국 가기');
await page.keyboard.press('Enter');
await wait();
await page.type('.todo-add input', '꽃 사기');
await page.keyboard.press('Enter');
await wait();
check('할 일 엔터로 연달아 추가', (await page.$$eval('.todo-item .txt', (e) => e.map((x) => x.textContent))).join(',') === '우체국 가기,꽃 사기');
check('달력 칸에 할 일 표시', (await page.$eval('[data-date="2026-12-18"] .todo-badge', (e) => e.textContent)) === '2');
await page.click('.todo-item .circle-check');
await wait();
check('할 일 체크', (await page.$eval('.todo-head .count', (e) => e.textContent)).startsWith('1/2'));
const d = await demo();
check('할 일은 하루 한 목록', d.events.filter((e) => e.categoryId === 'cat-todo' && e.startDate === '2026-12-18').length === 1);
check('할 일은 알림 탭에 안 남음', !d.activity.some((a) => a.title === '할 일'));

// 편집 화면에서 할 일 카테고리 → 같은 날 목록에 이어 붙임
await go('/new?date=2026-12-18');
await clickText('.chip', '할 일');
await page.type('.ed-item input', '케이크 찾기');
await clickText('.ed-bar button', '저장');
await wait(500);
check('같은 날 목록에 이어 붙임', (await page.$$eval('.todo-item .txt', (e) => e.map((x) => x.textContent))).join(',') === '우체국 가기,꽃 사기,케이크 찾기');

// 지우는 할 일을 볼 수만
await go('/settings');
await clickText('.segmented button', '지우로 보기');
await go('/?d=2026-12-18');
check('지우는 할 일 추가 칸 없음', (await page.$('.todo-add')) === null && (await page.$$('.todo-item')).length === 3);
check('지우 카테고리 고르기에 할 일 없음', await (async () => { await go('/new?date=2026-12-19'); return !(await page.$$eval('.chip', (r) => r.map((x) => x.textContent))).some((t) => t.includes('할 일')); })());

// 검색
await go('/search');
await page.type('.search-field input', '렌터카');
await wait(600);
check('검색: 메모·대화', (await text()).includes('제주 여행'));

// 카테고리 추가
await go('/settings');
await clickText('button.row', '카테고리 추가');
await page.type('.sheet input', '병원');
await page.click('.palette button:nth-child(6)');
await clickText('.sheet .tint-btn', '추가');
await wait();
check('카테고리 추가', (await page.$$eval('.settings button.row', (r) => r.map((x) => x.textContent))).some((t) => t.includes('병원')));

// 사진 일기: 피드, 하트, 댓글, 새 일기(사진 고르기 → 줄여서 올리기), 크게 보기
await go('/settings');
await clickText('.segmented button', '지우로 보기');
await go('/diary');
await wait(600);
check('일기 피드: 예시 2편', (await page.$$('.post')).length === 2);
check('사진이 그려짐', await page.$eval('.post .photo img', (i) => i.complete && i.naturalWidth > 0).catch(() => false));
const hearts = () => page.$$eval('.post .heart', (b) => b.map((x) => x.getAttribute('aria-pressed')));
check('내가 누른 하트', (await hearts())[0] === 'true');
await page.click('.post .heart');
await wait();
check('하트 취소', (await hearts())[0] === 'false');
await page.type('.post .post-reply input', '또 가요');
await page.keyboard.press('Enter');
await wait();
check('댓글 달기: 이름 + 내용, 시간', (await page.$$eval('.post:first-of-type .post-thread li', (l) => l.map((x) => x.textContent))).some((t) => t.includes('지우 또 가요') && t.includes('방금')));
check('본문 앞에 쓴 사람', (await page.$eval('.post .post-body', (e) => e.textContent)).startsWith('하늘 퇴근길에'));
await page.click('.post .heart');
await wait();
check('하트 누르면 빨강', (await page.$eval('.post .heart', (e) => getComputedStyle(e).color)) === 'rgb(255, 59, 48)');
await page.click('.post .heart');
await wait();
await page.click('.post .slide');
await wait(500);
check('사진 크게 보기', (await page.$('.viewer')) !== null && (await page.$eval('.viewer-top', (e) => e.textContent)).includes('1 / 3'));
await page.keyboard.press('Escape');
await wait();
check('Esc 로 닫기', (await page.$('.viewer')) === null);
await page.click('[aria-label="새 일기"]');
await wait();
const [chooser] = await Promise.all([page.waitForFileChooser(), page.click('.pick.add')]);
await chooser.accept([new URL('./fixtures/exif.jpg', import.meta.url).pathname, new URL('./fixtures/wide.jpg', import.meta.url).pathname]);
await wait(1500);
check('고른 사진 2장 미리보기', (await page.$$('.pick > img')).length === 2);
check('찍은 날(EXIF)로 날짜', (await page.$eval('.sheet input[type=date]', (e) => e.value)) === '2025-05-17');
await page.type('.sheet textarea', '한강 피크닉');
await clickText('.sheet .tint-btn', '올리기');
await wait(1200);
check('새 일기 올라감', (await page.$('.sheet')) === null && (await text()).includes('한강 피크닉'));
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('couple-calendar-demo-v5')).diary.find((d) => d.body === '한강 피크닉'));
check('사진 크기: 긴 변 2560', saved && saved.photos[0].w === 2560 && saved.photos[0].h === 1920, JSON.stringify(saved?.photos.map((p) => [p.w, p.h])));

// 일정 복사: 일정 화면 '복사' → 내용이 채워진 새 일정 → 날짜 바꿔 저장 → 원본은 그대로
await go('/');
await go('/new?date=2026-12-11');
await page.type('.title-input', '복사할 저녁');
await page.click('.ed-add');
await page.type('.ed-item input', '와인');
await clickText('.ed-bar button', '저장');
await wait(500);
await clickText('.ev-row', '복사할 저녁');
await clickText('.nav .tint-btn', '복사');
await wait();
check('복사 → 새 일정에 내용 채워짐', page.url().includes('/new?copy=') && (await page.$eval('.title-input', (e) => e.value)) === '복사할 저녁' && (await page.$eval('.ed-item input', (e) => e.value)) === '와인' && (await page.$('.ed-delete')) === null);
await page.evaluate(() => {
  const el = document.querySelector('input[aria-label="시작 날짜"]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '2026-12-18');
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await wait();
await clickText('.ed-bar button', '저장');
await wait(500);
{
  const list = (await demo()).events.filter((e) => e.title === '복사할 저녁');
  check('복사본 저장, 원본 그대로', list.length === 2 && list.some((e) => e.startDate === '2026-12-11') && list.some((e) => e.startDate === '2026-12-18' && e.checklist[0]?.text === '와인'), JSON.stringify(list.map((e) => e.startDate)));
  check('복사 저장 후 달력의 새 날짜로', !page.url().includes('/new') && !page.url().includes('/event') && (await page.$eval('.grip-date', (e) => e.textContent)).includes('12월 18일'));
}

// 일정 화면 위 '삭제' → 확인 → 달력으로, 일정 없어짐
await clickText('.ev-row', '복사할 저녁');
await wait();
{ const b = await page.$$eval('.nav .tint-btn', (b) => b.map((x) => x.textContent.trim())); check('일정 화면 위 복사·편집·삭제', b.join(',').endsWith('복사,편집,삭제'), b.join(',')); }
await clickText('.nav .tint-btn', '삭제');
await wait();
await page.click('.dialog-actions .destructive');
await wait(500);
{
  const list = (await demo()).events.filter((e) => e.title === '복사할 저녁');
  check('일정 화면에서 바로 삭제', list.length === 1 && list[0].startDate === '2026-12-11' && !page.url().includes('/event'), JSON.stringify(list.map((e) => e.startDate)));
}

// 빈 날짜를 누르면 그 날짜로 일정 만들기, 일정 있는 날은 그날 목록
await go('/');
{
  const empty = await page.$$eval('.day[data-date]', (b) => b.map((x) => [x.dataset.date, x.getAttribute('aria-label')]).find(([, l]) => !l.includes('일정') && !l.includes('할 일'))?.[0]);
  await page.click(`[data-date="${empty}"]`);
  await wait();
  check('빈 날짜 → 일정 만들기', page.url().includes(`/new?date=${empty}`) && (await page.$('.title-input')) !== null, empty);
  await clickText('.ed-bar button', '취소');
  await wait();
  check('취소하면 달력, 그 날짜 골라짐', !page.url().includes('/new') && (await page.$eval('.day.selected', (e) => e.dataset.date)) === empty);
  await page.click('[data-date="2026-12-11"]');
  await wait();
  check('일정 있는 날은 그날 목록', !page.url().includes('/new') && (await page.$eval('.grip-date', (e) => e.textContent)).includes('12월 11일'));
}

// 첫 일기 쓰기 버튼: 안쪽 여백
await go('/diary');
{
  const pad = await page.evaluate(() => {
    const box = document.createElement('div');
    box.className = 'diary-empty';
    box.innerHTML = '<button class="big-btn">첫 일기 쓰기</button>';
    document.body.appendChild(box);
    const b = box.querySelector('button');
    const r = [parseFloat(getComputedStyle(b).paddingLeft), b.getBoundingClientRect().width];
    box.remove();
    return r;
  });
  check('첫 일기 쓰기 버튼 여백', pad[0] >= 20 && pad[1] >= 200, JSON.stringify(pad));
}

console.log('errors:', JSON.stringify(errors));
await close();
