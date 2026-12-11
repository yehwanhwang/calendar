export type Who = 'husband' | 'wife' | 'both';
export type Role = 'husband' | 'wife';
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
}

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
  authorName: string | null; // 타임트리에서 가져온 댓글의 작성자 이름
  body: string;
  createdAt: string;
  reactions: Reaction[];
}

export interface Memo {
  id: string;
  title: string;
  body: string;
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
}

export interface Member {
  userId: string;
  role: Role;
  name: string;
  prefs: MemberPrefs;
}

export const WHO_LABEL: Record<Who, string> = { husband: '남편', wife: '아내', both: '함께' };
export const REPEAT_LABEL: Record<Repeat, string> = {
  none: '안 함',
  daily: '매일',
  weekly: '매주',
  monthly: '매월',
  yearly: '매년',
  lunar_yearly: '음력 매년',
};
export const REACTIONS = ['❤️', '👍', '😂', '😮', '😢'];

/** 처음 들어올 때 만들어 두는 카테고리 */
export const DEFAULT_CATEGORIES: Array<Omit<Category, 'id'>> = [
  { name: '함께', color: 'purple', owner: 'both', kind: 'event', notify: true, sort: 0 },
  { name: '남편', color: 'blue', owner: 'husband', kind: 'event', notify: true, sort: 1 },
  { name: '아내', color: 'pink', owner: 'wife', kind: 'event', notify: true, sort: 2 },
  { name: '할 일', color: 'orange', owner: 'wife', kind: 'todo', notify: false, sort: 3 },
];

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
  | 'diary_comment';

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
};
