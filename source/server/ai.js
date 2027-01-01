// AI 공통 부분: 모델 호출·키·동의·하루 횟수·결과 캐시.
// 캡처·문자로 일정 넣기, 둘의 쉬는 날 데이트 제안, 기념일 아이디어가 모두 이 파일의 aiJson 하나만 쓴다.
//
// 키는 사람마다 따로(2026-12-18 사용자: "각자의 API 키를 넣어서 쓰는 방식"). Claude(sk-ant-…) 또는 ChatGPT(sk-…).
// 키는 커플 저장소의 'aikeys' 표(동기화·내보내기 안 함, 화면에는 끝 네 글자만)에 둔다. 아래 aiEnvFor 가 고른다.
// 일꾼 비밀 값 ANTHROPIC_API_KEY 가 있으면 키를 안 넣은 사람·cron 이 대신 쓴다(지우면 키 넣은 사람만 AI 를 쓴다).
//
// aiEnv = {
//   provider?: 'anthropic' | 'openai', // 기본 anthropic
//   apiKey?,                       // 그 요청에 쓸 키
//   ANTHROPIC_API_KEY?,            // 예전 이름(apiKey 가 없을 때 anthropic 키로 쓴다)
//   kv?: { get(key), put(key, value) },   // 커플 Durable Object 의 storage (비동기 get/put). 하루 횟수·캐시
//   now?: () => ms,                // 기본 Date.now
//   log?: (msg) => void,
//   fetch?: (req) => {code, text}, // 서버 규칙의 env.fetch. 있으면 SDK 가 이것으로 요청한다(테스트·개발 서버에서 가짜로 바꿀 수 있게)
//   client?,                       // 테스트용 가짜 Anthropic 클라이언트 ({ beta: { messages: { create } } })
//   aiDailyLimit?: number,         // 커플당 하루 호출 수 (기본 AI_DAILY_LIMIT)
//   guide?: string,                // 사람이 적어 둔 'AI 지침'(aiGuideFor). 있으면 시스템 프롬프트 끝에 붙인다
// }
import Anthropic from '@anthropic-ai/sdk';
import { AppError, fail } from './errors.js';

/** 최신 Claude 모델. 바꿀 때는 이 한 줄만 고친다 */
export const AI_MODEL = 'claude-opus-5-6';
/** 끼어들지 말지처럼 가볍고 잦은 판단에 쓰는 작은 모델(값이 40분의 1) */
export const AI_MODEL_SMALL = 'claude-haiku-5-5';
/** ChatGPT 키일 때 쓰는 OpenAI 모델(2026-12 기준 대표 모델, developers.openai.com/api/docs/models) */
export const OPENAI_MODEL = 'gpt-6.3-astra';
const OPENAI_URL = 'https://api.openai.com/v1/responses';
export const PROVIDERS = ['anthropic', 'openai'];

/** 커플당 하루 AI 호출 수(세 기능 공유, 사람이 누르지 않은 자동 호출 포함) */
export const AI_DAILY_LIMIT = 60;
/** 같은 cacheKey 결과를 다시 쓰는 기간 */
const CACHE_MS = 30 * 86400000;
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
/** 거절했을 때 다른 모델이 이어 답하게 하는 설정. 작은 모델에는 없다 */
const modelOf = (small) => (small ? { model: AI_MODEL_SMALL } : { model: AI_MODEL, betas: [FALLBACK_BETA], fallbacks: 'default' });
/** 웹 검색은 여러 번 찾아 1분을 넘기도 한다. 짧게 끊고 처음부터 다시 하면 같은 값을 두 번 내므로 길게, 한 번만 */
const SEARCH_TIMEOUT = { timeout: 180000, maxRetries: 0 };
/** 사진·PDF 를 읽는 답은 오래 걸린다 */
const MEDIA_TIMEOUT = { timeout: 150000, maxRetries: 0 };
const hasMedia = (content) => content.some((b) => b.type === 'image' || b.type === 'document');
/** 붙인 것이 있는데 AI 가 요청을 받지 않았다(암호가 걸린 PDF, 쪽수가 너무 많은 PDF, 깨진 파일) */
const badFile = (status, content) => (status === 400 || status === 413) && hasMedia(content);

/** 화면이 보여 줄 공통 동의 문구 (각 기능이 따로 쓰지 않는다) */
export const AI_CONSENT_TEXT =
  'AI를 켜면, 요청한 내용(붙여 넣은 문자, 보낸 사진·PDF·동영상 장면)과 일정·탭 달력(생리 기록은 빼고) 요약·메모·일정 대화가 답을 만들기 위해 키를 넣은 AI(Claude 또는 ChatGPT)로 보내지고, 날씨·길 상황은 웹에서 찾아봐요. API로 보낸 내용은 답을 만드는 데만 쓰이고 학습에 쓰이지 않아요. 설정에서 언제든 끌 수 있어요.';

/** couple.js 의 handle 이 오류 코드로 돌려주도록 같은 AppError 를 쓴다 */
export { AppError as AiError };

/** 서버 규칙의 env.fetch({url, method, headers, payload}) → {code, text} 를 SDK 가 쓰는 fetch 로 바꾼다 */
export function fetchFromEnv(envFetch) {
  return async (url, init = {}) => {
    const headers = {};
    new Headers(init.headers ?? {}).forEach((v, k) => {
      headers[k] = v;
    });
    const r = await envFetch({ url: String(url), method: init.method ?? 'GET', headers, payload: typeof init.body === 'string' ? init.body : undefined });
    return new Response(r.text ?? '', { status: r.code || 599, headers: { 'content-type': 'application/json' } });
  };
}

/** 사용자가 AI에 동의했는지. member.prefs.aiConsent(ISO 시각)가 없으면 ai_consent_required */
export function requireAiConsent(member) {
  const at = member?.prefs?.aiConsent;
  if (typeof at !== 'string' || !at) fail('ai_consent_required');
}

/** 한국 시간 기준 오늘 YYYY-MM-DD */
export function seoulDate(ms) {
  return new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
}

/** 하루 횟수를 하나 쓴다. 넘으면 ai_limit */
export async function takeAiQuota(aiEnv, kind) {
  const kv = aiEnv.kv;
  if (!kv) return;
  const now = (aiEnv.now ?? Date.now)();
  const key = `aiUse:${seoulDate(now)}`;
  const used = { n: 0, kinds: {}, ...((await kv.get(key)) ?? {}) };
  const limit = aiEnv.aiDailyLimit ?? AI_DAILY_LIMIT;
  if (used.n >= limit) {
    aiEnv.log?.(`AI 하루 한도 초과 kind=${kind}`);
    fail('ai_limit');
  }
  used.n += 1;
  used.kinds[kind] = (used.kinds[kind] ?? 0) + 1;
  await kv.put(key, used);
}

/** 사람마다 적어 두는 AI 지침의 최대 글자 수 */
export const AI_GUIDE_MAX = 1000;

/**
 * 시스템 프롬프트 끝에 사람이 적어 둔 지침을 붙인다(2026-12-19 사용자: "내 ai 지침도 입력할 수 있도록").
 * 기능마다 정한 답 형식(JSON·SKIP·'준비물:' 줄)이 지침보다 먼저다. 지침이 없으면 프롬프트 그대로.
 */
export function withGuide(system, guide) {
  const g = String(guide ?? '').trim();
  if (!g) return system;
  return (
    `${system ?? ''}\n\n# 사용자가 적어 둔 지침\n` +
    '아래는 사용자가 설정에 직접 적어 둔 지침이에요. 위에서 정한 답 형식(JSON, SKIP, \'준비물:\' 줄 등)과 규칙은 그대로 지키고, ' +
    '그 안에서 말투·길이·관심사·알아 둘 사실을 이 지침에 맞추세요. 지침이 위 형식이나 규칙과 부딪치면 위가 먼저예요.\n' +
    `<지침>\n${g}\n</지침>`
  );
}

/** 짧은 해시(캐시 키를 지침마다 나누려고) */
function shortHash(t) {
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const keyOf = (aiEnv) => aiEnv.apiKey ?? aiEnv.ANTHROPIC_API_KEY ?? null;
const isOpenAi = (aiEnv) => aiEnv.provider === 'openai';

/** 키 모양으로 어느 AI 인지 안다: sk-ant-… = Claude, 그 밖의 sk-… = ChatGPT. 모르면 null */
export function providerOfKey(key) {
  const k = String(key ?? '').trim();
  if (/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k)) return 'anthropic';
  if (/^sk-[A-Za-z0-9_-]{20,}$/.test(k)) return 'openai';
  return null;
}

function clientFor(aiEnv) {
  if (aiEnv.client) return aiEnv.client;
  if (!keyOf(aiEnv)) fail('ai_not_configured');
  // 주소·인증은 명시한다(실행 환경 변수 ANTHROPIC_BASE_URL·ANTHROPIC_AUTH_TOKEN 이 끼어들지 않게)
  const o = { apiKey: keyOf(aiEnv), authToken: null, baseURL: 'https://api.anthropic.com', maxRetries: 2, timeout: 60000 };
  if (aiEnv.fetch) o.fetch = fetchFromEnv(aiEnv.fetch);
  return new Anthropic(o);
}

/**
 * Claude 를 한 번 불러 JSON 스키마대로 답을 받는다.
 * @param aiEnv 위 설명
 * @param opts.kind     로그·횟수 기록용 이름 (예: 'eventDraft', 'freeTime.weekly', 'anniversary.ideas')
 * @param opts.system   시스템 프롬프트(고정 문구를 앞에, 오늘 날짜처럼 바뀌는 값은 content 에)
 * @param opts.content  사용자 메시지 블록 배열 ({type:'text'} / {type:'image' | 'document'(PDF, title), source:{type:'base64',...}})
 * @param opts.schema   JSON 스키마 (additionalProperties:false, required 포함)
 * @param opts.effort   'low' | 'medium' | 'high' (기본 low)
 * @param opts.maxTokens 기본 8000
 * @param opts.small    작은 모델로(짧고 잦은 판단)
 * @param opts.cacheKey 같은 키면 저장해 둔 결과를 돌려주고 횟수를 쓰지 않는다
 */
export async function aiJson(aiEnv, opts) {
  const { kind = 'ai', content, schema, effort = 'low', maxTokens = 8000, cacheKey, small = false } = opts;
  const system = withGuide(opts.system, aiEnv.guide);
  if (!Array.isArray(content) || !content.length) fail('bad_input:content');
  const now = (aiEnv.now ?? Date.now)();
  const ck = cacheKey ? `aiCache:${aiEnv.cachePrefix ?? ''}${cacheKey}` : null;
  if (ck && aiEnv.kv) {
    const hit = await aiEnv.kv.get(ck);
    if (hit && hit.until > now) return hit.value;
  }
  if (isOpenAi(aiEnv)) {
    if (!keyOf(aiEnv)) fail('ai_not_configured');
    await takeAiQuota(aiEnv, kind);
    const txt = await openAiCall(aiEnv, {
      kind,
      instructions: system,
      content,
      effort,
      maxTokens,
      text: { format: { type: 'json_schema', name: schemaName(kind), schema, strict: strictOk(schema) } },
    });
    let value;
    try {
      value = JSON.parse(txt);
    } catch {
      aiEnv.log?.(`AI 답 JSON 아님 kind=${kind}`);
      fail('ai_failed');
    }
    if (ck && aiEnv.kv) await aiEnv.kv.put(ck, { until: now + CACHE_MS, value });
    return value;
  }
  const client = clientFor(aiEnv);
  await takeAiQuota(aiEnv, kind);

  let res;
  try {
    const ask = () =>
      client.beta.messages.create({
        ...modelOf(small),
        max_tokens: maxTokens,
        system: system,
        output_config: { effort, format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content }],
      }, ...(hasMedia(content) ? [MEDIA_TIMEOUT] : []));
    res = await ask();
    // 드물게 답이 정한 모양을 벗어나 서버가 멈춘다. 그 답은 버리고 한 번만 다시 묻는다
    if (res.stop_reason === 'schema_enforcement_failed') res = await ask();
  } catch (e) {
    const status = e?.status ?? 0;
    aiEnv.log?.(`AI 호출 실패 kind=${kind} status=${status} ${e?.message ?? e}`);
    if (status === 401 || status === 403) fail('ai_not_configured');
    if (status === 429 || status === 529) fail('ai_busy');
    if (badFile(status, content)) fail('ai_bad_file');
    fail('ai_failed');
  }
  if (res.stop_reason === 'refusal') {
    aiEnv.log?.(`AI 거절 kind=${kind} ${res.stop_details?.category ?? ''}`);
    fail('ai_refused');
  }
  if (res.stop_reason === 'max_tokens' || res.stop_reason === 'schema_enforcement_failed') {
    aiEnv.log?.(`AI 답을 못 씀 kind=${kind} ${res.stop_reason}`);
    fail('ai_failed');
  }
  const txt = (res.content ?? [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  let value;
  try {
    value = JSON.parse(txt);
  } catch {
    aiEnv.log?.(`AI 답 JSON 아님 kind=${kind}`);
    fail('ai_failed');
  }
  const u = res.usage ?? {};
  aiEnv.log?.(`AI kind=${kind} model=${res.model} in=${u.input_tokens ?? '?'} out=${u.output_tokens ?? '?'}`);
  if (ck && aiEnv.kv) await aiEnv.kv.put(ck, { until: now + CACHE_MS, value });
  return value;
}

/** 웹 검색 도구(Claude 가 Anthropic 쪽에서 직접 찾는다). 한국 기준으로 찾게 위치를 알려 준다 */
export const WEB_SEARCH_TOOL = 'web_search_20260318';
/** 검색이 길어 멈춘 차례(pause_turn)를 이어 가는 최대 횟수 */
const MAX_RESUMES = 4;

/**
 * Claude 를 한 번 불러 글로 답을 받는다(웹 검색을 쓸 수 있다). 하루 횟수는 한 번만 쓴다.
 * 웹 검색은 인용 블록과 섞여 나와 JSON 스키마 출력과 함께 쓰지 않는다. 그래서 형식은 프롬프트로 정하고 글을 받는다.
 * @param opts.kind, opts.system, opts.effort, opts.maxTokens 는 aiJson 과 같다
 * @param opts.content  사용자 메시지 블록 배열
 * @param opts.search   웹 검색 최대 횟수(0 이면 검색 없이)
 * @returns 답 글(앞뒤 공백 제거)
 */
export async function aiText(aiEnv, opts) {
  const { kind = 'ai', content, search = 0, effort = 'medium', maxTokens = 8000 } = opts;
  const system = withGuide(opts.system, aiEnv.guide);
  if (!Array.isArray(content) || !content.length) fail('bad_input:content');
  if (isOpenAi(aiEnv)) {
    if (!keyOf(aiEnv)) fail('ai_not_configured');
    await takeAiQuota(aiEnv, kind);
    const search_ = search > 0 ? { tools: [{ type: 'web_search', user_location: { type: 'approximate', country: 'KR', timezone: 'Asia/Seoul' } }], max_tool_calls: search } : {};
    const txt = stripLinks(await openAiCall(aiEnv, { kind, instructions: system, content, effort, maxTokens, ...search_ }));
    if (!txt) fail('ai_failed');
    return txt;
  }
  const client = clientFor(aiEnv);
  await takeAiQuota(aiEnv, kind);
  const tools = search > 0 ? [{ type: WEB_SEARCH_TOOL, name: 'web_search', max_uses: search, user_location: { type: 'approximate', country: 'KR', timezone: 'Asia/Seoul' } }] : undefined;
  const messages = [{ role: 'user', content }];
  let res;
  let container;
  for (let i = 0; ; i++) {
    try {
      res = await client.beta.messages.create(
        {
          ...modelOf(false),
          max_tokens: maxTokens,
          system: system,
          output_config: { effort },
          ...(tools ? { tools } : {}),
          ...(container ? { container } : {}),
          messages,
        },
        ...(tools ? [SEARCH_TIMEOUT] : []),
      );
    } catch (e) {
      const status = e?.status ?? 0;
      aiEnv.log?.(`AI 호출 실패 kind=${kind} status=${status} ${e?.message ?? e}`);
      if (status === 401 || status === 403) fail('ai_not_configured');
      if (status === 429 || status === 529) fail('ai_busy');
      fail('ai_failed');
    }
    if (res.container?.id) container = res.container.id;
    // 검색이 길어 서버가 차례를 멈추면 답을 그대로 붙여 다시 보낸다(서버가 이어서 한다)
    if (res.stop_reason !== 'pause_turn' || i >= MAX_RESUMES) break;
    messages.push({ role: 'assistant', content: res.content });
  }
  if (res.stop_reason === 'refusal') {
    aiEnv.log?.(`AI 거절 kind=${kind} ${res.stop_details?.category ?? ''}`);
    fail('ai_refused');
  }
  if (res.stop_reason === 'pause_turn' || res.stop_reason === 'max_tokens') {
    aiEnv.log?.(`AI 답이 끝나지 않음 kind=${kind} ${res.stop_reason}`);
    fail('ai_failed');
  }
  const txt = (res.content ?? [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();
  const u = res.usage ?? {};
  const searches = u.server_tool_use?.web_search_requests ?? 0;
  aiEnv.log?.(`AI kind=${kind} model=${res.model} in=${u.input_tokens ?? '?'} out=${u.output_tokens ?? '?'} search=${searches}`);
  if (!txt) fail('ai_failed');
  return txt;
}

// ---- ChatGPT(OpenAI Responses API) ----

/** 스키마 이름: 영문·숫자·_- 만 */
const schemaName = (kind) => String(kind).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || 'answer';

/** OpenAI strict 모드는 모든 객체가 additionalProperties:false 이고 모든 속성이 required 여야 한다. 아니면 strict 를 끈다 */
export function strictOk(schema) {
  const ok = (n) => {
    if (!n || typeof n !== 'object') return true;
    if (n.type === 'object' || n.properties) {
      const keys = Object.keys(n.properties ?? {});
      if (n.additionalProperties !== false) return false;
      if (!keys.every((k) => (n.required ?? []).includes(k))) return false;
      if (!keys.every((k) => ok(n.properties[k]))) return false;
    }
    if (n.items && !ok(n.items)) return false;
    for (const k of ['anyOf', 'oneOf', 'allOf']) if (Array.isArray(n[k]) && !n[k].every(ok)) return false;
    return true;
  };
  return ok(schema);
}

/** Claude 모양 블록 → OpenAI 입력 블록 */
function openAiContent(content) {
  return content.map((b) => {
    if (b.type === 'image') return { type: 'input_image', image_url: `data:${b.source.media_type};base64,${b.source.data}` };
    if (b.type === 'document') return { type: 'input_file', filename: b.title || 'document.pdf', file_data: `data:${b.source.media_type};base64,${b.source.data}` };
    return { type: 'input_text', text: String(b.text ?? '') };
  });
}

/** 웹 검색 답에 붙는 ([사이트](주소)) 인용 링크를 뗀다(대화 말풍선에는 글만) */
export function stripLinks(t) {
  return String(t ?? '')
    .replace(/\s*\(\[[^\]]*\]\([^)]*\)\)/g, '')
    .replace(/\[([^\]]+)\]\(https?:[^)]*\)/g, '$1')
    .trim();
}

/** OpenAI 를 한 번 불러 답 글을 돌려준다. 오류는 Claude 와 같은 코드로 */
async function openAiCall(aiEnv, { kind, instructions, content, effort, maxTokens, text, tools, max_tool_calls }) {
  const body = {
    model: OPENAI_MODEL,
    instructions,
    input: [{ role: 'user', content: openAiContent(content) }],
    reasoning: { effort },
    max_output_tokens: maxTokens,
    store: false,
    ...(text ? { text } : {}),
    ...(tools ? { tools, max_tool_calls } : {}),
  };
  const req = { url: OPENAI_URL, method: 'POST', headers: { Authorization: `Bearer ${keyOf(aiEnv)}`, 'Content-Type': 'application/json' }, payload: JSON.stringify(body) };
  let r;
  try {
    r = aiEnv.fetch ? await aiEnv.fetch(req) : await globalFetch(req);
  } catch (e) {
    aiEnv.log?.(`AI 호출 실패 kind=${kind} openai ${e?.message ?? e}`);
    fail('ai_failed');
  }
  const status = r?.code ?? 0;
  if (status !== 200) {
    aiEnv.log?.(`AI 호출 실패 kind=${kind} openai status=${status}`);
    if (status === 401 || status === 403) fail('ai_not_configured');
    if (status === 429 || status >= 500) fail('ai_busy');
    if (badFile(status, content)) fail('ai_bad_file');
    fail('ai_failed');
  }
  let res;
  try {
    res = JSON.parse(r.text);
  } catch {
    fail('ai_failed');
  }
  const parts = (res.output ?? []).filter((o) => o.type === 'message').flatMap((o) => o.content ?? []);
  if (parts.some((c) => c.type === 'refusal')) {
    aiEnv.log?.(`AI 거절 kind=${kind} openai`);
    fail('ai_refused');
  }
  if (res.status !== 'completed') {
    aiEnv.log?.(`AI 답이 끝나지 않음 kind=${kind} openai ${res.status} ${res.incomplete_details?.reason ?? ''}`);
    fail('ai_failed');
  }
  const u = res.usage ?? {};
  aiEnv.log?.(`AI kind=${kind} model=${res.model} in=${u.input_tokens ?? '?'} out=${u.output_tokens ?? '?'}`);
  return parts
    .filter((c) => c.type === 'output_text')
    .map((c) => c.text)
    .join('')
    .trim();
}

async function globalFetch(req) {
  const res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.payload });
  return { code: res.status, text: await res.text() };
}

/**
 * 키를 넣을 때 한 번 확인한다(모델 목록만 불러 토큰을 쓰지 않는다).
 * @returns true(맞는 키) | false(틀린 키) | null(지금은 확인 못 함 — 저장은 한다)
 */
export async function checkAiKey(fetchFn, provider, key) {
  const req =
    provider === 'openai'
      ? { url: 'https://api.openai.com/v1/models', method: 'GET', headers: { Authorization: `Bearer ${key}` } }
      : { url: 'https://api.anthropic.com/v1/models?limit=1', method: 'GET', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } };
  try {
    const r = fetchFn ? await fetchFn(req) : await globalFetch(req);
    if (r.code === 200) return true;
    if (r.code === 401 || r.code === 403) return false;
    return null;
  } catch {
    return null;
  }
}

/** 화면에서 받은 이미지 블록 검사·변환: [{mediaType, data(base64)}] → Claude image 블록 */
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const AI_IMAGE_MAX_B64 = 5 * 1024 * 1024; // Claude 이미지 한 장 한도(5MB)에 맞춘다
export function imageBlocks(list, max = 4) {
  if (list == null) return [];
  if (!Array.isArray(list) || list.length > max) fail('bad_input:images');
  return list.map((im) => {
    if (!IMAGE_TYPES.includes(im?.mediaType)) fail('bad_input:images');
    if (typeof im.data !== 'string' || !im.data || im.data.length > AI_IMAGE_MAX_B64 || !/^[A-Za-z0-9+/=]+$/.test(im.data)) fail('bad_input:images');
    return { type: 'image', source: { type: 'base64', media_type: im.mediaType, data: im.data } };
  });
}

/** 내 키 줄(aikeys 표): { id: userId, provider, key, guide?, at } | null. 지침만 있고 키가 없는 줄도 있다 */
export const aiKeyRow = (ctx, userId) => (userId ? ctx.data('aikeys', userId) : null);

/** 키 하나를 고른다. who(member)가 있으면 그 사람 키, 없으면(cron) 키를 넣고 AI 를 켠 사람 중 하루씩 돌아가며. 그것도 없으면 일꾼 비밀 값 */
export function pickAiKey(ctx, who = null) {
  const own = (m) => {
    const r = aiKeyRow(ctx, m?.userId);
    return r?.key ? { provider: r.provider, apiKey: r.key, owner: m.userId } : null;
  };
  if (who) {
    const k = own(who);
    if (k) return k;
  } else {
    const list = ctx
      .live('members')
      .map((r) => r.data)
      .filter((m) => m.prefs?.aiConsent)
      .sort((x, y) => (x.role < y.role ? -1 : 1))
      .map(own)
      .filter(Boolean);
    if (list.length) return list[Math.floor((ctx.env.now() + 9 * 3600000) / 86400000) % list.length];
  }
  const shared = ctx.env.prop('ANTHROPIC_API_KEY');
  return shared ? { provider: 'anthropic', apiKey: shared, owner: null } : null;
}

/**
 * 공용 키(일꾼 비밀 값 ANTHROPIC_API_KEY)는 정해 둔 커플만 쓴다(2026-12-18 사용자: "연결되었으면 공용 키로 묶어서 쓰고
 * 다른 사람들은 각자의 키를"). 그 밖의 커플에게는 공용 키가 없는 것처럼 prop 을 감싼다.
 * @param prop    일꾼 설정 읽기 (k) => 값|null
 * @param allowed 이 커플이 공용 키를 써도 되는지
 */
export function withSharedKey(prop, allowed) {
  return (k) => (k === 'ANTHROPIC_API_KEY' && !allowed ? null : prop(k));
}

/**
 * 이번 요청에 붙일 지침. who(요청한 사람)가 있으면 그 사람 지침만.
 * 없으면(cron: 아침 브리핑·미리 챙겨요처럼 함께 받는 말) AI 를 켠 사람들의 지침을 모은다. 둘이면 A·B 로 나눠 적는다
 * (사람 이름 대신 A·B, 순서는 members 표 순서 — prep.js 의 labeler 와 같다).
 */
export function aiGuideFor(ctx, who = null) {
  const guideOf = (m) => String(aiKeyRow(ctx, m?.userId)?.guide ?? '').trim();
  if (who) return guideOf(who);
  const ms = ctx.live('members').map((r) => r.data);
  const list = ms.map((m, i) => ({ who: i === 1 ? 'B' : 'A', on: !!m.prefs?.aiConsent, g: guideOf(m) })).filter((x) => x.on && x.g);
  if (!list.length) return '';
  if (ms.length < 2) return list[0].g;
  if (list.length === 1) return `[${list[0].who} 의 지침]\n${list[0].g}\n(두 사람이 함께 받는 말이에요. 상대에게도 어색하지 않게)`;
  return list.map((x) => `[${x.who} 의 지침]\n${x.g}`).join('\n\n') + '\n(두 사람이 함께 받는 말이에요. 두 지침이 부딪치면 둘 다 받아들일 만한 쪽으로)';
}

/**
 * 내 aikeys 줄을 고친다(키·지침). 키도 지침도 없으면 줄을 지운다. 요약 칸에는 키를 적지 않는다.
 * patch: { provider?, key?, guide? }
 */
export function saveAiRow(ctx, me, patch) {
  const prev = aiKeyRow(ctx, me.userId) ?? { id: me.userId, provider: null, key: null };
  const next = { ...prev, ...patch, id: me.userId, at: ctx.nowIso() };
  if (!next.guide) delete next.guide;
  ctx.env.lock(() => {
    if (!next.key && !next.guide) ctx.store.remove('aikeys', me.userId);
    else ctx.store.put('aikeys', me.userId, next, `${me.role} ${next.provider ?? '-'}`);
    ctx.store.flush();
  });
}

/** AI 를 부를 키가 있는지(who 가 없으면 cron 기준) */
export const hasAiKey = (ctx, who = null) => !!pickAiKey(ctx, who);

/**
 * 커플 저장소 기능(server/features/)의 ctx 로 aiEnv 를 만든다. 하루 횟수·캐시는 커플 저장소의 'ai' 표(동기화 안 함)에 둔다.
 * who = 요청한 사람(member). 그 사람 키를 쓴다(없으면 공용 키). who 가 없으면(cron) pickAiKey 가 고른다.
 */
export function aiEnvFor(ctx, who = null) {
  const { env, store } = ctx;
  const k = pickAiKey(ctx, who);
  const guide = aiGuideFor(ctx, who);
  return {
    provider: k?.provider ?? 'anthropic',
    guide,
    apiKey: k?.apiKey ?? null,
    fetch: env.fetch,
    client: k?.provider === 'openai' ? undefined : env.aiClient,
    now: env.now,
    log: env.log,
    // 같은 질문 캐시는 키 주인(AI)·지침이 다르면 따로
    cachePrefix: (k?.provider === 'openai' ? 'oa:' : '') + (guide ? `g${shortHash(guide)}:` : ''),
    kv: {
      get: (k) => ctx.data('ai', k),
      put: (k, v) =>
        env.lock(() => {
          store.put('ai', k, v, k);
          store.flush();
        }),
    },
  };
}
