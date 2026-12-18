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
//   about?,                        // 요청한 사람이 직접 붙여 넣은 '나에 대해'(그 AI 의 메모리 등). 있으면 system 끝에 붙인다
//   kv?: { get(key), put(key, value) },   // 커플 Durable Object 의 storage (비동기 get/put). 하루 횟수·캐시
//   now?: () => ms,                // 기본 Date.now
//   log?: (msg) => void,
//   fetch?: (req) => {code, text}, // 서버 규칙의 env.fetch. 있으면 SDK 가 이것으로 요청한다(테스트·개발 서버에서 가짜로 바꿀 수 있게)
//   client?,                       // 테스트용 가짜 Anthropic 클라이언트 ({ beta: { messages: { create } } })
//   aiDailyLimit?: number,         // 커플당 하루 호출 수 (기본 AI_DAILY_LIMIT)
// }
import Anthropic from '@anthropic-ai/sdk';
import { AppError, fail } from './errors.js';

/** 최신 Claude 모델. 바꿀 때는 이 한 줄만 고친다 */
export const AI_MODEL = 'claude-opus-5-5';
/** ChatGPT 키일 때 쓰는 OpenAI 모델(2026-12 기준 대표 모델, developers.openai.com/api/docs/models) */
export const OPENAI_MODEL = 'gpt-6.3-astra';
const OPENAI_URL = 'https://api.openai.com/v1/responses';
export const PROVIDERS = ['anthropic', 'openai'];
/** '나에 대해' 최대 글자 수 */
export const ABOUT_MAX = 4000;
/** 커플당 하루 AI 호출 수(세 기능 공유, 사람이 누르지 않은 자동 호출 포함) */
export const AI_DAILY_LIMIT = 60;
/** 같은 cacheKey 결과를 다시 쓰는 기간 */
const CACHE_MS = 30 * 86400000;
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/** 화면이 보여 줄 공통 동의 문구 (각 기능이 따로 쓰지 않는다) */
export const AI_CONSENT_TEXT =
  'AI를 켜면, 요청한 내용(붙여 넣은 문자·캡처 사진)과 일정 요약·메모·일정 대화가 답을 만들기 위해 키를 넣은 AI(Claude 또는 ChatGPT)로 보내지고, 날씨·길 상황은 웹에서 찾아봐요. API로 보낸 내용은 답을 만드는 데만 쓰이고 학습에 쓰이지 않아요. 설정에서 언제든 끌 수 있어요.';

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

const keyOf = (aiEnv) => aiEnv.apiKey ?? aiEnv.ANTHROPIC_API_KEY ?? null;
const isOpenAi = (aiEnv) => aiEnv.provider === 'openai';

/** 키 모양으로 어느 AI 인지 안다: sk-ant-… = Claude, 그 밖의 sk-… = ChatGPT. 모르면 null */
export function providerOfKey(key) {
  const k = String(key ?? '').trim();
  if (/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k)) return 'anthropic';
  if (/^sk-[A-Za-z0-9_-]{20,}$/.test(k)) return 'openai';
  return null;
}

/** '나에 대해'를 system 끝에 붙인다(참고만, 그대로 옮기거나 다른 사람에게 드러내지 않게) */
function withAbout(system, aiEnv) {
  const about = String(aiEnv.about ?? '').trim();
  if (!about) return system;
  return `${system ?? ''}

[참고: 이 요청을 한 사람이 직접 적어 둔 자기 정보(다른 AI 의 메모리를 옮긴 것일 수 있다)]
${about.slice(0, ABOUT_MAX)}
- 위 정보는 이 사람의 취향·상황을 짐작하는 데만 쓰고, 답에 그대로 옮기거나 그 출처를 말하지 마. 일정·기록과 다르면 일정·기록을 따라.`;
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
 * @param opts.content  사용자 메시지 블록 배열 ({type:'text'} / {type:'image', source:{type:'base64',...}})
 * @param opts.schema   JSON 스키마 (additionalProperties:false, required 포함)
 * @param opts.effort   'low' | 'medium' | 'high' (기본 low)
 * @param opts.maxTokens 기본 8000
 * @param opts.cacheKey 같은 키면 저장해 둔 결과를 돌려주고 횟수를 쓰지 않는다
 */
export async function aiJson(aiEnv, opts) {
  const { kind = 'ai', system, content, schema, effort = 'low', maxTokens = 8000, cacheKey } = opts;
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
      instructions: withAbout(system, aiEnv),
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
    res = await client.beta.messages.create({
      model: AI_MODEL,
      max_tokens: maxTokens,
      betas: [FALLBACK_BETA],
      fallbacks: 'default',
      system: withAbout(system, aiEnv),
      output_config: { effort, format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content }],
    });
  } catch (e) {
    const status = e?.status ?? 0;
    aiEnv.log?.(`AI 호출 실패 kind=${kind} status=${status} ${e?.message ?? e}`);
    if (status === 401 || status === 403) fail('ai_not_configured');
    if (status === 429 || status === 529) fail('ai_busy');
    fail('ai_failed');
  }
  if (res.stop_reason === 'refusal') {
    aiEnv.log?.(`AI 거절 kind=${kind} ${res.stop_details?.category ?? ''}`);
    fail('ai_refused');
  }
  if (res.stop_reason === 'max_tokens') {
    aiEnv.log?.(`AI 답이 잘림 kind=${kind}`);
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
  const { kind = 'ai', system, content, search = 0, effort = 'medium', maxTokens = 8000 } = opts;
  if (!Array.isArray(content) || !content.length) fail('bad_input:content');
  if (isOpenAi(aiEnv)) {
    if (!keyOf(aiEnv)) fail('ai_not_configured');
    await takeAiQuota(aiEnv, kind);
    const search_ = search > 0 ? { tools: [{ type: 'web_search', user_location: { type: 'approximate', country: 'KR', timezone: 'Asia/Seoul' } }], max_tool_calls: search } : {};
    const txt = stripLinks(await openAiCall(aiEnv, { kind, instructions: withAbout(system, aiEnv), content, effort, maxTokens, ...search_ }));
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
      res = await client.beta.messages.create({
        model: AI_MODEL,
        max_tokens: maxTokens,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        system: withAbout(system, aiEnv),
        output_config: { effort },
        ...(tools ? { tools } : {}),
        ...(container ? { container } : {}),
        messages,
      });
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

/** 내 키 줄(aikeys 표): { id: userId, provider, key, about, at } | null */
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

/** AI 를 부를 키가 있는지(who 가 없으면 cron 기준) */
export const hasAiKey = (ctx, who = null) => !!pickAiKey(ctx, who);

/**
 * 커플 저장소 기능(server/features/)의 ctx 로 aiEnv 를 만든다. 하루 횟수·캐시는 커플 저장소의 'ai' 표(동기화 안 함)에 둔다.
 * who = 요청한 사람(member). 그 사람 키를 쓴다. opts.about 이 true 면 그 사람의 '나에 대해'를 함께 보낸다
 * (답을 그 사람만 보거나, 그 사람이 물은 말에 답할 때만 켠다).
 */
export function aiEnvFor(ctx, who = null, opts = {}) {
  const { env, store } = ctx;
  const k = pickAiKey(ctx, who);
  const about = opts.about && who ? aiKeyRow(ctx, who.userId)?.about ?? '' : '';
  return {
    provider: k?.provider ?? 'anthropic',
    apiKey: k?.apiKey ?? null,
    about,
    fetch: env.fetch,
    client: k?.provider === 'openai' ? undefined : env.aiClient,
    now: env.now,
    log: env.log,
    // 같은 질문 캐시는 키 주인(AI)이 다르면 따로
    cachePrefix: k?.provider === 'openai' ? 'oa:' : '',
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
