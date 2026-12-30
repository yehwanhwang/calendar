import type { PdfFile } from './pdfFile';
import type { VideoFile } from './videoFile';

/** 서버 안의 자리 값: a(만든 사람) | b(들어온 사람). 예전 서버는 husband | wife. 화면에는 이름으로만 보인다. */
export type Role = string;
/** 카테고리가 누구 일정인지: both 또는 한 사람의 자리 값 */
export type Who = 'both' | Role;
export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'lunar_yearly';
export type CategoryKind = 'event' | 'todo';

/** 애플 시스템 색 이름 — 실제 색은 CSS 변수(--c-이름)가 밝은·어두운 화면에 맞춰 정한다 */
export const COLORS = ['red', 'orange', 'yellow', 'green', 'mint', 'teal', 'blue', 'indigo', 'purple', 'pink', 'brown', 'gray'] as const;
export type ColorName = (typeof COLORS)[number];

export interface Category {
  id: string;
  name: string;
  color: ColorName;
  /** 누구 일정인지 — 2단계에서 누구 폰 사진을 붙일지 정한다 */
  owner: Who;
  /** todo 는 날짜별 체크리스트(할 일)로 쓰는 카테고리 */
  kind: CategoryKind;
  /** 바뀌면 상대에게 알림을 보낼지 */
  notify: boolean;
  sort: number;
  /** 탭 달력으로 따로 쓰는 카테고리('기본 달력' 템플릿): 이 일정은 일정 달력에서 빠지고 제 탭에서만 보인다. 일정 편집·대화는 보통 일정 그대로 */
  tab?: boolean;
}

/** 일정 달력에서 카테고리로 보이는 것: 할 일(숨은 카테고리)과 탭 달력으로 따로 쓰는 카테고리는 뺀다 */
export const isEventCat = (c: Category): boolean => c.kind !== 'todo' && !c.tab;

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
  doneBy: string | null;
}

/** 날짜·시간은 모두 한국 시간 기준 문자열로 다룬다 (YYYY-MM-DD, HH:MM) */
export interface CalEvent {
  id: string;
  title: string;
  categoryId: string | null;
  startDate: string;
  endDate: string; // 마지막 날 포함
  startTime: string | null; // null 이면 하루 종일
  endTime: string | null;
  repeat: Repeat;
  /** 매주 반복일 때 요일들 (0=일 … 6=토). 비어 있으면 시작일의 요일 */
  repeatDays: number[];
  /** 매주 반복을 몇 주마다(2 = 격주). 없으면 1 */
  repeatEvery?: number;
  /** 반복이 끝나는 날(이날까지 시작하는 회차만). 없으면 계속 */
  repeatUntil?: string | null;
  /** 하루만 뺀 회차의 시작일들 */
  skipDates?: string[];
  lunarMonth: number | null;
  lunarDay: number | null;
  lunarLeap: boolean;
  isAnniversary: boolean;
  /** 기념일 종류 (isAnniversary 일 때만). 없으면 other */
  annKind?: AnnKind | null;
  /** 시작일부터 날을 센다 (사귄 날: 100일·200일…). 사귄 날은 기본으로 켠다 */
  countDays?: boolean | null;
  /** 생일이면 누구 생일인지 (members.userId) */
  annFor?: string | null;
  /** 기다려지는 일정: 달력 위 띠에 ★ D-day 로 보인다 (기념일과 달리 알림은 없다) */
  starred?: boolean;
  /** 장소. 누르면 지도가 열린다 */
  place?: string;
  /** 시작 몇 분 전에 알릴지(하루 종일이면 그날 오전 9시 기준). 없으면 알리지 않는다 */
  remind?: number | null;
  memo: string;
  checklist: ChecklistItem[];
  sourceUid: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Occurrence {
  event: CalEvent;
  date: string; // 이번 회차 시작일
  endDate: string; // 이번 회차 마지막 날
  key: string;
}

export interface Reaction {
  userId: string;
  emoji: string;
}

export interface Comment {
  id: string;
  eventId: string;
  authorId: string | null;
  authorName: string | null; // 타임트리에서 옮겨 온 댓글의 작성자 이름
  body: string;
  createdAt: string;
  reactions: Reaction[];
  /** 대화에 올린 사진(준비물 캡처 등). 사진만 보내면 body 는 빈 글 */
  photos?: DiaryPhoto[];
  /** 대화에 올린 PDF 하나. body 는 'PDF: 이름'이지만 화면은 카드로 보인다(lib/pdfFile.ts) */
  file?: PdfFile;
  /** 대화에 올린 동영상 하나. photos[0] 은 그 첫 장면이다(lib/videoFile.ts) */
  video?: VideoFile;
  /** 예전(PR 36) 물음 아래 한 줄 답. 지금은 다른 AI 말과 같이 말풍선으로 보인다 */
  note?: boolean;
  /** AI 가 남긴 말: authorId 없이 authorName BOT_NAME (server/features/prep.js, src/lib/bot.ts) */
  bot?: boolean;
  /** AI 가 찾아보는 중(••• 말풍선, 답이 오면 같은 말이 채워진다) */
  pending?: boolean;
  /** AI 가 권한 준비물. '준비물에 넣기'로 일정 준비물에 넣는다 */
  items?: string[];
  itemsAdded?: boolean;
  /** 이 말이 답한 말(물음) */
  replyTo?: string;
  /** 미리 챙겨요: 어느 회차(날짜)에 대한 말인지 */
  prepFor?: string;
}

export interface Memo {
  id: string;
  title: string;
  body: string;
  /** 일정과 같은 카테고리(할 일 제외). 없으면 null */
  categoryId?: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/** 사진 일기 사진 한 장: 구글 드라이브 파일 id (f 큰 것 · t 작은 것) */
export interface DiaryPhoto {
  f: string;
  t: string;
  w: number;
  h: number;
}

export interface DiaryComment {
  id: string;
  authorId: string | null;
  body: string;
  createdAt: string;
}

/** 사진 일기 한 편: 사진 여러 장 + 글, 둘이 함께 본다 */
export interface DiaryPost {
  id: string;
  date: string;
  body: string;
  photos: DiaryPhoto[];
  /** 하트를 누른 사람 */
  likes: string[];
  comments: DiaryComment[];
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AnnKind = 'dating' | 'wedding' | 'birthday' | 'other';
export const ANN_KIND_LABEL: Record<AnnKind, string> = { dating: '사귄 날', wedding: '결혼기념일', birthday: '생일', other: '기타' };

/** 탭 달력에서 날짜에 찍는 것 하나(주간·야간·비번 …) */
export interface CalTabItem {
  /** '0' 은 달력의 원래 자리를 쓴다(lib/calTabs.ts 의 BASE_ITEM) */
  id: string;
  name: string;
  color: ColorName;
  /** 쉬는 날 찾기에 쓰는 달력에서 '쉬는 날'로 볼 것(비번 등) */
  rest?: boolean;
}

/** 일정과 따로 보는 탭 달력 하나. 미리 들어 있는 것은 없고 모두 직접 만든다 */
export interface CalTab {
  /** 직접 만든 달력 id | 'period'(생리) | 'work'(예전 출근 밑줄을 잇는 달력) */
  id: string;
  name: string;
  /** events = 기본 달력(일정 달력과 똑같이 쓴다. id 는 tab 표시가 붙은 카테고리 id, 이름·색도 그 카테고리 것), mark = 원 하나 찍는 달력, period = 생리 주기 */
  kind: 'events' | 'mark' | 'period';
  color: ColorName;
  /** 찍을 것. 없으면 달력 이름 한 가지로 찍는다 */
  items?: CalTabItem[];
  /** each(기본) = 사람마다 따로, together = 한 기록을 같이 */
  who?: 'each' | 'together';
  /** 쉬는 날 찾기에 쓰기: 넣은 날을 바쁜 날로 본다 */
  busy?: boolean;
  /** 탭 줄에서 숨기기(달력 목록에는 남는다) */
  hidden?: boolean;
}

export interface MemberPrefs {
  /** 내 달력에서 가린 카테고리 */
  hidden?: string[];
  /** 알림 탭을 마지막으로 본 때 */
  seenAt?: string;
  /** 기념일 미리 알림: 며칠 전에 (0 = 당일). 없으면 [14, 7, 1, 0] */
  annRemind?: number[];
  /** 기념일 아이디어용: 자주 가는 동네 */
  area?: string;
  /** 기념일 아이디어용: 선물 예산 */
  giftBudget?: string;
  /**
   * 탭 달력에 넣은 날(lib/calTabs.ts): cals = 직접 만든 달력(달력 id 또는 '달력 id.찍을 것 id' → 날짜), period = 생리 달력, dates = 예전 출근 밑줄(id 'work' 달력으로 이어 보인다).
   * days = 일정 달력의 날짜 스티커(이모지, 하루 3개까지)
   */
  marks?: { name?: string; work?: boolean; dates?: string[]; days?: Record<string, string[]>; period?: string[]; cals?: Record<string, string[]> };
  /** 탭 달력 목록(둘 중 마지막으로 바꾼 사람 값을 둘 다 본다, lib/calTabs.ts calTabsOf) */
  calTabs?: { at: string; list: CalTab[] };
  /** 알림 받을 범위(lib/notify.ts). 없는 묶음은 기본값(할 일 체크만 꺼짐) */
  notify?: Partial<Record<'event' | 'talk' | 'todo' | 'suggest', boolean>>;
  /** AI 를 켠 때(ISO). 없으면 꺼짐(server/features/ai.js setAiConsent) */
  aiConsent?: string;
  /** 일정 대화 AI 의 이름·프사(둘 중 마지막으로 바꾼 사람 값을 둘 다 본다, src/lib/bot.ts botProfile) */
  bot?: { name?: string; avatar?: { f: string; t: string } | null; at?: string };
}

export interface Member {
  userId: string;
  role: Role;
  name: string;
  prefs: MemberPrefs;
  /** 프로필 사진(앱에서 고른다, uploadPhoto 의 작은 것 t·큰 것 f) */
  avatar?: { f: string; t: string } | null;
}

export const REPEAT_LABEL: Record<Repeat, string> = {
  none: '안 함',
  daily: '매일',
  weekly: '매주',
  monthly: '매월',
  yearly: '매년',
  lunar_yearly: '음력 매년',
};
export const REACTIONS = ['❤️', '👍', '😂', '😮', '😢'];

/** 서버의 두 자리 값 짝 */
export const ROLE_PAIR: Record<string, string> = { a: 'b', b: 'a', husband: 'wife', wife: 'husband' };

/** 카테고리 '누구 일정' 표시: 함께 / 내 이름 / 상대 이름 (나·짝은 이름이 없을 때만) */
export function ownerLabel(owner: Who | null | undefined, me: Member | null, partner: Member | null): string {
  if (!owner) return '';
  if (owner === 'both') return '함께';
  if (me && owner === me.role) return me.name?.trim() || '나';
  return partner?.name?.trim() || '상대방';
}

/** 짝 해제 뒤 30일 동안 서버가 알려 주는 것 */
export interface CoupleEnded {
  coupleId: string;
  endedAt: string;
  purgeAt: string;
  byMe: boolean;
  /** 아직 되돌릴 수 있는지 */
  restorable?: boolean;
  /** 짝이 먼저 되돌려 기다리고 있는지(누르면 바로 다시 함께) */
  partnerRestored?: boolean;
}

/** 지금 커플 상태 */
export interface CoupleInfo {
  /** 짝에게 보낼 초대 코드(짝이 다 찼거나 모르면 null) */
  inviteCode: string | null;
  inviteExpiresAt: string | null;
  ended: CoupleEnded | null;
  /** 지금 두 사람이 다 들어와 있는지. 예전 서버이거나 아직 못 물어봤으면 null(그때는 짝 줄이 있는지로 본다) */
  full: boolean | null;
  /** 서버가 초대 코드·짝 해제·계정 삭제를 아는지(여러 커플 서버). 예전 서버면 false 라 그 메뉴를 숨긴다. */
  multi: boolean;
  /** 예전 서버(캘린더 하나)에 이미 두 사람이 있어 더 들어갈 수 없는지 */
  closed: boolean;
}

/** 알림 탭에 쌓이는 변경 기록 */
export type ActivityKind =
  | 'event_created'
  | 'event_updated'
  | 'event_deleted'
  | 'checklist'
  | 'comment'
  | 'reaction'
  | 'memo_created'
  | 'memo_updated'
  | 'memo_deleted'
  | 'diary_created'
  | 'diary_like'
  | 'diary_comment'
  // AI 가 남긴 것(actorId 없음): 미리 챙겨 준 말, 물음에 한 답, 아침 브리핑, 기념일 알림
  | 'ai_prep'
  | 'ai_answer'
  | 'ai_brief'
  | 'ai_ann';

export interface Activity {
  id: string;
  kind: ActivityKind;
  actorId: string | null;
  eventId: string | null;
  memoId: string | null;
  diaryId?: string | null;
  /** 일정·메모 제목 (지워져도 남도록 그때 제목을 적어 둔다) */
  title: string;
  /** 댓글 내용, 반응 이모지, 체크 현황 같은 덧붙임 */
  detail: string;
  eventDate: string | null;
  createdAt: string;
}

/** 휴지통 한 칸(서버 listTrash). 지운 지 30일이 지나면 비워진다. */
export interface TrashItem {
  id: string;
  kind: 'event' | 'memo' | 'diary';
  title: string;
  deletedBy: string;
  deletedAt: string;
  expiresAt: string;
  /** 일정 시작일·일기 날짜 */
  date?: string;
  endDate?: string;
  time?: string | null;
  categoryId?: string | null;
  /** 메모 본문 앞부분 */
  body?: string;
  /** 일정 대화 수 */
  comments?: number;
  /** 사진 수(일기 사진, 일정 대화 사진) */
  photos?: number;
  /** 일기 첫 사진(작은 것) */
  photo?: string | null;
  /** 영구 삭제할 수 있는지(일기는 쓴 사람만) */
  canPurge: boolean;
}

export const ACTIVITY_LABEL: Record<ActivityKind, string> = {
  event_created: '일정을 추가했어요',
  event_updated: '일정을 바꿨어요',
  event_deleted: '일정을 지웠어요',
  checklist: '체크리스트를 바꿨어요',
  comment: '댓글을 남겼어요',
  reaction: '반응을 남겼어요',
  memo_created: '메모를 추가했어요',
  memo_updated: '메모를 고쳤어요',
  memo_deleted: '메모를 지웠어요',
  diary_created: '사진 일기를 올렸어요',
  diary_like: '일기에 하트를 남겼어요',
  diary_comment: '일기에 댓글을 남겼어요',
  ai_prep: '미리 챙겨 봤어요',
  ai_answer: '물음에 답했어요',
  ai_brief: '오늘 브리핑',
  ai_ann: '',
};

/** AI 가 남긴 알림인지(알림 탭에 로봇 프사로 보인다) */
export const isAiActivity = (a: Pick<Activity, 'kind'>): boolean => a.kind.startsWith('ai_');
