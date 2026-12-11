import { useEffect, useRef, useState } from 'react';
import { StoreProvider, back, canGoBack, go, takePendingDate, useRoute, useStore } from './store';
import { CalendarView, openDaySheet, type CalCursor } from './components/CalendarView';
import { EventRoom } from './components/EventRoom';
import { EventEditor } from './components/EventEditor';
import { MemoView } from './components/MemoView';
import { DiaryView } from './components/DiaryView';
import { ActivityView } from './components/ActivityView';
import { SearchView } from './components/SearchView';
import { SettingsView } from './components/SettingsView';
import { JoinView, LoginView } from './components/AuthViews';
import { AccountDeleteView, takeAfterLogin } from './components/AccountDeleteView';
import { Icon, type IconName } from './components/ui';
import { parts, todayKST } from './lib/dates';
import { enablePush, registerServiceWorker } from './lib/push';
import { APK_URL, isNativeApp, minimizeApp, needsAppUpdate, onBackButton, onNotificationTap } from './lib/native';
import { closeTop, useBackClose } from './lib/backstack';
import { isDemo } from './lib/config';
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
        <p className="hint">부부 캘린더는 {browser}에서 열려요. 넘어가지 않으면 아래 버튼을 눌러 주세요.</p>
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
  const { phase, toast, ask, showToast } = useStore();
  const [inApp, setInApp] = useState(() => leaving || (!isDemo && waysOut().length > 0 && (() => {
    try {
      return sessionStorage.getItem('couple.left') !== 'stay';
    } catch {
      return false;
    }
  })()));
  const route = useRoute();
  const [cursor, setCursor] = useState<CalCursor>(() => {
    const t = todayKST();
    const p = parts(t);
    return { y: p.y, m: p.m, selected: t };
  });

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
    const today = todayKST();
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
    if (ready && isNativeApp()) void enablePush(repo).catch(() => undefined);
  }, [ready, repo]);

  // 웹 계정 삭제처럼 로그인하러 나갔다 온 화면이 있으면 그리로 돌아간다
  useEffect(() => {
    if (phase === 'loading' || phase === 'signed-out') return;
    const after = takeAfterLogin();
    if (after) go(after, true);
  }, [phase]);

  const deleting = route.parts[0] === 'account' && route.parts[1] === 'delete';
  let body: JSX.Element;
  if (inApp) body = <InAppNotice onStay={() => setInApp(false)} />;
  else if (phase === 'loading') body = <div className="loading">불러오는 중…</div>;
  else if (deleting) body = <AccountDeleteView />;
  else if (phase === 'signed-out') body = <LoginView />;
  else if (phase === 'joining') body = <JoinView />;
  else body = <Routes route={route} cursor={cursor} setCursor={setCursor} />;

  return (
    <div className="app">
      {body}
      {ask && (
        <div className="dialog-backdrop" onClick={() => ask.resolve(false)}>
          <div className="dialog" role="alertdialog" aria-modal="true" aria-label={ask.message} onClick={(e) => e.stopPropagation()}>
            <p>{ask.message}</p>
            <div className="dialog-actions">
              <button type="button" onClick={() => ask.resolve(false)}>
                취소
              </button>
              <button type="button" className={ask.danger ? 'destructive' : 'strong'} autoFocus onClick={() => ask.resolve(true)}>
                {ask.ok}
              </button>
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

type Tab = 'calendar' | 'diary' | 'activity' | 'memo';

const TABS: Array<{ id: Tab; path: string; label: string; icon: IconName }> = [
  { id: 'calendar', path: '/', label: '일정', icon: 'calendar' },
  { id: 'diary', path: '/diary', label: '일기', icon: 'album' },
  { id: 'activity', path: '/activity', label: '알림', icon: 'bell' },
  { id: 'memo', path: '/memo', label: '메모', icon: 'note' },
];

function Routes({ route, cursor, setCursor }: { route: ReturnType<typeof useRoute>; cursor: CalCursor; setCursor: (c: CalCursor) => void }) {
  const { unread } = useStore();
  const [first, second] = route.parts;

  // 일정을 열거나 새로 만든 뒤 돌아오면 달력도 그 날짜로 맞춰 둔다
  useEffect(() => {
    const d = route.query.get('d') ?? route.query.get('date') ?? (first === undefined ? takePendingDate() : null);
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
      if (d !== cursor.selected) {
        const p = parts(d);
        setCursor({ y: p.y, m: p.m, selected: d });
      }
      if (first === undefined) openDaySheet();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);

  // 다른 화면으로 가면 맨 위부터
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.path]);

  if (first === 'event' && second) return <EventRoom id={second} date={route.query.get('d')} />;
  if (first === 'edit' && second) return <EventEditor key={`edit-${second}`} id={second} query={route.query} />;
  if (first === 'new') return <EventEditor key={`new-${route.query.toString()}`} query={route.query} />;
  if (first === 'search') return <SearchView />;
  if (first === 'settings') return <SettingsView />;

  const tab: Tab = first === 'diary' || first === 'album' ? 'diary' : first === 'activity' ? 'activity' : first === 'memo' ? 'memo' : 'calendar';
  return (
    <>
      {tab === 'calendar' && <CalendarView cursor={cursor} setCursor={setCursor} />}
      {tab === 'diary' && <DiaryView openId={route.query.get('open')} />}
      {tab === 'activity' && <ActivityView />}
      {tab === 'memo' && <MemoView openId={route.query.get('open')} />}
      <nav className="tabbar" aria-label="탭">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.path, true)}>
            <span className="tab-icon">
              <Icon name={t.icon} size={25} weight={tab === t.id ? 2 : 1.7} />
              {t.id === 'activity' && unread > 0 && (
                <span className="badge-num" aria-label={`새 알림 ${unread}개`}>
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
