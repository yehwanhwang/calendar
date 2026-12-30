import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StoreProvider, back, canGoBack, go, takePendingDate, useRoute, useStore } from './store';
import { CalendarView, openDaySheet, type CalCursor } from './components/CalendarView';
import { EventRoom } from './components/EventRoom';
import { EventEditor } from './components/EventEditor';
import { MemoView } from './components/MemoView';
import { DiaryView } from './components/DiaryView';
import { ActivityView } from './components/ActivityView';
import { SearchView } from './components/SearchView';
import { InviteView } from './components/InviteView';
import { JoinOtherView } from './components/JoinOtherView';
import { AnniversaryView } from './components/AnniversaryView';
import { FreeTimeView } from './components/FreeTimeView';
import { SettingsView } from './components/SettingsView';
import { JoinView, LoginView } from './components/AuthViews';
import { Avatar, Icon, TabIcon, type IconName } from './components/ui';
import { parts, todayLocal } from './lib/dates';
import { enablePush, pushState, registerServiceWorker } from './lib/push';
import { APK_URL, isNativeApp, minimizeApp, needsAppUpdate, onBackButton, onNotificationTap } from './lib/native';
import { closeTop, useBackClose } from './lib/backstack';
import { isDemo } from './lib/config';
import { useToday } from './lib/useToday';
import { useWide } from './lib/wide';
import { BRAND_NAME, INVITE_LENGTH, pendingInvite } from './lib/brand';
import { isAndroid, leaveInApp, openWays, stayInApp, waysOut } from './lib/device';

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}

/** 카카오톡 안 화면에서 열리면 크롬(아이폰은 사파리)으로 넘긴다 */
function InAppNotice({ onStay }: { onStay: () => void }) {
  const browser = isAndroid() ? '크롬' : '사파리';
  return (
    <div className="screen auth">
      <div className="auth-box">
        <h1>{browser}에서 열어요</h1>
        <p className="hint">카카오톡 안에서는 로그인과 알림이 잘 안 돼요. {browser}에서 열어 주세요. 넘어가지 않으면 아래 버튼을 눌러 주세요.</p>
        <button type="button" className="big-btn" onClick={() => openWays()}>
          {browser}에서 열기
        </button>
        <button
          type="button"
          className="tint-btn wide"
          onClick={() => {
            stayInApp();
            onStay();
          }}
        >
          여기서 계속하기
        </button>
      </div>
    </div>
  );
}

const leaving = !isDemo && leaveInApp();

function Shell() {
  const { phase, toast, moved, undoMove, ask, showToast } = useStore();
  const [inApp, setInApp] = useState(() => leaving || (!isDemo && waysOut().length > 0 && (() => {
    try {
      return sessionStorage.getItem('couple.left') !== 'stay';
    } catch {
      return false;
    }
  })()));
  const route = useRoute();
  const [cursor, setCursor] = useState<CalCursor>(() => {
    const t = todayLocal();
    const p = parts(t);
    return { y: p.y, m: p.m, selected: t };
  });

  // 자정이 지나면 달력도 새 오늘로(다른 날을 보고 있으면 그대로)
  const today = useToday();
  const lastToday = useRef(today);
  useEffect(() => {
    const was = lastToday.current;
    lastToday.current = today;
    if (was !== today) setCursor((c) => (c.selected === was ? { ...c, ...{ y: parts(today).y, m: parts(today).m }, selected: today } : c));
  }, [today]);

  useEffect(() => {
    void registerServiceWorker();
    // 앱: 알림을 눌러 열리면 그 일정으로
    if (isNativeApp()) void onNotificationTap((path) => go(path));
  }, []);

  // 앱: 뒤로 버튼은 열린 창 → 앞 화면 → 달력 순서로 되돌리고, 달력에서는 두 번 눌러야 나간다
  const lastBack = useRef(0);
  const toastRef = useRef(showToast);
  toastRef.current = showToast;
  useEffect(() => {
    void onBackButton(() => {
      if (closeTop()) return;
      const path = window.location.hash.replace(/^#/, '').split('?')[0] || '/';
      if (canGoBack()) return back('/');
      if (path !== '/') return go('/', true);
      const now = Date.now();
      if (now - lastBack.current < 2000) {
        lastBack.current = 0;
        void minimizeApp();
      } else {
        lastBack.current = now;
        toastRef.current('한 번 더 누르면 나가요');
      }
    });
  }, []);

  useBackClose(Boolean(ask), () => ask?.resolve(false));

  // 옛 앱(뒤로 버튼을 누르면 어느 화면에서든 앱이 꺼짐)이면 하루 한 번 새 버전을 권한다
  const { confirm } = useStore();
  const signedIn = phase === 'ready';
  useEffect(() => {
    if (!signedIn || !needsAppUpdate()) return;
    const key = 'app-update-asked';
    const today = todayLocal();
    try {
      if (localStorage.getItem(key) === today) return;
      localStorage.setItem(key, today);
    } catch {
      /* 저장이 안 돼도 묻기만 한다 */
    }
    const t = window.setTimeout(() => {
      void confirm('앱 새 버전이 나왔어요. 받아서 설치하면 뒤로 버튼이 앱을 끄지 않고 앞 화면으로 돌아가요.', '받기', false).then((ok) => {
        if (ok) window.location.href = APK_URL;
      });
    }, 800);
    return () => window.clearTimeout(t);
  }, [signedIn, confirm]);

  // 앱: 로그인해 들어오면 알림을 알아서 켠다 (처음 한 번은 안드로이드가 허용할지 묻는다)
  const { repo } = useStore();
  const ready = phase !== 'loading' && phase !== 'signed-out' && phase !== 'joining';
  useEffect(() => {
    // 웹: 전에 허용한 브라우저면 다시 로그인했을 때 알림 주소를 새로 넣는다(로그아웃할 때 끊었다)
    if (ready && (isNativeApp() || pushState() === 'on')) void enablePush(repo).catch(() => undefined);
  }, [ready, repo]);

  // 이미 캘린더를 쓰는 사람이 초대 링크를 열었으면 들어갈지 묻는 화면으로
  useEffect(() => {
    if (phase !== 'ready' || !repo.coupleInfo().multi) return;
    if (pendingInvite().length === INVITE_LENGTH) go('/join', true);
  }, [phase, repo]);

  const wide = useWide();
  let body: JSX.Element;
  const inRoutes = !inApp && phase !== 'loading' && phase !== 'signed-out' && phase !== 'joining';
  if (inApp) body = <InAppNotice onStay={() => setInApp(false)} />;
  else if (phase === 'loading') body = <div className="loading">불러오는 중…</div>;
  else if (phase === 'signed-out') body = <LoginView />;
  else if (phase === 'joining') body = <JoinView />;
  else body = <Routes route={route} cursor={cursor} setCursor={setCursor} wide={wide} />;

  return (
    <div className={`app ${wide && inRoutes ? 'is-wide' : ''}`}>
      {body}
      {ask && (
        <div className="dialog-backdrop" onClick={() => ask.resolve(false)}>
          <div className="dialog" role="alertdialog" aria-modal="true" aria-label={ask.message} onClick={(e) => e.stopPropagation()}>
            <p>{ask.message}</p>
            <div className={`dialog-actions ${ask.choices ? 'stack' : ''}`}>
              {ask.choices?.map((c, i) => (
                <button key={c.id} type="button" className={c.danger ? 'destructive' : ''} autoFocus={i === 0} onClick={() => ask.resolve(c.id)}>
                  {c.label}
                </button>
              ))}
              <button type="button" onClick={() => ask.resolve(false)}>
                취소
              </button>
              {!ask.choices && <button type="button" className={ask.danger ? 'destructive' : 'strong'} autoFocus onClick={() => ask.resolve(true)}>
                {ask.ok}
              </button>}
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div className={`toast ${moved ? 'has-act' : ''}`} role="status">
          {toast}
          {moved && (
            <button type="button" className="toast-act" onClick={() => void undoMove(moved).catch((err) => showToast((err as Error).message))}>
              되돌리기
            </button>
          )}
        </div>
      )}
    </div>
  );
}

type Tab = 'calendar' | 'diary' | 'activity' | 'memo';

const TABS: Array<{ id: Tab; path: string; label: string }> = [
  { id: 'calendar', path: '/', label: '일정' },
  { id: 'diary', path: '/diary', label: '일기' },
  { id: 'activity', path: '/activity', label: '대화' },
  { id: 'memo', path: '/memo', label: '메모' },
];
/** 알림 탭은 혼자 쓸 때도 있다(2026-12-18 사용자: AI 브리핑·AI 가 남긴 말이 쌓이는 곳) */
const useTabs = () => TABS;

function Routes({ route, cursor, setCursor, wide }: { route: ReturnType<typeof useRoute>; cursor: CalCursor; setCursor: (c: CalCursor) => void; wide: boolean }) {
  const { unread, calTabs } = useStore();
  const tabs = useTabs();
  const [first, second] = route.parts;

  // 일정을 열거나 새로 만든 뒤 돌아오면 달력도 그 날짜로 맞춰 둔다
  useEffect(() => {
    const q = route.query.get('d') ?? route.query.get('date');
    const d = q ?? (first === undefined ? takePendingDate() : null);
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
      // 기본 달력(일정 달력과 똑같이 쓰는 탭)에서 일정을 열거나 만들고 돌아오면 그 탭 그대로
      const keep = (first !== undefined || !q) && calTabs.some((t) => t.kind === 'events' && t.id === cursor.tab) ? (cursor.tab ?? '') : '';
      // 대화 탭의 AI 가 넣은 날을 누르면 그 탭 달력으로(tab), 그 밖에는 일정 달력으로 돌아온다
      const tab = (first === undefined && route.query.get('tab')) || keep;
      if (d !== cursor.selected || tab !== (cursor.tab ?? '')) {
        const p = parts(d);
        setCursor({ y: p.y, m: p.m, selected: d, tab });
      }
      if (first === undefined && (!tab || tab === keep)) openDaySheet();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);

  // 다른 화면으로 가면 맨 위부터
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.path]);

  if (wide) return <WideRoutes route={route} cursor={cursor} setCursor={setCursor} />;

  if (first === 'event' && second) return <EventRoom id={second} date={route.query.get('d')} />;
  if (first === 'edit' && second) return <EventEditor key={`edit-${second}`} id={second} query={route.query} />;
  if (first === 'new') return <EventEditor key={`new-${route.query.toString()}`} query={route.query} />;
  if (first === 'search') return <SearchView />;
  if (first === 'settings') return <SettingsView />;
  if (first === 'invite') return <InviteView />;
  if (first === 'join') return <JoinOtherView />;
  if (first === 'free') return <FreeTimeView />;
  if (first === 'anniversary') return <AnniversaryView id={route.query.get('e') ?? ''} date={route.query.get('d')} />;

  const tab: Tab = first === 'diary' || first === 'album' ? 'diary' : first === 'activity' ? 'activity' : first === 'memo' ? 'memo' : 'calendar';
  return (
    <>
      {tab === 'calendar' && <CalendarView cursor={cursor} setCursor={setCursor} />}
      {tab === 'diary' && <DiaryView openId={route.query.get('open')} />}
      {tab === 'activity' && <ActivityView />}
      {tab === 'memo' && <MemoView openId={route.query.get('open')} />}
      <nav className="tabbar" aria-label="탭">
        {tabs.map((t) => (
          <button key={t.id} type="button" className={tab === t.id ? 'on' : ''} aria-label={t.id === 'activity' && unread > 0 ? `${t.label}, 새 알림 ${unread}개` : t.label} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.path, true)}>
            <span className="tab-icon">
              <TabIcon tab={t.id} on={tab === t.id} />
              {t.id === 'activity' && unread > 0 && (
                <span className="badge-num">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </span>
          </button>
        ))}
      </nav>
    </>
  );
}

/**
 * 넓은 화면(컴퓨터 브라우저): 왼쪽 메뉴 + 가운데.
 * 일정 탭은 큰 달력 + 오른쪽 패널(그날 목록 → 일정 방·편집), 나머지 탭은 가운데 넓은 칸.
 */
function WideRoutes({ route, cursor, setCursor }: { route: ReturnType<typeof useRoute>; cursor: CalCursor; setCursor: (c: CalCursor) => void }) {
  const [first, second] = route.parts;
  const roomOpen = first === 'event' && Boolean(second);
  // Esc 로 오른쪽 일정 방을 닫고 그날 목록으로 (편집 중에는 쓰던 내용이 날아가지 않게 닫지 않는다)
  useBackClose(roomOpen, () => back('/'));

  let panel: ReactNode = null;
  let page: ReactNode = null;
  if (first === 'event' && second) panel = <EventRoom key={second} id={second} date={route.query.get('d')} />;
  else if (first === 'edit' && second) panel = <EventEditor key={`edit-${second}`} id={second} query={route.query} />;
  else if (first === 'new') panel = <EventEditor key={`new-${route.query.toString()}`} query={route.query} />;
  else if (first === 'search') page = <SearchView />;
  else if (first === 'settings') page = <SettingsView />;
  else if (first === 'invite') page = <InviteView />;
  else if (first === 'join') page = <JoinOtherView />;
  else if (first === 'free') page = <FreeTimeView />;
  else if (first === 'anniversary') page = <AnniversaryView id={route.query.get('e') ?? ''} date={route.query.get('d')} />;
  else if (first === 'diary' || first === 'album') page = <DiaryView openId={route.query.get('open')} />;
  else if (first === 'activity') page = <ActivityView />;
  else if (first === 'memo') page = <MemoView openId={route.query.get('open')} />;

  const active = page === null ? '/' : first === 'album' ? '/diary' : `/${first}`;
  return (
    <div className="wide">
      <WideNav active={active} onNew={() => go(`/new?date=${cursor.selected}`)} />
      {page === null ? <CalendarView cursor={cursor} setCursor={setCursor} wide panel={panel} /> : <main className="wide-page">{page}</main>}
    </div>
  );
}

const SIDE_LINKS: Array<{ path: string; label: string; icon: IconName }> = [
  { path: '/search', label: '검색', icon: 'search' },
  { path: '/settings', label: '설정', icon: 'gear' },
];

/** 넓은 화면 왼쪽 메뉴: 서비스 이름 · 새 일정 · 탭 네 개 · 아래에 검색·설정·두 사람 */
function WideNav({ active, onNew }: { active: string; onNew: () => void }) {
  const { unread, me, partner } = useStore();
  const tabs = useTabs();
  const item = (path: string, label: string, icon: (on: boolean) => ReactNode, badge = 0): ReactNode => {
    const on = active === path;
    return (
      <button key={path} type="button" className={`wnav-item ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined} title={label} onClick={() => go(path, true)}>
        <span className="tab-icon">
          {icon(on)}
          {badge > 0 && (
            <span className="badge-num" aria-label={`새 알림 ${badge}개`}>
              {badge > 99 ? '99+' : badge}
            </span>
          )}
        </span>
        <span className="wnav-label">{label}</span>
      </button>
    );
  };
  const names = [me?.name, partner?.name].filter(Boolean).join(' · ');
  return (
    <nav className="wnav" aria-label="메뉴">
      <div className="wnav-brand">{BRAND_NAME}</div>
      <button type="button" className="wnav-new" title="새 일정" onClick={onNew}>
        <Icon name="plus" size={18} weight={2.2} />
        <span className="wnav-label">새 일정</span>
      </button>
      {tabs.map((t) => item(t.path, t.label, (on) => <TabIcon tab={t.id} on={on} size={23} />, t.id === 'activity' ? unread : 0))}
      <span className="wnav-space" />
      {SIDE_LINKS.map((l) => item(l.path, l.label, (on) => <Icon name={l.icon} size={22} weight={on ? 2 : 1.7} />))}
      {names && (
        <div className="wnav-who" title={names}>
          {me && <Avatar mine name={me.name} />}
          {partner && <Avatar mine={false} name={partner.name} />}
          <span className="wnav-label">{names}</span>
        </div>
      )}
    </nav>
  );
}
