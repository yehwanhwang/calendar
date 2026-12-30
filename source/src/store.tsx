import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NOTIFY_ITEMS, notifyGroupOf, wantsNotify, type NotifyGroup } from './lib/notify';
import type { Activity, CalTab, CalEvent, Category, Comment, DiaryPhoto, DiaryPost, Member, Memo } from './lib/types';
import { isEventCat } from './lib/types';
import type { AuthUser, Repo, Table } from './lib/repo';
import type { PdfFile } from './lib/pdfFile';
import type { VideoFile } from './lib/videoFile';
import { isDemo } from './lib/config';
import { localRepo } from './lib/localRepo';
import { sheetRepo } from './lib/sheetRepo';
import { loadHolidaysForYears } from './lib/holidays';
import { newId, todayLocal } from './lib/dates';
import { movedText, planTodoMove, type TodoMoved } from './lib/todoMove';
import { calTabsOf, cleanTab, deleteTab, editSticker, editTabDays, orderTabs, saveTab, type TabDraft } from './lib/calTabs';

export const repo: Repo = isDemo ? localRepo : sheetRepo;

type Phase = 'loading' | 'signed-out' | 'joining' | 'ready';

const FALLBACK: Category = { id: '', name: '카테고리 없음', color: 'gray', owner: 'both', kind: 'event', notify: true, sort: 99 };

export interface Choice {
  id: string;
  label: string;
  danger?: boolean;
}

interface StoreValue {
  repo: Repo;
  phase: Phase;
  user: AuthUser | null;
  me: Member | null;
  partner: Member | null;
  /** 지금 함께 쓰는 사람이 없다(혼자 쓰는 중). 혼자일 때는 '함께·상대방' 문구와 상대에게 가는 알림 설정을 숨긴다 */
  alone: boolean;
  members: Member[];
  categories: Category[];
  events: CalEvent[];
  memos: Memo[];
  activity: Activity[];
  diary: DiaryPost[];
  /** 내가 아직 안 본 상대의 변경 수 */
  unread: number;
  markActivitySeen(): void;
  holidays: Record<string, string[]>;
  /** 테이블별로 바뀔 때마다 1씩 올라간다 — 일정 방이 댓글을 다시 읽을 때 쓴다 */
  versions: Record<Table, number>;
  toast: string | null;
  showToast(msg: string): void;
  /** 방금 미룬 할 일. 있으면 안내에 '되돌리기'가 붙는다 */
  moved: TodoMoved | null;
  ask: { message: string; ok: string; danger: boolean; choices?: Choice[]; resolve: (v: boolean | string) => void } | null;
  confirm(message: string, ok?: string, danger?: boolean): Promise<boolean>;
  /** 여러 가지 중 하나 고르기. 고른 id, 닫으면 null */
  choose(message: string, choices: Choice[]): Promise<string | null>;
  refreshAuth(): Promise<void>;
  reload(t?: Table): Promise<void>;
  ensureHolidays(years: number[]): void;
  nameOf(userId: string | null | undefined): string;
  catOf(e: CalEvent | null | undefined): Category;
  hidden: Set<string>;
  toggleHidden(categoryId: string): Promise<void>;
  /** 직접 만든 탭 달력 목록과 고치기. 화면을 먼저 바꾸고 뒤에서 저장한다 */
  calTabs: CalTab[];
  /** item = 찍을 것 id(없으면 첫 번째 것에 넣고, 빼기는 무엇이 찍혀 있든). 각자 쓰는 달력은 내 것에만 */
  setCalDays(p: { id: string; item?: string | null; add?: string[]; remove?: string[] }): void;
  saveCalTab(tab: TabDraft): void;
  orderCalTabs(ids: string[]): void;
  deleteCalTab(id: string): void;
  /** 날짜 스티커 붙이고 떼기(누가 붙였든 뗄 수 있다) */
  setSticker(p: { date: string; emoji: string; on: boolean }): void;
  /** 알림 받을 범위 켜고 끄기(받는 사람 기준) */
  setNotify(group: NotifyGroup, on: boolean): Promise<void>;
  /** 내가 할 일 목록을 쓰는 사람인지 (할 일 카테고리의 주인) */
  todoCategory: Category | null;
  canWriteTodo: boolean;
  oneCategory: boolean;
  /** base = 고치기 시작한 때의 모습. 그사이 상대가 바꾼 칸은 남는다. 안 주면 지금 모습 */
  saveEvent(e: CalEvent, isNew: boolean, base?: CalEvent): Promise<CalEvent>;
  deleteEvent(e: CalEvent): Promise<void>;
  addComment(e: CalEvent, body: string, photos?: DiaryPhoto[], file?: PdfFile, video?: VideoFile): Promise<Comment>;
  addTodo(date: string, text: string): Promise<void>;
  /** 할 일 하나를 다른 날로 */
  /** text 를 주면 고친 글로 바꿔 옮긴다 */
  moveTodo(itemId: string, to: string, text?: string): Promise<void>;
  undoMove(m: TodoMoved): Promise<void>;
  /** 일정 준비물(할 일 목록이면 할 일) 한 줄 더하기 */
  addCheck(eventId: string, text: string): Promise<void>;
  defaultCategoryId(): string | null;
}

const Ctx = createContext<StoreValue | null>(null);

const zero: Record<Table, number> = { events: 0, comments: 0, reactions: 0, memos: 0, members: 0, categories: 0, activity: 0, diary: 0 };

export function withNim(name: string): string {
  return name.endsWith('님') ? name : `${name}님`;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [memos, setMemos] = useState<Memo[]>([]);
  const [allActivity, setActivity] = useState<Activity[]>([]);
  const [diary, setDiary] = useState<DiaryPost[]>([]);
  const [holidays, setHolidays] = useState<Record<string, string[]>>({});
  const [versions, setVersions] = useState(zero);
  const [toast, setToast] = useState<string | null>(null);
  const [ask, setAsk] = useState<StoreValue['ask']>(null);
  const loadedYears = useRef(new Set<number>());
  const [moved, setMoved] = useState<TodoMoved | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setMoved(null);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // 브라우저 기본 확인 창 대신 앱 안의 창 (미리보기 화면에서도 동작하게)
  const confirm = useCallback(
    (message: string, ok = '지우기', danger = true) =>
      new Promise<boolean>((resolve) => {
        setAsk({
          message,
          ok,
          danger,
          resolve: (v) => {
            setAsk(null);
            resolve(v === true);
          },
        });
      }),
    [],
  );
  const choose = useCallback(
    (message: string, choices: Choice[]) =>
      new Promise<string | null>((resolve) => {
        setAsk({
          message,
          ok: '',
          danger: false,
          choices,
          resolve: (v) => {
            setAsk(null);
            resolve(typeof v === 'string' ? v : null);
          },
        });
      }),
    [],
  );

  const reload = useCallback(
    async (t?: Table) => {
      try {
        if (!t || t === 'events') setEvents(await repo.listEvents());
        if (!t || t === 'memos') setMemos(await repo.listMemos());
        if (!t || t === 'members') setMembers(await repo.listMembers());
        if (!t || t === 'categories') setCategories(await repo.listCategories());
        if (!t || t === 'activity') setActivity(await repo.listActivity());
        if (!t || t === 'diary') setDiary(await repo.listDiary());
        if (t) setVersions((v) => ({ ...v, [t]: v[t] + 1 }));
      } catch (e) {
        showToast((e as Error).message);
      }
    },
    [showToast],
  );

  const refreshAuth = useCallback(async () => {
    let u: AuthUser | null = null;
    try {
      u = await repo.currentUser();
    } catch (e) {
      showToast((e as Error).message);
    }
    setUser(u);
    if (!u) {
      setPhase('signed-out');
      return;
    }
    try {
      const list = await repo.listMembers();
      setMembers(list);
      if (!list.some((m) => m.userId === u.id)) {
        setPhase('joining');
        return;
      }
      await reload();
      setPhase('ready');
    } catch (e) {
      showToast((e as Error).message);
      setPhase('joining');
    }
  }, [reload, showToast]);

  useEffect(() => {
    void refreshAuth();
    const offErr = repo.onError?.((msg) => showToast(msg));
    const offAuth = repo.onAuthChange(() => void refreshAuth());
    return () => {
      offErr?.();
      offAuth();
    };
  }, [refreshAuth, showToast]);

  useEffect(() => {
    if (phase !== 'ready') return;
    return repo.subscribe((t) => {
      if (t === 'comments' || t === 'reactions') setVersions((v) => ({ ...v, [t]: v[t] + 1 }));
      else void reload(t);
    });
  }, [phase, reload]);

  const ensureHolidays = useCallback((years: number[]) => {
    const missing = years.filter((y) => !loadedYears.current.has(y));
    if (missing.length === 0) return;
    missing.forEach((y) => loadedYears.current.add(y));
    void loadHolidaysForYears(missing).then((h) => setHolidays((prev) => ({ ...prev, ...h })));
  }, []);

  const me = useMemo(() => members.find((m) => m.userId === user?.id) ?? null, [members, user]);
  const partner = useMemo(() => members.find((m) => m.userId !== user?.id) ?? null, [members, user]);
  // 되돌린 캘린더에는 아직 돌아오지 않은 상대 줄이 남아 있어 서버의 full 을 먼저 본다(full 이 바뀌면 members 를 다시 알린다)
  const alone = useMemo(() => !(repo.coupleInfo().full ?? !!partner), [repo, partner, members]);
  // 알림 범위에서 끈 묶음(기본: 할 일 체크)은 알림 탭에도 보이지 않는다
  // 혼자 쓰는 동안은 내가 한 일('내가 일정을 추가했어요')을 빼고 AI 가 남긴 것(브리핑·챙겨 준 말·기념일)만 보인다.
  // 예전에 함께 쓰던 사람이 남긴 알림은 그대로 보인다
  const activity = useMemo(
    () => allActivity.filter((a) => wantsNotify(me?.prefs, notifyGroupOf(a.kind)) && !(alone && a.actorId != null && a.actorId === me?.userId)),
    [allActivity, me, alone],
  );
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const todoCategory = useMemo(() => categories.find((c) => c.kind === 'todo') ?? null, [categories]);
  // 할 일은 카테고리로 보이지 않아 가릴 수도 없다(예전에 가려 둔 값은 무시한다)
  const hidden = useMemo(() => new Set((me?.prefs.hidden ?? []).filter((id) => id !== todoCategory?.id)), [me, todoCategory]);
  // 할 일 카테고리가 없으면 처음 적을 때 숨은 카테고리를 만든다(addTodo)
  const canWriteTodo = Boolean(me && (!todoCategory || todoCategory.owner === 'both' || todoCategory.owner === me.role));
  /** 일정 카테고리가 하나뿐이면 일정마다 카테고리 이름을 적지 않는다 */
  const oneCategory = useMemo(() => categories.filter(isEventCat).length <= 1, [categories]);
  const unread = useMemo(() => {
    if (!me) return 0;
    const seen = me.prefs.seenAt ?? '';
    return activity.filter((a) => a.actorId !== me.userId && a.createdAt > seen).length;
  }, [activity, me]);

  const markActivitySeen = useCallback(() => {
    if (!me) return;
    const latest = activity[0]?.createdAt ?? '';
    // 이미 다 본 상태면 저장하지 않는다
    if (!latest || (me.prefs.seenAt ?? '') >= latest) return;
    const prefs = { ...me.prefs, seenAt: new Date(Math.max(Date.now(), Date.parse(latest))).toISOString() };
    setMembers((list) => list.map((m) => (m.userId === me.userId ? { ...m, prefs } : m)));
    void repo.savePrefs(prefs).catch((e) => showToast((e as Error).message));
  }, [me, activity, showToast]);

  const nameOf = useCallback(
    (userId: string | null | undefined) => members.find((m) => m.userId === userId)?.name ?? '',
    [members],
  );

  const catOf = useCallback((e: CalEvent | null | undefined) => (e?.categoryId && catMap.get(e.categoryId)) || FALLBACK, [catMap]);

  const defaultCategoryId = useCallback(
    () => (categories.find((c) => isEventCat(c) && c.owner === 'both') ?? categories.find(isEventCat))?.id ?? null,
    [categories],
  );

  const toggleHidden = useCallback(
    async (categoryId: string) => {
      if (!me) return;
      const next = new Set(hidden);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      const prefs = { ...me.prefs, hidden: Array.from(next) };
      setMembers((list) => list.map((m) => (m.userId === me.userId ? { ...m, prefs } : m)));
      try {
        await repo.savePrefs(prefs);
      } catch (e) {
        showToast((e as Error).message);
      }
    },
    [me, hidden, showToast],
  );

  // 기본 달력(tab 표시가 붙은 카테고리)까지 끼운 탭 달력 목록
  const calTabs = useMemo(() => calTabsOf(members, categories), [members, categories]);
  /** 서버와 같은 규칙(lib/calTabs.ts)으로 바뀐 사람들을 먼저 화면에 넣고 보낸다 */
  const editMembers = useCallback(
    (fn: string, p: Record<string, unknown>, changed: Member[]) => {
      if (!changed.length) return;
      setMembers((list) => list.map((m) => changed.find((c) => c.userId === m.userId) ?? m));
      void repo.editMembers(fn, p, changed).catch((e) => showToast((e as Error).message));
    },
    [repo, showToast],
  );
  const setCalDays = useCallback(
    (p: { id: string; item?: string | null; add?: string[]; remove?: string[] }) => {
      if (me) editMembers('setCalDays', p, editTabDays(members, me.userId, p, todayLocal()));
    },
    [members, me, editMembers],
  );
  const saveCalTab = useCallback(
    (tab: TabDraft) => {
      // 서버와 같은 함수로 다듬어(색 정하기 등) 먼저 보인 모양과 저장된 모양이 같다
      const clean = cleanTab(calTabsOf(members, categories), tab);
      if (me && clean) editMembers('saveCalTab', { tab }, saveTab(members, me.userId, clean, new Date().toISOString(), categories));
    },
    [members, categories, me, editMembers],
  );
  const orderCalTabs = useCallback((ids: string[]) => me && editMembers('orderCalTabs', { ids }, orderTabs(members, me.userId, ids, new Date().toISOString(), categories)), [members, categories, me, editMembers]);
  const deleteCalTab = useCallback((id: string) => me && editMembers('deleteCalTab', { id }, deleteTab(members, me.userId, id, new Date().toISOString(), categories)), [members, categories, me, editMembers]);
  const setSticker = useCallback((p: { date: string; emoji: string; on: boolean }) => me && editMembers('setSticker', p, editSticker(members, me.userId, p)), [members, me, editMembers]);

  const setNotify = useCallback(
    async (group: NotifyGroup, on: boolean) => {
      if (!me) return;
      const now = Object.fromEntries(NOTIFY_ITEMS.map((x) => [x.key, wantsNotify(me.prefs, x.key)])) as Record<NotifyGroup, boolean>;
      const prefs = { ...me.prefs, notify: { ...now, [group]: on } };
      setMembers((list) => list.map((m) => (m.userId === me.userId ? { ...m, prefs } : m)));
      try {
        await repo.savePrefs(prefs);
      } catch (e) {
        showToast((e as Error).message);
      }
    },
    [me, showToast],
  );

  const saveEvent = useCallback(
    async (e: CalEvent, isNew: boolean, base?: CalEvent) => {
      const saved = await repo.saveEvent(e, isNew ? null : base);
      setEvents((list) => {
        const i = list.findIndex((x) => x.id === saved.id);
        if (i < 0) return [...list, saved];
        const next = list.slice();
        next[i] = saved;
        return next;
      });
      return saved;
    },
    [],
  );

  const deleteEvent = useCallback(
    async (e: CalEvent) => {
      await repo.deleteEvent(e.id);
      setEvents((list) => list.filter((x) => x.id !== e.id));
    },
    [],
  );

  const addComment = useCallback(
    async (e: CalEvent, body: string, photos?: DiaryPhoto[], file?: PdfFile, video?: VideoFile) => {
      const c = await repo.addComment(e.id, body, photos, file, video);
      setVersions((v) => ({ ...v, comments: v.comments + 1 }));
      return c;
    },
    [],
  );

  /** 그날의 할 일 목록에 한 줄 더한다 (없으면 만든다) */
  const addTodo = useCallback(
    async (date: string, text: string) => {
      let cat = todoCategory;
      if (!cat) {
        // 화면에는 카테고리로 보이지 않는 숨은 카테고리(앱 Repo.addTodo 와 같은 값)
        cat = await repo.saveCategory({ id: newId(), name: '할 일', color: 'gray', owner: 'both', kind: 'todo', notify: false, sort: categories.reduce((n, c) => Math.max(n, c.sort), 0) + 1 });
        await reload('categories');
      }
      const item = { id: newId(), text, done: false, doneBy: null };
      // 앱처럼 각자 자기 목록에(상대 목록에 넣으면 앱에서는 상대 할 일로 보인다)
      const existing = events.find((e) => e.categoryId === cat.id && e.startDate === date && (!e.createdBy || e.createdBy === user?.id));
      if (existing) {
        await saveEvent({ ...existing, checklist: [...existing.checklist, item] }, false, existing);
        return;
      }
      const now = new Date().toISOString();
      await saveEvent(
        {
          id: newId(),
          title: '할 일',
          categoryId: cat.id,
          startDate: date,
          endDate: date,
          startTime: null,
          endTime: null,
          repeat: 'none',
          repeatDays: [],
          lunarMonth: null,
          lunarDay: null,
          lunarLeap: false,
          isAnniversary: false,
          memo: '',
          checklist: [item],
          sourceUid: null,
          createdBy: null,
          updatedBy: null,
          createdAt: now,
          updatedAt: now,
        },
        true,
      );
    },
    [events, saveEvent, todoCategory, categories, repo, reload, user],
  );

  const applyMove = useCallback(
    async (itemId: string, to: string, index?: number, text?: string) => {
      const found = events.find((e) => e.categoryId === todoCategory?.id && e.checklist.some((c) => c.id === itemId));
      const src = found && text ? { ...found, checklist: found.checklist.map((c) => (c.id === itemId ? { ...c, text } : c)) } : found;
      const plan = src && planTodoMove(events, src, itemId, to, newId(), index);
      if (!src || !plan) return null;
      const at = src.checklist.findIndex((c) => c.id === itemId);
      for (const e of plan.saves) {
        const was = events.find((x) => x.id === e.id);
        await saveEvent(e, !was, was);
      }
      if (plan.remove) await deleteEvent(plan.remove);
      return { itemId, from: src.startDate, to, index: at };
    },
    [events, saveEvent, deleteEvent, todoCategory],
  );
  const moveTodo = useCallback(
    async (itemId: string, to: string, text?: string) => {
      const m = await applyMove(itemId, to, undefined, text);
      if (!m) return;
      showToast(movedText(m, todayLocal()));
      setMoved(m);
      // 누를 것이 있는 안내는 조금 더 오래 둔다
      window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => {
        setToast(null);
        setMoved(null);
      }, 6000);
    },
    [applyMove, showToast],
  );
  const undoMove = useCallback(
    async (m: TodoMoved) => {
      window.clearTimeout(toastTimer.current);
      setToast(null);
      setMoved(null);
      await applyMove(m.itemId, m.from, m.index);
    },
    [applyMove],
  );

  /** 일정에 준비물 한 줄 더하기: 편집에 들어가지 않고 일정 방에서 바로(2026-12-24 사용자) */
  const addCheck = useCallback(
    async (eventId: string, text: string) => {
      const e = events.find((x) => x.id === eventId);
      const t = text.trim().slice(0, 200);
      if (!e || !t) return;
      await saveEvent({ ...e, checklist: [...e.checklist, { id: newId(), text: t, done: false, doneBy: null }] }, false, e);
    },
    [events, saveEvent],
  );

  const value: StoreValue = {
    repo,
    phase,
    user,
    me,
    partner,
    alone,
    members,
    categories,
    events,
    memos,
    activity,
    diary,
    unread,
    markActivitySeen,
    holidays,
    versions,
    toast,
    showToast,
    moved,
    ask,
    confirm,
    choose,
    refreshAuth,
    reload,
    ensureHolidays,
    nameOf,
    catOf,
    hidden,
    toggleHidden,
    calTabs,
    setCalDays,
    saveCalTab,
    orderCalTabs,
    deleteCalTab,
    setSticker,
    setNotify,
    todoCategory,
    oneCategory,
    canWriteTodo,
    saveEvent,
    deleteEvent,
    addComment,
    addTodo,
    moveTodo,
    undoMove,
    addCheck,
    defaultCategoryId,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): StoreValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('StoreProvider 안에서 써야 해요');
  return v;
}

// ---- 해시 주소로 화면 이동 ----
export interface Route {
  path: string;
  parts: string[];
  query: URLSearchParams;
}

function readRoute(): Route {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path, parts: path.split('/').filter(Boolean), query: new URLSearchParams(qs ?? '') };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const on = () => !held && setRoute(readRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

// 앱 안에서 몇 번째 화면인지 기록에 적어 둔다.
// 폰의 뒤로 가기(스와이프·버튼)로 돌아가도 맞게 세어지고, 뒤로 갈 곳이 없으면 대신 갈 화면으로 보낸다.
function readIdx(state: unknown): number {
  const v = (state as { idx?: unknown } | null)?.idx;
  return typeof v === 'number' && v >= 0 ? v : 0;
}

let idx = typeof window !== 'undefined' ? readIdx(window.history.state) : 0;

if (typeof window !== 'undefined') {
  try {
    window.history.replaceState({ ...(window.history.state ?? {}), idx }, '');
  } catch {
    /* 기록을 못 쓰는 창이면 세지 않고 간다 */
  }
  window.addEventListener('popstate', (e) => {
    const to = readIdx(e.state);
    if (held) {
      // 붙잡아 되돌려 놓은 것: 이제부터 화면은 다시 주소를 따른다(같은 화면이라 그대로)
      idx = to;
      window.setTimeout(() => (held = false), 0);
      return;
    }
    const step = to - idx;
    if (guard && step !== 0) {
      // 브라우저의 뒤로 가기로 쓰던 것을 두고 나가려 한다: 먼저 되돌려 놓고 묻는다
      held = true;
      window.history.go(-step);
      const g = guard;
      void g().then((ok) => {
        if (!ok) return;
        if (guard === g) guard = null;
        window.history.go(step);
      });
      return;
    }
    idx = to;
  });
  window.addEventListener('beforeunload', (e) => {
    if (guard) e.preventDefault();
  });
}

/** 쓰던 것이 있으면 나가기 전에 묻는 함수(화면 하나만) */
let guard: (() => Promise<boolean>) | null = null;
/** 뒤로 가기를 되돌리는 동안 화면을 바꾸지 않는다 */
let held = false;

/** 고친 것이 있는 동안(dirty) 브라우저의 뒤로 가기·다른 탭 누르기·새로 고침이 말없이 버리지 않게 한다 */
export function useLeaveGuard(dirty: boolean, ask: () => Promise<boolean>) {
  const ref = useRef(ask);
  ref.current = ask;
  useEffect(() => {
    if (!dirty) return;
    const g = () => ref.current();
    guard = g;
    return () => {
      if (guard === g) guard = null;
    };
  }, [dirty]);
}
/** 저장했거나 버리기로 했다: 더 묻지 않고 나간다 */
export const dropGuard = () => (guard = null);

export function go(path: string, replace = false) {
  if (guard) {
    const g = guard;
    void g().then((ok) => {
      if (!ok) return;
      if (guard === g) guard = null;
      go(path, replace);
    });
    return;
  }
  const url = `${window.location.pathname}${window.location.search}#${path}`;
  try {
    if (replace) {
      window.history.replaceState({ idx }, '', url);
    } else {
      window.history.pushState({ idx: idx + 1 }, '', url);
      idx += 1;
    }
  } catch {
    // 기록을 못 쓰는 창(일부 미리보기)에서는 주소의 # 뒤만 바꾼다
    if (replace) window.location.replace(`#${path}`);
    else window.location.hash = path;
    return;
  }
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

/** 앱 안에서 앞 화면이 있나 */
export const canGoBack = () => idx > 0;

export function back(fallback = '/') {
  if (idx > 0) window.history.back();
  else go(fallback, true);
}

// 일정을 추가하고 달력으로 돌아갈 때 그 날짜를 골라 둔다
let pendingDate: string | null = null;

export function returnToCalendar(date: string) {
  pendingDate = date;
  back('/');
}

/** 앱 안에서 들어온 만큼 한 번에 되돌아가 첫 화면(달력)으로 */
export function goHome(date?: string) {
  pendingDate = date ?? null;
  if (idx > 0) window.history.go(-idx);
  else go('/', true);
}

export function takePendingDate(): string | null {
  const d = pendingDate;
  pendingDate = null;
  return d;
}
