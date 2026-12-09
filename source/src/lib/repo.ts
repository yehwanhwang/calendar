import type { Activity, CalEvent, Category, Comment, Member, MemberPrefs, Memo, Role } from './types';

export type Table = 'events' | 'comments' | 'reactions' | 'memos' | 'members' | 'categories' | 'activity';

export interface AuthUser {
  id: string;
  email: string | null;
  name: string | null;
}

export interface ImportBundle {
  events: CalEvent[];
  comments: Array<Pick<Comment, 'id' | 'eventId' | 'authorName' | 'body' | 'createdAt'>>;
}

/** 데모(이 기기에만 저장)와 구글 시트 서버(둘이 함께)가 같은 모양으로 동작한다 */
export interface Repo {
  readonly mode: 'demo' | 'sheet';

  // 로그인
  currentUser(): Promise<AuthUser | null>;
  signInWithKakao(): Promise<void>;
  signOut(): Promise<void>;
  onAuthChange(cb: () => void): () => void;

  // 두 사람
  listMembers(): Promise<Member[]>;
  takenRoles(): Promise<Role[]>;
  join(role: Role, name: string): Promise<void>;
  savePrefs(prefs: MemberPrefs): Promise<void>;

  // 카테고리
  listCategories(): Promise<Category[]>;
  saveCategory(c: Category): Promise<Category>;
  /** 지우면서 그 카테고리 일정을 다른 카테고리로 옮긴다 */
  deleteCategory(id: string, moveTo: string | null): Promise<void>;

  // 일정
  listEvents(): Promise<CalEvent[]>;
  saveEvent(e: CalEvent): Promise<CalEvent>;
  deleteEvent(id: string): Promise<void>;
  importBundle(b: ImportBundle): Promise<{ events: number; comments: number; skipped: number }>;

  // 일정 방 대화
  listComments(eventId: string): Promise<Comment[]>;
  addComment(eventId: string, body: string): Promise<Comment>;
  deleteComment(id: string): Promise<void>;
  toggleReaction(commentId: string, emoji: string): Promise<void>;
  searchComments(q: string): Promise<Comment[]>;

  // 메모
  listMemos(): Promise<Memo[]>;
  saveMemo(m: Memo): Promise<Memo>;
  deleteMemo(id: string): Promise<void>;

  // 알림 탭 (최신순)
  listActivity(): Promise<Activity[]>;

  // 푸시 알림
  /** 브라우저 알림 구독, 또는 안드로이드 앱의 알림 주소(FCM 토큰) */
  savePushSubscription(sub: PushSubscriptionJSON | { fcmToken: string }): Promise<void>;
  /** 서버가 알려 준 알림 공개 키 (미리보기는 없음) */
  vapidPublicKey?(): string | null;
  /** 뒤에서 보낸 저장이 실패했을 때 */
  onError?(cb: (msg: string) => void): () => void;

  /** 상대가 바꾼 내용이 들어오면 알려 준다 */
  subscribe(cb: (table: Table) => void): () => void;
}
