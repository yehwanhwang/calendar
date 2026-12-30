import type { PdfFile } from './pdfFile';
import type { VideoFile } from './videoFile';
import type { Activity, CalEvent, Category, Comment, CoupleInfo, DiaryPhoto, DiaryPost, Member, MemberPrefs, Memo, TrashItem } from './types';

export type Table = 'events' | 'comments' | 'reactions' | 'memos' | 'members' | 'categories' | 'activity' | 'diary';

export interface AuthUser {
  id: string;
  email: string | null;
  name: string | null;
}

/** 데모(이 기기에만 저장)와 서버(두 사람이 함께)가 같은 모양으로 동작한다 */
export interface Repo {
  readonly mode: 'demo' | 'sheet';

  // 로그인
  currentUser(): Promise<AuthUser | null>;
  signInWithKakao(): Promise<void>;
  signOut(): Promise<void>;
  onAuthChange(cb: () => void): () => void;

  // 두 사람
  listMembers(): Promise<Member[]>;
  /** 초대 코드·짝 해제 정보 (마지막으로 서버에 물어본 것) */
  coupleInfo(): CoupleInfo;
  /** 새 캘린더를 만들고 나를 첫 사람으로 */
  createCouple(name: string): Promise<void>;
  /** 짝에게 받은 초대 코드로 들어가기 */
  /** solo: 이미 혼자 쓰던 캘린더가 있을 때 그 일정·메모·일기를 가져갈지(bring) 두고 갈지(leave) */
  joinCouple(code: string, name: string, solo?: 'bring' | 'leave'): Promise<void>;
  /** 아직 서버에 보내지 못한 저장 수(인터넷이 끊겼을 때) */
  unsent?(): number;
  /** 새 초대 코드 받기 (예전 코드는 끝난다) */
  newInviteCode(): Promise<CoupleInfo>;
  /** 짝 연결 해제: 두 사람 모두 나가고 30일 동안 내려받기·되돌리기 */
  leaveCouple(): Promise<void>;
  /** 되돌리기. 짝이 먼저 되돌려 바로 함께가 됐으면 true */
  restoreCouple(): Promise<boolean>;
  exportData(): Promise<unknown>;
  /** 계정 삭제: 내 정보·세션을 지우고 카카오 연결을 끊는다 */
  deleteAccount(): Promise<void>;
  savePrefs(prefs: MemberPrefs): Promise<void>;
  /** 탭 달력·스티커처럼 상대 줄까지 고치는 것: 화면이 셈한 바뀐 줄(changed)을 사본에 먼저 넣고 서버 함수 fn 을 부른다 */
  editMembers(fn: string, p: Record<string, unknown>, changed: Member[]): Promise<void>;
  /** 부르는 이름(애칭) 바꾸기. 짝 화면·알림·내 이름 카테고리에 그대로 보인다. */
  saveName(name: string): Promise<void>;

  // 카테고리
  listCategories(): Promise<Category[]>;
  saveCategory(c: Category): Promise<Category>;
  /** 지우면서 그 카테고리 일정을 다른 카테고리로 옮긴다 */
  deleteCategory(id: string, moveTo: string | null): Promise<void>;

  // 일정
  listEvents(): Promise<CalEvent[]>;
  /** base = 고치기 시작한 때의 모습(그사이 상대가 바꾼 것을 살린다). 안 주면 지금 사본, 새 일정이면 null */
  saveEvent(e: CalEvent, base?: CalEvent | null): Promise<CalEvent>;
  deleteEvent(id: string): Promise<void>;

  // 일정 방 대화
  listComments(eventId: string): Promise<Comment[]>;
  addComment(eventId: string, body: string, photos?: DiaryPhoto[], file?: PdfFile, video?: VideoFile): Promise<Comment>;
  deleteComment(id: string): Promise<void>;
  toggleReaction(commentId: string, emoji: string): Promise<void>;
  searchComments(q: string): Promise<Comment[]>;

  // 메모
  listMemos(): Promise<Memo[]>;
  saveMemo(m: Memo, base?: Memo | null): Promise<Memo>;
  deleteMemo(id: string): Promise<void>;

  // 사진 일기
  listDiary(): Promise<DiaryPost[]>;
  /** 사진 한 장(큰 것·작은 것)을 올리고 파일 id 를 받는다. 글 저장 전에 먼저 올린다. */
  uploadPhoto(full: Blob, thumb: Blob, date: string): Promise<Pick<DiaryPhoto, 'f' | 't'>>;
  /** 곧 사진을 고를 것 같을 때: 서울 올리기 주소를 미리 받아 둔다 */
  warmUploads(): void;
  /** 올려 두고 안 쓰게 된 사진(일기 쓰다 뺀 것)을 치운다 */
  dropPhotos(ids: string[]): Promise<void>;
  /** 사진을 화면에 띄울 주소(blob:). 이 기기에 한 번 받아 두면 다시 받지 않는다. */
  photoUrl(fileId: string): Promise<string>;
  /** 일정 대화의 PDF: 먼저 올린 뒤 addComment 의 file 로 붙인다 */
  uploadPdf(file: File): Promise<PdfFile>;
  /** 대화에 붙은 PDF 를 받는다 */
  pdfBlob(fileId: string): Promise<Blob>;
  /** 일정 대화의 동영상을 나눠 올린다. onProgress 는 0~1. 올린 뒤 첫 장면 사진과 함께 addComment 의 video 로 붙인다 */
  uploadVideo(file: Blob, onProgress: (done: number) => void): Promise<Omit<VideoFile, 'ms'>>;
  /** 재생할 주소(몇 시간 뒤 만료). save 에 이름을 주면 내려받는 주소 */
  videoUrl(fileId: string, save?: string): Promise<string>;
  saveDiary(p: DiaryPost): Promise<DiaryPost>;
  deleteDiary(id: string): Promise<void>;
  likeDiary(id: string): Promise<void>;
  commentDiary(id: string, body: string): Promise<void>;
  deleteDiaryComment(id: string, commentId: string): Promise<void>;

  // 휴지통 (지운 일정·메모·일기를 30일 모아 둔다)
  listTrash(): Promise<TrashItem[]>;
  /** 되살리기: 지울 때 모습 그대로 돌아온다 */
  restoreTrash(id: string): Promise<void>;
  /** 영구 삭제(사진까지) */
  purgeTrash(id: string): Promise<void>;

  // AI (server/features/ 의 함수: setAiConsent, aiStatus, parseEventDraft …)
  ai<T>(fn: string, p?: Record<string, unknown>): Promise<T>;

  // 알림 탭 (최신순)
  listActivity(): Promise<Activity[]>;

  // 푸시 알림
  /** 브라우저 알림 구독, 또는 안드로이드 앱의 알림 주소(FCM 토큰) */
  savePushSubscription(sub: PushSubscriptionJSON | { fcmToken: string }): Promise<void>;
  /** 서버가 알려 준 알림 공개 키 (미리보기는 없음) */
  vapidPublicKey?(): string | null;
  /** 뒤에서 보낸 저장이 실패했을 때 */
  onError?(cb: (msg: string) => void): () => void;

  /** 서버에서 바뀐 것을 지금 받아 온다 (짝이 들어오기를 기다리는 화면에서) */
  refresh?(): Promise<void>;

  /** 상대가 바꾼 내용이 들어오면 알려 준다 */
  subscribe(cb: (table: Table) => void): () => void;
}
