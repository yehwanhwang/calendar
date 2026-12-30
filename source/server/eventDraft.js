// 캡처·문자로 일정 넣기: 붙여 넣은 문자나 캡처 사진(예약 문자, 청첩장, 항공권 등)에서 일정 초안을 뽑는다.
// 저장하지 않는다. 화면이 초안을 일정 편집 화면에 채우고 사람이 고친 뒤 saveEvent 로 저장한다.
import { aiJson, imageBlocks, requireAiConsent } from './ai.js';
import { AI_LABELS, hideNames, showNamesIn } from './aiNames.js';
import { fail } from './errors.js';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const MAX_TEXT = 8000;
const MAX_EVENTS = 6;

const SYSTEM = `너는 혼자 쓰거나 두 사람(연인·부부·친구·가족 등)이 같이 쓰는 한국 캘린더 앱의 일정 입력 도우미야.
사용자가 붙여 넣은 문자(예약 확인 문자, 카카오톡 대화, 이메일)나 캡처 사진(청첩장, 항공권·기차표, 공연 티켓, 병원·식당 예약 화면)을 읽고 캘린더에 넣을 일정 초안을 만들어.

규칙:
- 날짜는 YYYY-MM-DD, 시간은 24시간 HH:MM. 모두 한국 시간 기준. 해외 출발·도착 시간은 표에 적힌 현지 시각을 그대로 쓰고 memo 에 현지 시각이라고 적어.
- 연도가 없으면 오늘 이후로 가장 가까운 날짜. "다음 주 금요일", "모레" 같은 말은 오늘 날짜로 계산해.
- 시간이 없으면 startTime·endTime 을 빈 문자열("")로(하루 종일). 끝나는 시간을 모르면 endTime 은 "".
- 여러 날이면 endDate 를 마지막 날로. 하루면 startDate 와 같게.
- title 은 짧게(20자 안쪽) 무엇인지 바로 알게: 예 "민지 결혼식", "제주 가는 비행기 KE1234", "치과 예약".
- location 은 장소 이름과 주소를 짧게. 없으면 "".
- memo 에는 일정에 필요한 정보만 줄바꿈으로: 예약 번호, 좌석, 탑승구, 준비물, 연락처, 계좌(축의금) 등. 광고 문구는 빼.
- checklist 는 챙길 것이 분명할 때만(예: 신분증, 축의금). 없으면 [].
- 왕복 항공권처럼 따로 가야 하는 일정은 events 를 여러 개로. 같은 일정의 안내가 여러 번 나오면 하나로.
- categoryId 는 주어진 카테고리 목록에서 가장 맞는 것의 id. 둘이 함께 가는 일(결혼식, 여행, 약속)은 owner 가 both 인 것, 한 사람 일은 그 사람 것. 모르겠으면 "".
- 사람은 [A]·[B] 로 적혀 있다. 답에서 그 사람을 부를 때도 그 표시 그대로 쓴다.
- 일정이 될 만한 내용이 전혀 없으면 events 를 [] 로 하고 note 에 이유를 한 문장으로.
- note 에는 확인이 필요한 점을 한 문장으로(예: "연도가 없어 2027년으로 넣었어요."). 없으면 "". 해요체로.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['events', 'note'],
  properties: {
    note: { type: 'string' },
    events: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'startDate', 'endDate', 'startTime', 'endTime', 'location', 'categoryId', 'memo', 'checklist'],
        properties: {
          title: { type: 'string' },
          startDate: { type: 'string' },
          endDate: { type: 'string' },
          startTime: { type: 'string' },
          endTime: { type: 'string' },
          location: { type: 'string' },
          categoryId: { type: 'string' },
          memo: { type: 'string' },
          checklist: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const validDate = (s) => DATE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
const clip = (s, n) => String(s ?? '').trim().slice(0, n);

/** 모델 답을 저장 규칙(cleanEvent)에 맞는 초안으로 다듬는다. 이상한 값은 버리거나 비운다 */
export function cleanDrafts(raw, categories, place = false) {
  const catIds = new Set(categories.map((c) => c.id));
  const out = [];
  for (const e of Array.isArray(raw?.events) ? raw.events : []) {
    const title = clip(e?.title, 200);
    if (!title || !validDate(e.startDate)) continue;
    const endDate = validDate(e.endDate) && e.endDate >= e.startDate ? e.endDate : e.startDate;
    let startTime = TIME.test(e.startTime) ? e.startTime : null;
    let endTime = startTime && TIME.test(e.endTime) ? e.endTime : null;
    if (startTime && endTime && endDate === e.startDate && endTime < startTime) endTime = null;
    const location = clip(e.location, 200);
    const memo = [location && !place ? `장소: ${location}` : '', clip(e.memo, 4000)].filter(Boolean).join('\n');
    out.push({
      title,
      startDate: e.startDate,
      endDate,
      startTime,
      endTime,
      location,
      categoryId: catIds.has(e.categoryId) ? e.categoryId : null,
      memo: memo.slice(0, 5000),
      checklist: (Array.isArray(e.checklist) ? e.checklist : [])
        .map((t) => clip(t, 200))
        .filter(Boolean)
        .slice(0, 20),
    });
    if (out.length >= MAX_EVENTS) break;
  }
  return { events: out, note: clip(raw?.note, 300) };
}

/**
 * parseEventDraft({text?, images?: [{mediaType, data}]}) → { events: [초안], note }
 * @param aiEnv     ai.js 의 aiEnv
 * @param ctx       { member: {userId, role, name, prefs}, members: [{role, name}], categories: [{id,name,owner,kind}], now: ms }
 * @param p         화면에서 온 값
 */
export async function parseEventDraft(aiEnv, ctx, p) {
  requireAiConsent(ctx.member);
  const text = typeof p?.text === 'string' ? p.text.trim() : '';
  if (text.length > MAX_TEXT) fail('bad_input:text');
  const images = imageBlocks(p?.images, 4);
  if (!text && !images.length) fail('bad_input:empty');

  const now = ctx.now ?? Date.now();
  const seoul = new Date(now + 9 * 3600000);
  const today = seoul.toISOString().slice(0, 10);
  const cats = (ctx.categories ?? []).filter((c) => c.kind !== 'todo');
  // 사람 이름은 보내지 않는다(server/aiNames.js). 카테고리 이름이 사람 이름이면 그것도 표시로
  const names = Object.fromEntries((ctx.members ?? []).map((m) => [m.role, m.name]));
  const label = (role) => AI_LABELS[role] ?? role;
  const who = (ctx.members ?? []).map((m) => `${m.role}=${label(m.role)}`).join(', ');
  const info = [
    `오늘: ${today} (${WEEK[seoul.getUTCDay()]}요일), 지금 ${seoul.toISOString().slice(11, 16)}`,
    `보내는 사람: ${label(ctx.member?.role ?? '')} (role ${ctx.member?.role ?? ''})`,
    (ctx.members ?? []).length < 2 ? `쓰는 사람: ${who} (혼자 써요)` : `함께 쓰는 두 사람: ${who}`,
    `카테고리 목록(JSON): ${JSON.stringify(cats.map((c) => ({ id: c.id, name: hideNames(c.name, names), owner: c.owner })))}`,
  ].join('\n');

  const content = [{ type: 'text', text: info }, ...images];
  if (text) content.push({ type: 'text', text: `붙여 넣은 문자:\n"""\n${text}\n"""` });
  else content.push({ type: 'text', text: '위 사진에서 일정을 뽑아 줘.' });

  const raw = await aiJson(aiEnv, { kind: 'eventDraft', system: SYSTEM, content, schema: SCHEMA, effort: 'low', maxTokens: 8000 });
  // place: 장소를 따로 두는 화면이면 메모에 또 적지 않는다
  return cleanDrafts(showNamesIn(raw, names), cats, p?.place === true);
}
