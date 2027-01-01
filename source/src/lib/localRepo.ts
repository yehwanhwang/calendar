// 미리보기용 저장소: 예시 데이터로 시작하고, 이 기기의 브라우저에만 저장한다.
import { attachText, type AiAttached } from './aiAttach';
import type { Activity, CalEvent, Category, Comment, DiaryPost, Member, Memo, Role, TrashItem } from './types';
import type { AuthUser, Repo, Table } from './repo';
import { addDays, newId, todayLocal, weekday } from './dates';
import { lunarToSolar, solarToLunar } from './lunar';
import { pdfBody, pdfName } from './pdfFile';
import { videoText, videoType } from './videoFile';
import { BOT_NAME, BOT_NAME_MAX, botProfile, worthReading } from './bot';

const KEY = 'couple-calendar-demo-v12';
// 예시 두 사람: 지우(만든 사람, 자리 a)·하늘(들어온 사람, 자리 b)
const PERSON_A = 'demo-a';
const PERSON_B = 'demo-b';

interface DemoData {
  me: string;
  members: Member[];
  categories: Category[];
  events: CalEvent[];
  comments: Comment[];
  memos: Memo[];
  activity: Activity[];
  diary: DiaryPost[];
  /** 휴지통(서버 features/trash.js 흉내) */
  trash?: DemoTrash[];
}

interface DemoTrash {
  id: string;
  kind: TrashItem['kind'];
  deletedBy: string;
  deletedAt: string;
  events?: CalEvent[];
  comments?: Comment[];
  memos?: Memo[];
  diary?: DiaryPost[];
}

const TRASH_DAYS = 30;
function toTrash(data: DemoData, t: Omit<DemoTrash, 'id' | 'deletedBy' | 'deletedAt'>) {
  data.trash = [{ id: newId(), deletedBy: data.me, deletedAt: stamp(), ...t }, ...(data.trash ?? [])];
}
function trashView(t: DemoTrash, me: string): TrashItem {
  const base = { id: t.id, kind: t.kind, deletedBy: t.deletedBy, deletedAt: t.deletedAt, expiresAt: new Date(Date.parse(t.deletedAt) + TRASH_DAYS * 86400000).toISOString() };
  if (t.kind === 'event') {
    const e = t.events![0];
    const talk = t.comments ?? [];
    return { ...base, title: e.title, date: e.startDate, endDate: e.endDate, time: e.startTime, categoryId: e.categoryId, comments: talk.length, photos: talk.reduce((n, c) => n + (c.video ? 0 : (c.photos?.length ?? 0)), 0), canPurge: true };
  }
  if (t.kind === 'memo') {
    const m = t.memos![0];
    return { ...base, title: m.title || m.body.split('\n')[0].slice(0, 60), body: m.body.slice(0, 120), categoryId: m.categoryId ?? null, canPurge: true };
  }
  const d = t.diary![0];
  return { ...base, title: d.body.split('\n')[0].slice(0, 60), date: d.date, photo: d.photos[0]?.t ?? null, photos: d.photos.length, canPurge: d.createdBy === me };
}

function stamp(): string {
  return new Date().toISOString();
}

const CAT = {
  both: 'cat-both',
  a: 'cat-a',
  b: 'cat-b',
  todo: 'cat-todo',
  workout: 'cat-workout',
  work: 'cat-work',
  shift: 'cat-shift',
};

function baseEvent(p: Partial<CalEvent> & Pick<CalEvent, 'title' | 'startDate'>): CalEvent {
  const now = stamp();
  return {
    id: newId(),
    categoryId: CAT.both,
    endDate: p.startDate,
    startTime: null,
    endTime: null,
    repeat: 'none',
    repeatDays: [],
    lunarMonth: null,
    lunarDay: null,
    lunarLeap: false,
    isAnniversary: false,
    memo: '',
    checklist: [],
    sourceUid: null,
    createdBy: PERSON_A,
    updatedBy: PERSON_A,
    createdAt: now,
    updatedAt: now,
    ...p,
  };
}

function todoList(date: string, items: Array<[string, boolean]>): CalEvent {
  return baseEvent({
    title: '할 일',
    categoryId: CAT.todo,
    startDate: date,
    createdBy: PERSON_B,
    updatedBy: PERSON_B,
    checklist: items.map(([text, done]) => ({ id: newId(), text, done, doneBy: done ? PERSON_B : null })),
  });
}

/** 오늘을 기준으로 한 예시 데이터 — 언제 열어도 이번 달에 볼거리가 있게 */
export function seed(today = todayLocal()): DemoData {
  const d = (n: number) => addDays(today, n);
  // 서버가 처음 만드는 카테고리와 같은 모양: 함께 · 두 사람 이름 · 할 일
  const categories: Category[] = [
    { id: CAT.both, name: '함께', color: 'purple', owner: 'both', kind: 'event', notify: true, sort: 0 },
    { id: CAT.a, name: '지우', color: 'blue', owner: 'a', kind: 'event', notify: true, sort: 1 },
    { id: CAT.b, name: '하늘', color: 'pink', owner: 'b', kind: 'event', notify: true, sort: 2 },
    { id: CAT.todo, name: '할 일', color: 'orange', owner: 'both', kind: 'todo', notify: false, sort: 3 },
    { id: CAT.workout, name: '운동', color: 'green', owner: 'a', kind: 'event', notify: false, sort: 4 },
    { id: CAT.work, name: '출근', color: 'gray', owner: 'b', kind: 'event', notify: false, sort: 5 },
    // 기본 달력(탭으로 따로 쓰는 카테고리): 이 일정은 일정 달력에 섞이지 않고 '근무' 탭에서만 보인다
    { id: CAT.shift, name: '근무', color: 'indigo', owner: 'a', kind: 'event', notify: false, sort: 6, tab: true },
  ];

  const brunch = baseEvent({ title: '성수동 브런치', startDate: d(2), startTime: '11:00', endTime: '13:00', memo: '11시 예약, 2명', createdBy: PERSON_B, updatedBy: PERSON_B });
  const walk = baseEvent({ title: '망원동 산책', startDate: d(-3), startTime: '14:00', endTime: '17:00' });
  const trip = baseEvent({
    title: '제주 여행',
    startDate: d(21),
    endDate: d(24),
    memo: '숙소: 애월\n렌터카 픽업 10시',
    checklist: [
      { id: newId(), text: '신분증', done: false, doneBy: null },
      { id: newId(), text: '충전기', done: false, doneBy: null },
      { id: newId(), text: '우산', done: true, doneBy: PERSON_A },
    ],
  });
  const hike = baseEvent({ title: '중미산 등산', startDate: d(5), startTime: '08:00', endTime: '14:00', memo: '중미산 자연휴양림 1박 후 아침에 출발', checklist: [{ id: newId(), text: '물 2L', done: true, doneBy: PERSON_A }] });
  let tue = d(0);
  while (weekday(tue) !== 2) tue = addDays(tue, 1);
  const recycle = baseEvent({ title: '분리수거', startDate: addDays(tue, -14), startTime: '21:00', endTime: '21:30', repeat: 'weekly', repeatDays: [2] });

  // 40일 뒤 날짜를 음력으로 바꿔 '음력 매년' 예시를 만든다
  const lunarTarget = solarToLunar(d(40));
  const lunarStart = lunarTarget ? lunarToSolar(lunarTarget.year - 2, lunarTarget.month, lunarTarget.day) : null;
  const grandma = baseEvent({
    title: '할머니 생신',
    startDate: lunarStart ?? d(40),
    repeat: lunarTarget ? 'lunar_yearly' : 'yearly',
    lunarMonth: lunarTarget?.month ?? null,
    lunarDay: lunarTarget?.day ?? null,
  });

  const met = baseEvent({ title: '처음 만난 날', startDate: addDays(d(17), -365), repeat: 'yearly', isAnniversary: true });
  const firstTrip = baseEvent({ title: '첫 여행 간 날', startDate: addDays(d(60), -365), repeat: 'yearly', isAnniversary: true });
  const dinner = baseEvent({ title: '팀 회식', categoryId: CAT.a, startDate: d(0), startTime: '19:00', endTime: '21:30' });
  const friends = baseEvent({ title: '친구 모임', categoryId: CAT.b, startDate: d(5), startTime: '18:30', endTime: '21:00', createdBy: PERSON_B, updatedBy: PERSON_B });
  const gym = baseEvent({ title: '헬스', categoryId: CAT.workout, startDate: d(-30), startTime: '07:00', endTime: '08:00', repeat: 'weekly', repeatDays: [1, 3, 5] });
  const work = baseEvent({
    title: '출근',
    categoryId: CAT.work,
    startDate: d(-30),
    startTime: '09:00',
    endTime: '18:00',
    repeat: 'weekly',
    repeatDays: [1, 2, 3, 4, 5],
    createdBy: PERSON_B,
    updatedBy: PERSON_B,
  });

  // 지난 일정 몇 개 — 앨범 탭에 쌓이는 모습을 보여 준다
  const past = [
    baseEvent({ title: '한강 피크닉', startDate: d(-12), startTime: '13:00', endTime: '17:00', createdBy: PERSON_B, updatedBy: PERSON_B }),
    baseEvent({ title: '회사 워크숍', categoryId: CAT.a, startDate: d(-8), endDate: d(-7) }),
    baseEvent({ title: '동창 모임', categoryId: CAT.b, startDate: d(-16), startTime: '19:00', endTime: '22:00', createdBy: PERSON_B, updatedBy: PERSON_B }),
    baseEvent({ title: '전시회 데이트', startDate: d(-20), startTime: '15:00', endTime: '18:00' }),
    baseEvent({ title: '가평 캠핑', startDate: d(-45), endDate: d(-44), memo: '장작은 캠핑장에서 구매' }),
  ];

  const todos = [
    todoList(d(-1), [['은행 들르기', true]]),
    todoList(d(0), [['장보기 (우유, 계란)', true], ['세탁소 맡기기', false], ['관리비 납부', false]]),
    todoList(d(1), [['택배 반품 접수', false]]),
  ];

  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const c = (eventId: string, authorId: string, body: string, minutesAgo: number, reactions: Comment['reactions'] = []): Comment => ({
    id: newId(),
    eventId,
    authorId,
    authorName: null,
    body,
    createdAt: ago(minutesAgo),
    reactions,
  });
  const comments = [
    c(brunch.id, PERSON_B, '11시에 성수역 3번 출구에서 봐요', 180),
    c(brunch.id, PERSON_A, '좋아요, 예약해 둘게요', 150, [{ userId: PERSON_B, emoji: '❤️' }]),
    c(walk.id, PERSON_A, '다음엔 한강까지 걸어가요', 3000),
    c(trip.id, PERSON_B, '렌터카는 내가 예약할게요', 600, [{ userId: PERSON_A, emoji: '👍' }]),
    c(hike.id, PERSON_B, '휴양림에서 1박 하고 아침에 올라가요', 900),
    c(hike.id, PERSON_B, '저녁은 휴양림 앞 식당 예약해 둘게요', 899),
    c(hike.id, PERSON_A, '좋아요 8시 출발!', 880),
    // 미리 챙겨요: 실제 서버는 매일 아침 일정을 읽고 알맞은 날 남긴다
    {
      ...c(hike.id, '', '아래는 영상 3도인데 정상(834m)은 영하 7도예요. 지난 화요일에 눈이 와서 정상 길에 눈과 얼음이 남아 있다는 후기가 많아요. 바람까지 불면 체감 영하 13도라 손이 금방 얼어요.', 60),
      authorId: null,
      authorName: BOT_NAME,
      bot: true,
      items: ['아이젠', '장갑', '핫팩'],
      prepFor: d(5),
    },
  ];
  // 물음에는 AI 가 로봇 참여자로 대화에 답한다
  const asked = c(hike.id, PERSON_B, '몇 시까지 내려와야 안 어두워?', 40);
  comments.push(asked, {
    ...c(hike.id, '', '그날 해는 오후 5시 20분쯤 져요. 산속은 4시 반이면 어둑해지니 2시에 내려오는 계획이면 넉넉해요. 늦어질 때를 생각해 헤드랜턴 하나는 챙기면 좋아요.', 39),
    authorId: null,
    authorName: BOT_NAME,
    bot: true,
    replyTo: asked.id,
    items: ['헤드랜턴'],
  });
  const memos: Memo[] = [
    { id: newId(), title: '가고 싶은 곳', body: '양양 서피비치\n강릉 커피거리', categoryId: CAT.both, createdBy: PERSON_B, createdAt: ago(4000), updatedAt: ago(30) },
    { id: newId(), title: '클라이밍 다음 목표', body: '초록 난이도 다 풀기', categoryId: CAT.workout, createdBy: PERSON_A, createdAt: ago(4500), updatedAt: ago(900) },
    { id: newId(), title: '사고 싶은 것', body: '로봇청소기 필터', createdBy: PERSON_A, createdAt: ago(5000), updatedAt: ago(5000) },
  ];
  const a = (kind: Activity['kind'], actorId: string, minutesAgo: number, target: CalEvent | Memo, detail = ''): Activity => ({
    id: newId(),
    kind,
    actorId,
    eventId: 'startDate' in target ? target.id : null,
    memoId: 'startDate' in target ? null : target.id,
    title: target.title,
    detail,
    eventDate: 'startDate' in target ? target.startDate : null,
    createdAt: ago(minutesAgo),
  });
  const ph = (n: number, w = 2560, h = 1920) => ({ f: `demo-f${n}`, t: `demo-t${n}`, w, h });
  const diary: DiaryPost[] = [
    {
      id: newId(),
      date: d(-1),
      body: '퇴근길에 첫눈 🌨️ 붕어빵 사 들고 걸어왔어요',
      photos: [ph(1, 1920, 2400), ph(2), ph(3, 1920, 2400)],
      likes: [PERSON_A],
      comments: [{ id: newId(), authorId: PERSON_A, body: '다음엔 같이 걸어요', createdAt: ago(300) }],
      createdBy: PERSON_B,
      createdAt: ago(400),
      updatedAt: ago(400),
    },
    { id: newId(), date: d(-45), body: '가평 캠핑 🔥 장작 타는 소리 최고', photos: [ph(4), ph(5, 2400, 2400)], likes: [PERSON_B], comments: [], createdBy: PERSON_A, createdAt: ago(45 * 1440), updatedAt: ago(45 * 1440) },
  ];
  // 지우는 2시간 40분 전에 알림 탭을 봤다 — 그 뒤 하늘이 한 일 3개가 새 알림으로 보인다
  const activity: Activity[] = [
    a('memo_updated', PERSON_B, 30, memos[0]),
    {
      id: newId(),
      kind: 'ai_brief',
      actorId: null,
      eventId: null,
      memoId: null,
      title: '오늘 브리핑',
      detail: '오늘은 저녁 7시에 팀 회식이 있어요. 남은 할 일은 2개예요. 내일은 일정이 없고, 중미산 등산이 5일 남았는데 준비물은 아직 물만 챙겨 두셨어요.',
      eventDate: d(0),
      createdAt: ago(100),
    },
    { id: newId(), kind: 'ai_prep', actorId: null, eventId: hike.id, memoId: null, title: hike.title, detail: '정상은 아침에 영하 6도까지 내려가고 지난주 눈이 남아 있어요. 아이젠과 장갑을 챙겨 가요.', eventDate: hike.startDate, createdAt: ago(60 * 25) },
    a('event_created', PERSON_B, 90, friends),
    a('reaction', PERSON_B, 140, brunch, '❤️ 좋아요, 예약해 둘게요'),
    a('comment', PERSON_A, 150, brunch, '좋아요, 예약해 둘게요'),
    a('comment', PERSON_B, 180, brunch, '11시에 성수역 3번 출구에서 봐요'),
    a('event_created', PERSON_B, 200, brunch),
    { id: newId(), kind: 'diary_created', actorId: PERSON_B, eventId: null, memoId: null, diaryId: diary[0].id, title: diary[0].body, detail: '', eventDate: diary[0].date, createdAt: ago(400) },
    a('reaction', PERSON_A, 590, trip, '👍 렌터카는 내가 예약할게요'),
    a('comment', PERSON_B, 600, trip, '렌터카는 내가 예약할게요'),
    a('event_created', PERSON_A, 60 * 26, dinner),
    a('checklist', PERSON_A, 60 * 30, trip, '1/3 완료'),
    a('event_updated', PERSON_A, 60 * 50, trip),
  ];

  // 기본 달력 '근무'의 일정: 날마다 다른 것을 일정처럼 적는다
  const shifts = [
    ...[-20, -18, -13, -11, -6, -4, 1, 3, 8, 10].map((n) => baseEvent({ title: '출근', categoryId: CAT.shift, startDate: d(n) })),
    ...[-19, -12, -5, 2, 9].map((n) => baseEvent({ title: '재택', categoryId: CAT.shift, startDate: d(n) })),
    baseEvent({ title: '거래처 미팅', categoryId: CAT.shift, startDate: d(3), startTime: '14:00', endTime: '15:00', memo: '견적서 출력해 가기' }),
  ];

  return {
    me: PERSON_A,
    members: [
      // 미리보기에서는 '출근'을 가려 둔 상태로 시작 — 카테고리 버튼에서 켜 볼 수 있다
      // 탭 달력 예시 넷: 기본 달력 '근무'(일정처럼 쓴다) · 체크 달력 '운동'(각자) · 생리 주기 · 체크 달력 '영양제'(함께)
      {
        userId: PERSON_A,
        role: 'a',
        name: '지우',
        prefs: {
          hidden: [CAT.work],
          seenAt: ago(160),
          aiConsent: ago(9000),
          calTabs: {
            at: ago(9000),
            list: [
              { id: CAT.shift, name: '근무', kind: 'events', color: 'indigo' },
              { id: 'cal-gym', name: '운동', kind: 'mark', color: 'green' },
              { id: 'period', name: '생리', kind: 'period', color: 'red' },
              { id: 'cal-pill', name: '영양제', kind: 'mark', color: 'orange', who: 'together' },
            ],
          },
          marks: {
            name: '출근',
            work: true,
            dates: [],
            days: { [d(9)]: ['🏃'] },
            cals: {
              'cal-gym': [-19, -16, -12, -9, -5, -2, 2, 6, 9].map(d),
              'cal-pill': [-12, -11, -10, -8, -7, -6, -5, -3, -2, -1, 0].map(d),
            },
          },
        },
      },
      // 하늘의 생리 기록 두 번(28일 간격) → 나흘 뒤가 다음 예정일이라 달력 위 띠에도 보인다
      { userId: PERSON_B, role: 'b', name: '하늘', prefs: { marks: { days: { [d(3)]: ['🎂'] }, period: [-52, -51, -50, -49, -48, -24, -23, -22, -21, -20].map(d), cals: { 'cal-gym': [-18, -12, -11, -4, 3, 6].map(d) } } } },
    ],
    categories,
    events: [brunch, walk, trip, hike, recycle, grandma, met, firstTrip, dinner, friends, gym, work, ...shifts, ...past, ...todos],
    comments,
    memos,
    activity,
    diary,
  };
}

// 브라우저 저장소가 막힌 환경(미리보기 등)에서도 돌아가게 메모리로 물러선다
let memory: DemoData | null = null;
/** 미리보기에서 정리한 소식(실제 서버는 정리를 남겨 두고 늘 돌려준다) */
let demoNews: unknown[] = [];

function load(): DemoData {
  if (memory) return memory;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      memory = JSON.parse(raw) as DemoData;
      return memory;
    }
  } catch {
    /* 저장소를 쓸 수 없으면 메모리만 */
  }
  memory = seed();
  persist();
  return memory;
}

function persist() {
  try {
    if (memory) localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    /* 무시 */
  }
}

export function resetDemo() {
  memory = seed();
  persist();
}

export function switchDemoUser(role: Role) {
  const data = load();
  data.me = role === 'b' ? PERSON_B : PERSON_A;
  persist();
}

// ---- 알림 탭 기록: 서버(server/core.js)와 같은 규칙 ----
const COLLAPSE_MS = 10 * 60_000;

function log(data: DemoData, entry: Omit<Activity, 'id' | 'actorId' | 'createdAt'>) {
  const now = Date.now();
  const target = entry.eventId ?? entry.memoId;
  // 같은 사람이 10분 안에 같은 걸 또 고치면 한 줄로 합친다
  if (entry.kind === 'event_updated' || entry.kind === 'checklist' || entry.kind === 'memo_updated') {
    const i = data.activity.findIndex(
      (x) => x.actorId === data.me && x.kind === entry.kind && (x.eventId ?? x.memoId) === target && now - Date.parse(x.createdAt) < COLLAPSE_MS,
    );
    if (i >= 0) data.activity.splice(i, 1);
  }
  data.activity.unshift({ ...entry, id: newId(), actorId: data.me, createdAt: new Date(now).toISOString() });
  if (data.activity.length > 300) data.activity.length = 300;
}

/** 알림을 끈 카테고리(출근·운동·할 일 등)는 기록하지 않는다 */
function notifies(data: DemoData, e: CalEvent): boolean {
  return data.categories.find((c) => c.id === e.categoryId)?.notify !== false;
}

function checkSummary(e: CalEvent): string {
  return e.checklist.length ? `${e.checklist.filter((x) => x.done).length}/${e.checklist.length} 완료` : '';
}

function sameExceptChecklist(a: CalEvent, b: CalEvent): boolean {
  const strip = (e: CalEvent) => JSON.stringify({ ...e, checklist: null, updatedAt: null, updatedBy: null, createdAt: null, createdBy: null });
  return strip(a) === strip(b);
}

function eventLog(e: CalEvent, kind: Activity['kind'], detail = ''): Omit<Activity, 'id' | 'actorId' | 'createdAt'> {
  return { kind, eventId: e.id, memoId: null, title: e.title, detail, eventDate: e.startDate };
}

// ---- 미리보기 사진: 올린 사진은 이번 방문 동안만, 예시 사진은 그려서 만든다 ----
const demoPhotos = new Map<string, string>();
const demoPdfs = new Map<string, Blob>();
/** 미리보기에서 올린 동영상 주소(새로 고침하면 사라진다) */
const demoVideos = new Map<string, string>();
const SCENES = [
  ['#9ec9ff', '#e9f3ff', '#5b7a52', '#fff6c8'],
  ['#ffb37a', '#ffe0c2', '#5d4a63', '#fff1a6'],
  ['#c7d6e8', '#f4f6f9', '#e9eef4', '#ffffff'],
  ['#1d2540', '#40507d', '#15231b', '#ffd27a'],
  ['#7fd1c7', '#e4fbf7', '#3d7f6e', '#fffbe0'],
];
function drawScene(id: string): Promise<string> {
  const n = Number(/\d+/.exec(id)?.[0] ?? 0);
  const [sky1, sky2, ground, sun] = SCENES[n % SCENES.length];
  const tall = n === 1 || n === 3;
  const c = document.createElement('canvas');
  c.width = tall ? 864 : 1080;
  c.height = tall ? 1080 : n === 5 ? 1080 : 810;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, sky1);
  grad.addColorStop(1, sky2);
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = sun;
  g.beginPath();
  g.arc(c.width * (0.25 + (n % 3) * 0.25), c.height * 0.32, c.width * 0.09, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = ground;
  g.beginPath();
  g.moveTo(0, c.height);
  for (let x = 0; x <= c.width; x += 20) g.lineTo(x, c.height * (0.68 + 0.07 * Math.sin(x / (120 + n * 30) + n)));
  g.lineTo(c.width, c.height);
  g.fill();
  return new Promise((resolve) => c.toBlob((b) => resolve(URL.createObjectURL(b!)), 'image/jpeg', 0.85));
}

const listeners = new Set<(t: Table) => void>();
function changed(t: Table) {
  persist();
  listeners.forEach((cb) => cb(t));
}

export const localRepo: Repo = {
  mode: 'demo',

  async currentUser(): Promise<AuthUser> {
    const data = load();
    const m = data.members.find((x) => x.userId === data.me);
    return { id: data.me, email: null, name: m?.name ?? null };
  },
  async signInWithKakao() {},
  async signOut() {},
  onAuthChange() {
    return () => {};
  },

  async listMembers() {
    return load().members.map((m) => ({ ...m, prefs: { ...m.prefs } }));
  },
  // 미리보기에는 커플 만들기·초대가 없다(예시 두 사람이 이미 들어와 있다)
  coupleInfo() {
    return { inviteCode: null, inviteExpiresAt: null, ended: null, full: null, multi: false, closed: false };
  },
  async createCouple() {},
  async joinCouple() {},
  async newInviteCode() {
    return { inviteCode: 'K7P2QX', inviteExpiresAt: null, ended: null, full: null, multi: false, closed: false };
  },
  async leaveCouple() {
    resetDemo();
  },
  async restoreCouple() {
    return true;
  },
  async exportData() {
    return load();
  },
  async deleteAccount() {
    resetDemo();
  },
  async saveName(name) {
    const data = load();
    const m = data.members.find((x) => x.userId === data.me);
    if (!m) return;
    const old = m.name.trim();
    m.name = name;
    for (const c of data.categories) if (c.owner === m.role && c.name.trim() === old) c.name = name;
    changed('members');
    changed('categories');
  },
  async savePrefs(prefs) {
    const data = load();
    const m = data.members.find((x) => x.userId === data.me);
    if (m) m.prefs = { ...prefs };
    changed('members');
  },

  async editMembers(_fn, _p, changedMembers) {
    const data = load();
    data.members = data.members.map((m) => changedMembers.find((c) => c.userId === m.userId) ?? m);
    changed('members');
  },

  async listCategories() {
    return [...load().categories].sort((a, b) => a.sort - b.sort);
  },
  async saveCategory(c) {
    const data = load();
    const i = data.categories.findIndex((x) => x.id === c.id);
    if (i >= 0) data.categories[i] = c;
    else data.categories.push(c);
    changed('categories');
    return c;
  },
  async deleteCategory(id, moveTo) {
    const data = load();
    data.events = data.events.map((e) => (e.categoryId === id ? { ...e, categoryId: moveTo } : e));
    data.categories = data.categories.filter((c) => c.id !== id);
    changed('categories');
    changed('events');
  },

  async listEvents() {
    return [...load().events];
  },
  async saveEvent(e) {
    const data = load();
    const i = data.events.findIndex((x) => x.id === e.id);
    const prev = i >= 0 ? data.events[i] : null;
    // 서버처럼 처음 만든 사람은 바뀌지 않는다
    const saved = { ...e, createdBy: prev ? prev.createdBy : data.me, createdAt: prev ? prev.createdAt : stamp(), updatedAt: stamp(), updatedBy: data.me };
    if (prev) data.events[i] = saved;
    else data.events.push(saved);
    if (notifies(data, saved)) {
      if (!prev) log(data, eventLog(saved, 'event_created'));
      else if (!sameExceptChecklist(prev, saved)) log(data, eventLog(saved, 'event_updated'));
      else if (JSON.stringify(prev.checklist) !== JSON.stringify(saved.checklist)) log(data, eventLog(saved, 'checklist', checkSummary(saved)));
    }
    changed('events');
    changed('activity');
    return saved;
  },
  async deleteEvent(id) {
    const data = load();
    const gone = data.events.find((x) => x.id === id);
    const talk = data.comments.filter((x) => x.eventId === id);
    data.events = data.events.filter((x) => x.id !== id);
    data.comments = data.comments.filter((x) => x.eventId !== id);
    // 할 일 목록은 휴지통에 넣지 않는다
    if (gone && data.categories.find((c) => c.id === gone.categoryId)?.kind !== 'todo') toTrash(data, { kind: 'event', events: [gone], comments: talk });
    if (gone && notifies(data, gone)) log(data, eventLog(gone, 'event_deleted'));
    changed('events');
    changed('activity');
  },
  async listComments(eventId) {
    return load()
      .comments.filter((c) => c.eventId === eventId)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  },
  async addComment(eventId, said, photos = [], file, video) {
    const body = file ? pdfBody(file) : said;
    const data = load();
    const c: Comment = { id: newId(), eventId, authorId: data.me, authorName: null, body, createdAt: stamp(), reactions: [], ...(photos.length ? { photos } : {}), ...(file ? { file } : {}), ...(video ? { video } : {}) };
    data.comments.push(c);
    const e = data.events.find((x) => x.id === eventId);
    if (e) log(data, eventLog(e, 'comment', (body || (video ? videoText(video) : `사진 ${photos.length}장`)).slice(0, 120)));
    changed('comments');
    changed('activity');
    // 미리보기: 물음이면 AI 참여자가 '•••' 뒤에 답하는 모습을 흉내 낸다(실제 서버는 도울 수 있는 물음인지 판단하고 웹에서 찾아본다)
    if (!file && worthReading(body) && /[?？]|려나|할까|을까|ㄹ까/.test(body)) {
      const bid = `bot-${c.id}`;
      const put = (fields: Partial<Comment>) => {
        const d = load();
        d.comments = d.comments.filter((x) => x.id !== bid);
        d.comments.push({ id: bid, eventId, authorId: null, authorName: BOT_NAME, bot: true, body: '', createdAt: stamp(), reactions: [], replyTo: c.id, ...fields });
        changed('comments');
      };
      setTimeout(() => put({ pending: true }), 700);
      setTimeout(() => put({ body: '미리보기라 실제로 찾아보지는 않았어요. 앱에서는 날씨·길처럼 찾아볼 수 있는 물음에 이렇게 답하고 두 분께 알려 드려요.' }), 2200);
    }
    return c;
  },
  async deleteComment(id) {
    const data = load();
    data.comments = data.comments.filter((c) => c.id !== id);
    changed('comments');
  },
  async toggleReaction(commentId, emoji) {
    const data = load();
    const c = data.comments.find((x) => x.id === commentId);
    if (!c) return;
    const has = c.reactions.some((r) => r.userId === data.me && r.emoji === emoji);
    c.reactions = has
      ? c.reactions.filter((r) => !(r.userId === data.me && r.emoji === emoji))
      : [...c.reactions, { userId: data.me, emoji }];
    const e = data.events.find((x) => x.id === c.eventId);
    if (!has && e) log(data, eventLog(e, 'reaction', `${emoji} ${c.body.slice(0, 60)}`));
    changed('reactions');
    changed('activity');
  },
  async searchComments(q) {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return load().comments.filter((c) => c.body.toLowerCase().includes(s));
  },

  async listMemos() {
    return [...load().memos].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  },
  async saveMemo(m) {
    const data = load();
    const saved = { ...m, updatedAt: stamp() };
    const i = data.memos.findIndex((x) => x.id === m.id);
    if (i >= 0) data.memos[i] = saved;
    else data.memos.push({ ...saved, createdBy: data.me, createdAt: stamp() });
    log(data, { kind: i >= 0 ? 'memo_updated' : 'memo_created', eventId: null, memoId: m.id, title: saved.title, detail: '', eventDate: null });
    changed('memos');
    changed('activity');
    return saved;
  },
  async deleteMemo(id) {
    const data = load();
    const gone = data.memos.find((x) => x.id === id);
    data.memos = data.memos.filter((x) => x.id !== id);
    if (gone) toTrash(data, { kind: 'memo', memos: [gone] });
    if (gone) log(data, { kind: 'memo_deleted', eventId: null, memoId: id, title: gone.title, detail: '', eventDate: null });
    changed('memos');
    changed('activity');
  },

  async listTrash() {
    const data = load();
    const now = Date.now();
    data.trash = (data.trash ?? []).filter((t) => Date.parse(t.deletedAt) + TRASH_DAYS * 86400000 > now);
    return data.trash.map((t) => trashView(t, data.me));
  },
  async restoreTrash(id) {
    const data = load();
    const t = (data.trash ?? []).find((x) => x.id === id);
    if (!t) return;
    const cat = (cid: string | null | undefined) => (cid && data.categories.some((c) => c.id === cid) ? cid : null);
    for (const e of t.events ?? []) if (!data.events.some((x) => x.id === e.id)) data.events.push({ ...e, categoryId: cat(e.categoryId) });
    for (const c of t.comments ?? []) if (!data.comments.some((x) => x.id === c.id)) data.comments.push(c);
    for (const m of t.memos ?? []) if (!data.memos.some((x) => x.id === m.id)) data.memos.push({ ...m, categoryId: cat(m.categoryId) });
    for (const d of t.diary ?? []) if (!(data.diary ?? []).some((x) => x.id === d.id)) data.diary = [...(data.diary ?? []), d];
    data.trash = (data.trash ?? []).filter((x) => x.id !== id);
    changed('events');
    changed('comments');
    changed('memos');
    changed('diary');
  },
  async purgeTrash(id) {
    const data = load();
    data.trash = (data.trash ?? []).filter((x) => x.id !== id);
    persist();
  },

  async listDiary() {
    return [...(load().diary ?? [])].sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1));
  },
  /** 미리보기: AI 대신 그럴듯한 초안을 만든다 */
  async ai<T>(fn: string, p: Record<string, unknown> = {}): Promise<T> {
    await new Promise((r) => setTimeout(r, 400));
    if (fn === 'saveAvatar') {
      const data = load();
      const m = data.members.find((x) => x.userId === data.me);
      if (m) m.avatar = (p.avatar as { f: string; t: string } | null) ?? null;
      changed('members');
      return {} as T;
    }
    if (fn === 'setAiConsent') {
      const data = load();
      const m = data.members.find((x) => x.userId === data.me);
      if (m) {
        const { aiConsent: _old, ...rest } = m.prefs ?? {};
        m.prefs = p.on === true ? { ...rest, aiConsent: stamp() } : rest;
        changed('members');
      }
      return { ready: true, consent: p.on === true } as T;
    }
    if (fn === 'setBotProfile') {
      const data = load();
      const cur = botProfile(data.members);
      const bot = {
        name: typeof p.name === 'string' ? p.name.trim().slice(0, BOT_NAME_MAX) : cur.name,
        avatar: 'avatar' in p ? ((p.avatar as { f: string; t: string } | null) ?? null) : cur.avatar,
        at: stamp(),
      };
      for (const m of data.members) {
        const { bot: _old, ...rest } = m.prefs ?? {};
        m.prefs = m.userId === data.me ? { ...rest, bot } : rest;
      }
      changed('members');
      return { name: bot.name, avatar: bot.avatar } as T;
    }
    if (fn === 'aiStatus' || fn === 'setAiKey' || fn === 'setAiGuide') {
      // 미리보기: 키는 이 기기에만 끝 네 글자 흉내로 둔다(서버로 보내지 않는다). 지침도 이 기기에만
      const k = 'couple-calendar-demo-aikey';
      const cur = JSON.parse(localStorage.getItem(k) ?? '{}') as { provider?: string; hint?: string; guide?: string };
      if (fn === 'setAiGuide') cur.guide = String(p.guide ?? '').trim().slice(0, 1000);
      if (fn === 'setAiKey') {
        const key = String(p.key ?? '').trim();
        if (key && !/^sk-[A-Za-z0-9_-]{20,}$/.test(key)) throw new Error('Claude 키(sk-ant-…)나 ChatGPT 키(sk-…)를 그대로 붙여 넣어 주세요.');
        if (key) Object.assign(cur, { provider: key.startsWith('sk-ant-') ? 'anthropic' : 'openai', hint: `…${key.slice(-4)}` });
        else (delete cur.provider, delete cur.hint);
      }
      localStorage.setItem(k, JSON.stringify(cur));
      return { ready: true, consent: true, key: cur.provider ? { provider: cur.provider, hint: cur.hint } : null, shared: true, guide: cur.guide ?? '' } as T;
    }
    if (fn === 'aiNews') {
      // 미리보기: 하늘이 한 일을 AI 가 정리한 것처럼 흉내 낸다(실제 서버는 AI 가 읽고 두세 문장으로 정리한다)
      const data = load();
      const since = typeof p.since === 'string' ? p.since : '';
      const list = data.activity.filter((a) => a.actorId === PERSON_B && a.createdAt > since && !a.kind.startsWith('ai_')).sort((x, y) => (x.createdAt < y.createdAt ? -1 : 1));
      if (list.length < 2) return { list: demoNews } as T;
      const say: Partial<Record<string, (a: Activity) => string>> = {
        event_created: (a) => `'${a.title}' 일정을 넣었어요`,
        event_updated: (a) => `'${a.title}' 일정을 바꿨어요`,
        comment: (a) => `'${a.title}' 대화방에 “${a.detail}”라고 남겼어요`,
        memo_updated: (a) => `메모 '${a.title}'를 고쳤어요`,
        memo_created: (a) => `메모 '${a.title}'를 남겼어요`,
      };
      const lines = [...new Set(list.map((a) => say[a.kind]?.(a)).filter(Boolean))];
      const body = `${lines.join('. ')}.${list.some((a) => a.kind === 'reaction') ? ' 대화에 반응도 남겼어요.' : ''}`;
      const targets = list.filter((a) => a.eventId).slice(-2).map((a) => a.id);
      await new Promise((ok) => setTimeout(ok, 900)); // 실제처럼 정리하는 데 잠깐 걸린다
      demoNews = [{ id: 'demo-news', role: 'news', body, ids: list.map((a) => a.id), targets, createdAt: list[list.length - 1].createdAt }];
      return { list: demoNews } as T;
    }
    if (fn === 'aiChat' || fn === 'askAi' || fn === 'undoAiGuide' || fn === 'undoAiAdd') {
      // 미리보기: 알림 탭 AI 대화를 이 기기에만 흉내 낸다(실제 서버는 AI 가 읽고 답하며 지침에 담는다). 둘이 같이 보는 대화라 하늘이 물은 말도 하나 둔다
      const k = 'couple-calendar-demo-aichat-v2';
      const at = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
      const list = JSON.parse(
        localStorage.getItem(k) ??
          JSON.stringify([
            { id: 'demo-chat-b1', role: 'me', userId: PERSON_B, shared: true, body: '중미산 정상 많이 추울까?', createdAt: at(50) },
            { id: 'demo-chat-b1-r', role: 'ai', userId: PERSON_B, shared: true, body: '아침 정상은 영하 6도 안팎이고 바람이 세요. 아이젠은 꼭 챙기세요.', createdAt: at(49) },
          ]),
      ) as Array<{ id: string; role: 'me' | 'ai'; userId?: string; shared?: boolean; body: string; createdAt: string; guide?: { note: string; undone: boolean } }>;
      const save = () => localStorage.setItem(k, JSON.stringify(list.slice(-100)));
      if (fn === 'aiChat') return { list } as T;
      if (fn === 'undoAiAdd') throw new Error('not_found');
      if (fn === 'undoAiGuide') {
        const r = list.find((x) => x.id === p.id);
        if (!r?.guide) throw new Error('not_found');
        r.guide.undone = true;
        save();
        return { reply: r } as T;
      }
      const body = String(p.text ?? '').trim().slice(0, 500);
      await new Promise((ok) => setTimeout(ok, 900));
      const lasting = /앞으로|다음부터|항상|늘|짧게|빼|말고/.test(body);
      const me = load().me;
      const got = p as unknown as AiAttached;
      const what = attachText(got);
      const mine = { id: String(p.id), role: 'me' as const, userId: me, shared: true, body: body || what, ...(body ? {} : { bare: true }), ...(got.photos ? { photos: got.photos } : {}), ...(got.clip ? { clip: got.clip } : {}), ...(got.files ? { files: got.files } : {}), createdAt: stamp() };
      const reply = {
        id: `${String(p.id)}-r`,
        role: 'ai' as const,
        userId: me,
        shared: true,
        body: what ? `미리보기라 흉내만 내요. 실제로는 붙인 것(${what})을 읽고 부탁한 대로 일정에 넣어요.` : lasting ? '알겠어요. 다음 브리핑부터 그렇게 할게요.' : '미리보기라 흉내만 내요. 실제로는 일정과 브리핑을 읽고 답해요.',
        createdAt: stamp(),
        ...(lasting ? { guide: { note: body.slice(0, 20), undone: false } } : {}),
      };
      list.push(mine, reply);
      save();
      return { mine, reply } as T;
    }
    if (fn === 'addPrepItems') {
      const data = load();
      const c = data.comments.find((x) => x.id === p.commentId);
      const e = c && data.events.find((x) => x.id === c.eventId);
      if (!c || !e || !c.items?.length) throw new Error('bad_input:items');
      const have = new Set(e.checklist.map((x) => x.text.trim().toLowerCase()));
      for (const t of c.items) if (!have.has(t.toLowerCase())) e.checklist.push({ id: newId(), text: t, done: false, doneBy: null });
      c.itemsAdded = true;
      changed('events');
      changed('comments');
      return { event: e, comment: c } as T;
    }
    if (fn === 'parseEventDraft') {
      // 미리보기: 간단한 규칙으로 흉내만 낸다(실제 서버는 Claude 가 읽는다)
      const text = String(p.text ?? '').trim();
      const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
      const brand = /\[([^\]]+)\]/.exec(text)?.[1];
      const title = brand ? `${brand} ${/예약/.test(text) ? '예약' : ''}`.trim() : lines[0]?.slice(0, 20) || '캡처에서 찾은 일정';
      const md = /(\d{1,2})월\s*(\d{1,2})일/.exec(text);
      const today = todayLocal();
      let date = addDays(today, 7);
      if (md) {
        const y = Number(today.slice(0, 4));
        const d = `${y}-${md[1].padStart(2, '0')}-${md[2].padStart(2, '0')}`;
        date = d >= today ? d : `${y + 1}${d.slice(4)}`;
      }
      const tm = /(오전|오후)?\s*(\d{1,2})(?::(\d{2})|시)/.exec(text.replace(/\d{1,2}월\s*\d{1,2}일/g, ''));
      let start: string | null = null;
      if (tm) {
        let h = Number(tm[2]);
        if (tm[1] === '오후' && h < 12) h += 12;
        start = `${String(h).padStart(2, '0')}:${tm[3] ?? '00'}`;
      }
      const end = start ? `${String(Math.min(23, Number(start.slice(0, 2)) + 2)).padStart(2, '0')}:${start.slice(3)}` : null;
      const place = lines.find((l) => /(구|로|길|역)\s*\d*/.test(l) && !/월\s*\d/.test(l)) ?? '';
      const people = /(\d+)\s*명/.exec(text)?.[0];
      const memo = [place && `장소: ${place}`, people && `인원: ${people}`].filter(Boolean).join('\n');
      return {
        note: '미리보기라 간단히 흉내만 냈어요.',
        events: [{ title, startDate: date, endDate: date, startTime: start, endTime: end, location: place, categoryId: null, memo, checklist: [] }],
      } as T;
    }
    throw new Error('미리보기에서는 볼 수 없어요. 로그인하면 쓸 수 있어요.');
  },
  async uploadPhoto(full, thumb) {
    const n = newId();
    demoPhotos.set(`up-f${n}`, URL.createObjectURL(full));
    demoPhotos.set(`up-t${n}`, URL.createObjectURL(thumb));
    return { f: `up-f${n}`, t: `up-t${n}` };
  },
  async uploadPdf(file) {
    const id = `pdf-${newId()}`;
    demoPdfs.set(id, file);
    return { id, name: pdfName(file.name), size: file.size };
  },
  async pdfBlob(id) {
    const b = demoPdfs.get(id);
    if (!b) throw new Error('미리보기에서는 올린 PDF 를 새로 고침 전까지만 열 수 있어요.');
    return b;
  },
  async uploadVideo(file, onProgress) {
    const type = videoType(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
    if (!type) throw new Error('동영상 파일만 올릴 수 있어요.');
    const id = `video-${newId()}`;
    demoVideos.set(id, URL.createObjectURL(file));
    onProgress(1);
    return { id, type, size: file.size };
  },
  async videoUrl(id) {
    const u = demoVideos.get(id);
    if (!u) throw new Error('미리보기에서는 올린 동영상을 새로 고침 전까지만 볼 수 있어요.');
    return u;
  },
  warmUploads() {},
  async dropPhotos(ids) {
    ids.forEach((id) => demoPhotos.delete(id));
  },
  async photoUrl(id) {
    return demoPhotos.get(id) ?? drawScene(id);
  },
  async saveDiary(p) {
    const data = load();
    data.diary = data.diary ?? [];
    const i = data.diary.findIndex((x) => x.id === p.id);
    const prev = i >= 0 ? data.diary[i] : null;
    const saved: DiaryPost = { ...p, likes: prev?.likes ?? [], comments: prev?.comments ?? [], createdBy: prev?.createdBy ?? data.me, createdAt: prev?.createdAt ?? stamp(), updatedAt: stamp() };
    if (prev) data.diary[i] = saved;
    else {
      data.diary.push(saved);
      log(data, { kind: 'diary_created', eventId: null, memoId: null, diaryId: p.id, title: p.body.split('\n')[0].slice(0, 60) || `사진 ${p.photos.length}장`, detail: '', eventDate: p.date });
    }
    changed('diary');
    changed('activity');
    return saved;
  },
  async deleteDiary(id) {
    const data = load();
    const gone = data.diary?.find((x) => x.id === id);
    data.diary = (data.diary ?? []).filter((x) => x.id !== id);
    if (gone) toTrash(data, { kind: 'diary', diary: [gone] });
    changed('diary');
  },
  async likeDiary(id) {
    const data = load();
    const d = data.diary?.find((x) => x.id === id);
    if (!d) return;
    d.likes = d.likes.includes(data.me) ? d.likes.filter((x) => x !== data.me) : [...d.likes, data.me];
    changed('diary');
  },
  async commentDiary(id, body) {
    const data = load();
    const d = data.diary?.find((x) => x.id === id);
    if (!d) return;
    d.comments.push({ id: newId(), authorId: data.me, body, createdAt: stamp() });
    log(data, { kind: 'diary_comment', eventId: null, memoId: null, diaryId: id, title: d.body.split('\n')[0].slice(0, 60) || `사진 ${d.photos.length}장`, detail: body.slice(0, 120), eventDate: d.date });
    changed('diary');
    changed('activity');
  },
  async deleteDiaryComment(id, commentId) {
    const data = load();
    const d = data.diary?.find((x) => x.id === id);
    if (!d) return;
    d.comments = d.comments.filter((c) => c.id !== commentId);
    changed('diary');
  },

  async listActivity() {
    return [...load().activity].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  },

  async savePushSubscription() {},

  subscribe(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
};
