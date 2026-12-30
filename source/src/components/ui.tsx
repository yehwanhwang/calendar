import { PhotoImg } from './DiaryView';
import { useId, type ReactNode } from 'react';
import { go } from '../store';
import { useBackClose } from '../lib/backstack';
import type { ColorName } from '../lib/types';

// SF Symbols 느낌의 선 아이콘
const paths = {
  left: <path d="M15 18l-6-6 6-6" />,
  right: <path d="M9 18l6-6-6-6" />,
  pin: (
    <>
      <path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  up: <path d="M6 15l6-6 6 6" />,
  down: <path d="M6 9l6 6 6-6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M20 20l-4.2-4.2" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  list: <path d="M5 7h14M5 12h14M5 17h14" />,
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  album: (
    <>
      <rect x="6.5" y="3.5" width="14" height="13" rx="2.5" />
      <path d="M17.5 20.5h-11a3 3 0 0 1-3-3v-9" />
      <circle cx="11.5" cy="8.5" r="1.5" />
      <path d="M20.5 14l-3.5-3.5-6 6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  bell: <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" />,
  note: (
    <>
      <rect x="4.5" y="3.5" width="15" height="17" rx="2.5" />
      <path d="M8 8.5h8M8 12.5h8M8 16.5h5" />
    </>
  ),
  compose: <path d="M12 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V12M17.5 3.5l3 3L12 15l-3.8.8L9 12z" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </>
  ),
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  drop: <path d="M12 3.5s-6 6.4-6 10.6a6 6 0 0 0 12 0c0-4.2-6-10.6-6-10.6z" />,
  photo: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
      <circle cx="9" cy="10" r="1.8" />
      <path d="M20.5 16l-5-5-8 8" />
    </>
  ),
  trash: <path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  repeat: <path d="M4 11V9a3 3 0 0 1 3-3h12l-3-3M20 13v2a3 3 0 0 1-3 3H5l3 3" />,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  checklist: <path d="M10 6.5h10M10 12h10M10 17.5h10M3.5 6.5l1.5 1.5 2.5-3M3.5 12l1.5 1.5 2.5-3M3.5 17.5l1.5 1.5 2.5-3" />,
  bubble: <path d="M12 4.5c4.7 0 8.5 3 8.5 6.8s-3.8 6.8-8.5 6.8c-.9 0-1.8-.1-2.6-.3L5 19.5l1.2-3.4c-1.7-1.3-2.7-3-2.7-4.8 0-3.8 3.8-6.8 8.5-6.8z" />,
  smile: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.5 14a4 4 0 0 0 7 0M9.5 9.5h0M14.5 9.5h0" />
    </>
  ),
  layers: <path d="M12 3.5l8.5 4.5-8.5 4.5L3.5 8zM3.5 12l8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5" />,
  more: <path d="M5.5 12h.01M12 12h.01M18.5 12h.01" strokeWidth={3.2} />,
  pencil: <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />,
  /** 일정 대화의 AI 참여자 프사 */
  /** 일정 대화의 PDF(앱 Ic.file 과 같은 모양) */
  file: <path d="M13.5 3.5H7A2.5 2.5 0 0 0 4.5 6v12A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5V9.5zM13.5 3.5v6h6M8.5 13.5h7M8.5 16.8h4.5" />,
  robot: <path d="M7 8.5h10a2.5 2.5 0 0 1 2.5 2.5v5.5A2.5 2.5 0 0 1 17 19H7a2.5 2.5 0 0 1-2.5-2.5V11A2.5 2.5 0 0 1 7 8.5zM12 8.5V5.5M12 3.6h.01M9.5 13v1M14.5 13v1M10 16.5h4M2.5 12.5v3M21.5 12.5v3" />,
  /** 자동 입력(AI 가 채워 주는 것) */
  sparkle: <path d="M10 4.5l1.6 4.4 4.4 1.6-4.4 1.6L10 16.5l-1.6-4.4L4 10.5l4.4-1.6zM17.5 14l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" />,
  clipboard: (
    <>
      <rect x="5.5" y="5" width="13" height="15.5" rx="2.5" />
      <path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1M9 11h6M9 15h4" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  download: <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22, filled = false, weight = 1.8 }: { name: IconName; size?: number; filled?: boolean; weight?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

/**
 * 아래 탭(넓은 화면은 왼쪽 메뉴) 아이콘. 앱 Icons.kt 의 tabCalendar·tabDiary·tabTalk·tabMemo 와 같은 모양.
 * body = 바깥 모양, full = 채울 때 쓰는 바깥 모양(없으면 body), inner = 채우면 뚫리는 선, spark = 같이 채우는 것, extra = 늘 선
 */
const TAB_SHAPES = {
  calendar: { body: 'M6 5h12a2.5 2.5 0 0 1 2.5 2.5v10A2.5 2.5 0 0 1 18 20H6a2.5 2.5 0 0 1-2.5-2.5v-10A2.5 2.5 0 0 1 6 5z', inner: 'M3.5 10h17', extra: 'M8 3v4M16 3v4' },
  /** 책등이 있는 공책 + 하트 */
  diary: { body: 'M7 3.5h10A2.5 2.5 0 0 1 19.5 6v12a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 18V6A2.5 2.5 0 0 1 7 3.5z', inner: 'M8.3 3.5v17M13.9 14.2l-2.3-2.3a1.45 1.45 0 0 1 2.3-1.75 1.45 1.45 0 0 1 2.3 1.75z' },
  /** 말풍선 + 반짝임: AI 와 나누는 대화. 오른쪽 위는 알림 숫자 자리라 반짝임은 왼쪽 위에 */
  activity: { body: 'M11.5 4.5H17A3.5 3.5 0 0 1 20.5 8v6a3.5 3.5 0 0 1-3.5 3.5h-.5v3.2l-4-3.2H8A3.5 3.5 0 0 1 4.5 14v-1.5', full: 'M12.7 4.5H17A3.5 3.5 0 0 1 20.5 8v6a3.5 3.5 0 0 1-3.5 3.5h-.5v3.2l-4-3.2H8A3.5 3.5 0 0 1 4.5 14v-.7C9 12.7 12.7 9 12.7 4.5z', spark: 'M5.7 2.8l1 2.4 2.4 1-2.4 1-1 2.4-1-2.4-2.4-1 2.4-1z' },
  /** 모서리를 접은 쪽지 */
  memo: { body: 'M6 4h12a2.5 2.5 0 0 1 2.5 2.5V14l-6 6H6a2.5 2.5 0 0 1-2.5-2.5v-11A2.5 2.5 0 0 1 6 4z', inner: 'M20 14h-3a2.5 2.5 0 0 0-2.5 2.5v3M8 9h8M8 13h3.5' },
} satisfies Record<string, TabShape>;

interface TabShape { body: string; full?: string; inner?: string; spark?: string; extra?: string }

export function TabIcon({ tab, on, size = 26 }: { tab: keyof typeof TAB_SHAPES; on: boolean; size?: number }) {
  const s: TabShape = TAB_SHAPES[tab];
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {/* 선은 한 줄기로 그린다(따로 그리면 반투명 회색이 겹치는 곳만 진해진다) */}
      {!on && <path d={[s.body, s.inner, s.spark, s.extra].filter(Boolean).join('')} />}
      {on && s.inner && (
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
          <rect width="24" height="24" fill="#fff" stroke="none" />
          <path d={s.inner} stroke="#000" strokeWidth={1.6} />
        </mask>
      )}
      {on && <path d={s.full ?? s.body} fill="currentColor" mask={s.inner ? `url(#${id})` : undefined} />}
      {on && s.spark && <path d={s.spark} fill="currentColor" />}
      {on && s.extra && <path d={s.extra} />}
    </svg>
  );
}

/** 위 막대: 왼쪽·가운데 제목·오른쪽 */
export function Nav({ left, title, right, line = false }: { left?: ReactNode; title?: ReactNode; right?: ReactNode; line?: boolean }) {
  return (
    <header className={`nav ${line ? 'line' : ''}`}>
      <div className="nav-side">{left}</div>
      <div className="nav-title">{title}</div>
      <div className="nav-side nav-right">{right}</div>
    </header>
  );
}

export function TintButton({ children, onClick, bold = false, disabled = false, danger = false, label }: { children: ReactNode; onClick: () => void; bold?: boolean; disabled?: boolean; danger?: boolean; label?: string }) {
  return (
    <button type="button" className={`tint-btn ${bold ? 'bold' : ''} ${danger ? 'danger' : ''}`} onClick={onClick} disabled={disabled} aria-label={label}>
      {children}
    </button>
  );
}

export function IconBtn({ icon, label, onClick, plain = false, badge }: { icon: IconName; label: string; onClick: () => void; plain?: boolean; badge?: number }) {
  return (
    <button type="button" className={`icon-btn ${plain ? 'plain' : ''}`} aria-label={label} onClick={onClick}>
      <Icon name={icon} />
      {badge ? <span className="badge-num">{badge > 99 ? '99+' : badge}</span> : null}
    </button>
  );
}

/** 뒤로 가기: 꺾쇠 + 글자 */
export function BackButton({ label = '뒤로', onClick }: { label?: string; onClick: () => void }) {
  return (
    <button type="button" className="tint-btn back" onClick={onClick}>
      <Icon name="left" size={24} weight={2.2} />
      <span>{label}</span>
    </button>
  );
}

/** 탭 화면 오른쪽 위 끝에 늘 같은 자리 */
export function SettingsButton() {
  return <IconBtn icon="gear" label="설정" onClick={() => go('/settings')} />;
}

/** 아래에서 올라오는 창 (애플 시트처럼 위에 취소·완료) */
export function Sheet({
  title,
  onClose,
  left,
  right,
  children,
}: {
  title: string;
  onClose: () => void;
  left?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
}) {
  useBackClose(true, onClose);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <Nav left={left ?? <TintButton onClick={onClose}>닫기</TintButton>} title={title} right={right} />
        {children}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: string; disabled?: boolean }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.disabled}
          className={value === o.value ? 'on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <input type="checkbox" role="switch" className="switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />;
}

export function Dot({ color, small = false }: { color: ColorName; small?: boolean }) {
  return <span className={`dot c-${color} ${small ? 'small' : ''}`} aria-hidden="true" />;
}

/** 사람 동그라미: 나는 검정 원, 상대는 테두리 (흑백) */
export function Avatar({ mine, name, photo }: { mine: boolean; name: string; photo?: { f: string; t: string } | null }) {
  return (
    <span className={`avatar ${mine ? 'mine' : ''}`} aria-hidden="true">
      {photo ? <PhotoImg photo={{ ...photo, w: 1, h: 1 }} eager alt="" /> : name.slice(0, 1) || '?'}
    </span>
  );
}

/** 칸 어디를 눌러도 날짜·시간 고르는 창이 뜨게 (지원하는 브라우저에서) */
export function openPicker(e: { currentTarget: HTMLInputElement }) {
  try {
    e.currentTarget.showPicker?.();
  } catch {
    /* 이미 열려 있거나 지원하지 않으면 그냥 둔다 */
  }
}
