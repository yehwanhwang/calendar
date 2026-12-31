// 대화 탭의 사본(2026-12-31 사용자: "대화탭에 들어가면 처음에 예전 알림 형태로 보였다가 합쳐져서 보기 불편해").
// AI 와 나눈 말과 상대 소식 정리를 화면 밖에 두어, 탭을 다시 열면 서버 답을 기다리지 않고 지난번 모습 그대로 바로 보인다.
// 앱은 같은 규칙을 native-app 의 data/TalkBox.kt 에 둔다.
import { useSyncExternalStore } from 'react';
import type { AiChatMsg, AiNews } from './talk';

export interface TalkState {
  chat: AiChatMsg[];
  news: AiNews[];
  /** AI 를 부를 수 있는지(aiStatus). 아직 모르면 null */
  ready: boolean | null;
  /** 나눈 말을 한 번이라도 받았는지(사본 포함). 아니면 화면은 옛 카드를 먼저 보이지 않고 잠깐 기다린다 */
  loaded: boolean;
  /** 상대 소식을 정리하는 중이면 그 기준 시각(aiNews 의 since) */
  sorting: string | null;
}

const KEY = 'couple-talk-v1';
const KEEP_CHAT = 100;
const KEEP_NEWS = 40;
const EMPTY: TalkState = { chat: [], news: [], ready: null, loaded: false, sorting: null };

let owner: string | null = null;
let state: TalkState = EMPTY;
let job: Promise<void> | null = null;
let round = 0;
const listeners = new Set<() => void>();

function set(patch: Partial<TalkState>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

function save() {
  if (!owner) return;
  try {
    // 보내는 중이거나 못 보낸 말은 이번 방문 동안만
    const chat = state.chat.filter((m) => !m.sending && !m.failed).slice(-KEEP_CHAT);
    localStorage.setItem(KEY, JSON.stringify({ userId: owner, chat, news: state.news.slice(-KEEP_NEWS), ready: state.ready }));
  } catch {
    /* 저장소를 못 쓰면 이번 방문 동안만 */
  }
}

export const talkBox = {
  get: () => state,
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  /** 이 사람의 사본을 꺼낸다(다른 사람 것이면 비운다). 화면을 그리기 전에 부른다 */
  open(userId: string) {
    if (owner === userId) return;
    owner = userId;
    round++;
    job = null;
    state = EMPTY;
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || 'null') as (Partial<TalkState> & { userId?: string }) | null;
      if (d?.userId === userId && Array.isArray(d.chat) && Array.isArray(d.news)) state = { ...EMPTY, chat: d.chat, news: d.news, ready: d.ready ?? null, loaded: true };
    } catch {
      /* 없는 것으로 본다 */
    }
  },
  setChat(fn: (list: AiChatMsg[]) => AiChatMsg[]) {
    set({ chat: fn(state.chat) });
    save();
  },
  /** 서버에서 받은 말로 바꾼다. 보내는 중이거나 못 보낸 내 말은 그대로 둔다 */
  gotChat(got: AiChatMsg[]) {
    const local = state.chat.filter((m) => (m.sending || m.failed) && !got.some((g) => g.id === m.id));
    set({ chat: [...got, ...local], loaded: true });
    save();
  },
  setReady(ready: boolean) {
    set({ ready });
    save();
  },
  /** 더 기다리지 않고 있는 것만으로 보인다(인터넷이 끊겼거나 느릴 때) */
  giveUp() {
    if (!state.loaded) set({ loaded: true });
  },
  /** 상대 소식 정리. 정리하는 동안 탭을 나갔다 와도 두 번 부르지 않고, 기준 시각도 처음 것을 쓴다 */
  sort(since: string, call: (since: string) => Promise<AiNews[]>): Promise<void> {
    if (job) return job;
    const mine = round;
    set({ sorting: since });
    job = call(since)
      .then(
        (news) => {
          if (mine === round) set({ news, sorting: null });
        },
        () => {
          if (mine === round) set({ sorting: null });
        },
      )
      .then(() => {
        if (mine !== round) return;
        job = null;
        save();
      });
    return job;
  },
  /** 로그아웃·연결 해제: 사본도 지운다 */
  clear() {
    owner = null;
    round++;
    job = null;
    set(EMPTY);
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* 무시 */
    }
  },
};

export const useTalkBox = () => useSyncExternalStore(talkBox.subscribe, talkBox.get);
