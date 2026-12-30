import { useState } from 'react';
import { go, useStore } from '../store';
import { Icon, type IconName } from './ui';
import { isNativeApp } from '../lib/native';
import { isAndroid } from '../lib/device';
import { downloadBackup } from '../lib/backup';
import { APP_DOWNLOAD_URL, BRAND_NAME, BRAND_TAGLINE, INVITE_LENGTH, LEGAL_PAGES_LIVE, PRIVACY_URL, TERMS_URL, clearPendingInvite, dayLabel, normalizeInvite, pendingInvite } from '../lib/brand';
import { givenName } from '../lib/names';

const FEATURES: Array<{ icon: IconName; title: string; sub: string }> = [
  { icon: 'calendar', title: '한눈에 보는 달력', sub: '일정과 할 일, 출근일을 한 달력에 모아요.' },
  { icon: 'robot', title: '미리 챙겨 주는 AI', sub: '다가오는 일정의 날씨와 준비물을 알아서 알려 줘요.' },
  { icon: 'album', title: '사진 일기', sub: '하루를 사진과 글로 남겨요.' },
];

/** 처음 화면: 무엇을 하는 서비스인지 세 줄로 보여 주고 카카오로 시작한다 */
export function LoginView() {
  const { repo, showToast } = useStore();
  const [busy, setBusy] = useState(false);
  // 초대 링크로 왔으면 코드를 적어 둔다(카카오 로그인 뒤에 채워 준다)
  const [invited] = useState(() => pendingInvite().length === INVITE_LENGTH);
  return (
    <div className="screen auth">
      <div className="auth-box welcome">
        <h1 className="brand">{BRAND_NAME}</h1>
        <p className="hint">{invited ? '함께 쓰자는 초대예요. 카카오로 로그인하면 같은 캘린더에 들어가요.' : BRAND_TAGLINE}</p>
        <ul className="features">
          {FEATURES.map((f) => (
            <li key={f.title}>
              <span className="feature-icon" aria-hidden="true">
                <Icon name={f.icon} size={18} />
              </span>
              <span>
                <b>{f.title}</b>
                <small>{f.sub}</small>
              </span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="kakao-btn"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            repo.signInWithKakao().catch((e) => {
              setBusy(false);
              showToast((e as Error).message);
            });
          }}
        >
          {busy ? '로그인하는 중…' : '카카오로 시작하기'}
        </button>
        {/* 카카오톡에서 크롬으로 넘어온 초대: 앱이 깔려 있으면 코드를 들고 앱으로 */}
        {invited && isAndroid() && !isNativeApp() && (
          <a className="tint-btn wide" href={`intent://calendar.vizney.com/invite/?invite=${pendingInvite()}#Intent;scheme=https;package=com.vizney.calendar;S.browser_fallback_url=${encodeURIComponent(APP_DOWNLOAD_URL)};end`}>
            앱으로 들어가기
          </a>
        )}
        {isAndroid() && !isNativeApp() && (
          <a className="tint-btn wide" href={APP_DOWNLOAD_URL}>
            안드로이드 앱 받기
          </a>
        )}
        <p className="fine">
          카카오에서는 닉네임만 받아요.
          {LEGAL_PAGES_LIVE && (
            <>
              {' '}
              시작하면 <a href={TERMS_URL}>이용약관</a>과 <a href={PRIVACY_URL}>개인정보처리방침</a>에 동의하는 것으로 봐요.
            </>
          )}
        </p>
      </div>
    </div>
  );
}

/**
 * 로그인했지만 아직 캘린더가 없을 때. 한 사람이 만들고, 다른 사람은 초대 코드로 들어온다.
 * 짝 해제 뒤 30일 안이면 위에 내려받기·되돌리기를 보여 준다.
 */
export function JoinView() {
  const { repo, user, refreshAuth, showToast } = useStore();
  // 초대 링크로 왔으면 코드를 채운 채로 '초대 코드로 들어가기'부터
  const [linked] = useState(() => pendingInvite());
  const [step, setStep] = useState<'choose' | 'join'>(linked ? 'join' : 'choose');
  // 카카오 이름이 '황예환'이면 '예환'부터 (서버도 같은 규칙)
  const [name, setName] = useState(() => givenName(user?.name));
  const [code, setCode] = useState(linked);
  const [busy, setBusy] = useState(false);
  const { ended, closed } = repo.coupleInfo();

  const act = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    try {
      await fn();
      await refreshAuth();
      after?.();
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const download = () => downloadBackup(repo);

  const nameInput = (
    <>
      <input className="name-input" placeholder="내 이름" aria-label="내 이름" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
      <p className="fine left">달력과 알림에 이 이름으로 보여요. 나중에 바꿀 수 있어요.</p>
    </>
  );

  if (closed) {
    return (
      <div className="screen auth">
        <div className="auth-box start">
          <h1>아직 준비하고 있어요</h1>
          <p className="hint">지금은 먼저 쓰고 있는 두 사람만 쓸 수 있어요. 다른 분들도 곧 쓸 수 있게 준비하고 있어요.</p>
          <button type="button" className="tint-btn wide" onClick={() => repo.signOut().then(refreshAuth)}>
            다른 카카오 계정으로
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="screen auth">
      <div className="auth-box start">
        {ended && (
          <div className="ended-card">
            <b>{ended.partnerRestored ? '상대방이 예전 캘린더를 되돌렸어요' : ended.byMe ? '연결을 해제했어요' : '상대방이 연결을 해제했어요'}</b>
            <p>
              {ended.partnerRestored
                ? '되돌리기를 누르면 바로 다시 함께 써요.'
                : `예전 캘린더의 일정·메모·일기는 ${dayLabel(ended.purgeAt) ? `${dayLabel(ended.purgeAt)}까지` : '30일 동안'} 보관했다가 모두 지워요. 그 전에 내려받${ended.restorable === false ? '을' : '거나 되돌릴'} 수 있어요.`}
            </p>
            <div className="ended-actions">
              <button type="button" className="tint-btn" disabled={busy} onClick={() => void act(download)}>
                내려받기
              </button>
              {ended.restorable !== false && (
                <button
                  type="button"
                  className="tint-btn bold"
                  disabled={busy}
                  onClick={() => {
                    let joined = false;
                    void act(
                      async () => {
                        joined = await repo.restoreCouple();
                      },
                      () => go(joined ? '/' : '/invite', true),
                    );
                  }}
                >
                  되돌리기
                </button>
              )}
            </div>
          </div>
        )}
        {step === 'choose' ? (
          <>
            <h1>어떻게 시작할까요?</h1>
            <p className="hint">처음이면 새 캘린더를 만들어 바로 써요. 누가 초대해 줬다면 받은 코드로 들어가요.</p>
            {nameInput}
            <button
              type="button"
              className="choice on"
              disabled={busy}
              onClick={() =>
                void act(
                  () => repo.createCouple(name.trim()),
                  // 혼자 바로 쓴다. 함께 쓸 사람은 원할 때 설정 → 함께 쓸 사람 초대하기
                  () => go('/', true),
                )
              }
            >
              <b>새 캘린더 만들기</b>
              <small>혼자 바로 시작해요. 같이 쓸 사람은 나중에 초대해도 돼요.</small>
            </button>
            <button type="button" className="choice" disabled={busy} onClick={() => setStep('join')}>
              <b>초대 코드로 들어가기</b>
              <small>초대받았다면 받은 코드 {INVITE_LENGTH}자리를 넣어요.</small>
            </button>
          </>
        ) : (
          <>
            <h1>초대 코드를 넣어 주세요</h1>
            <p className="hint">초대 메시지에 있는 {INVITE_LENGTH}자리 코드예요. 초대한 사람은 설정 → 함께 쓸 사람 초대하기에서 코드를 볼 수 있어요.</p>
            <input
              className="name-input code-input"
              placeholder="K7P2QX"
              aria-label="초대 코드"
              autoCapitalize="characters"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(normalizeInvite(e.target.value))}
            />
            {nameInput}
            <button type="button" className="big-btn" disabled={busy || code.length !== INVITE_LENGTH} onClick={() => void act(() => repo.joinCouple(code, name.trim()), () => (clearPendingInvite(), go('/', true)))}>
              {busy ? '들어가는 중…' : '들어가기'}
            </button>
            <button type="button" className="tint-btn wide" onClick={() => setStep('choose')}>
              뒤로
            </button>
          </>
        )}
        <button type="button" className="tint-btn wide" onClick={() => repo.signOut().then(refreshAuth)}>
          다른 카카오 계정으로
        </button>
      </div>
    </div>
  );
}
