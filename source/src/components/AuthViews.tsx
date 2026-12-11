import { useEffect, useState } from 'react';
import { useStore } from '../store';
import type { Role } from '../lib/types';
import { Icon } from './ui';
import { APK_URL, isNativeApp } from '../lib/native';
import { isAndroid } from '../lib/device';

export function LoginView() {
  const { repo, showToast } = useStore();
  const [busy, setBusy] = useState(false);
  return (
    <div className="screen auth">
      <div className="auth-box">
        <div className="app-icon">
          <Icon name="calendar" size={40} weight={1.6} />
        </div>
        <h1>부부 캘린더</h1>
        <p className="hint">둘만 쓰는 캘린더예요. 처음 들어온 두 사람만 쓸 수 있어요.</p>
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
          카카오로 시작하기
        </button>
        <p className="hint legal-links">
          시작하면 <a href="./terms/">이용약관</a>과 <a href="./privacy/">개인정보처리방침</a>에 동의하는 것으로 봐요.
        </p>
        {isAndroid() && !isNativeApp() && (
          <a className="tint-btn wide" href={APK_URL}>
            안드로이드 앱 받기
          </a>
        )}
      </div>
    </div>
  );
}

export function JoinView() {
  const { repo, user, refreshAuth, showToast } = useStore();
  const [taken, setTaken] = useState<Role[] | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [name, setName] = useState(user?.name ?? '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    repo
      .takenRoles()
      .then((r) => {
        setTaken(r);
        const free = (['husband', 'wife'] as Role[]).filter((x) => !r.includes(x));
        if (free.length === 1) setRole(free[0]);
      })
      .catch((e) => showToast((e as Error).message));
  }, [repo, showToast]);

  if (taken && taken.length >= 2) {
    return (
      <div className="screen auth">
        <div className="auth-box">
          <h1>이미 두 사람이 쓰고 있어요</h1>
          <p className="hint">이 캘린더는 처음 들어온 두 사람만 쓸 수 있어요.</p>
          <button type="button" className="tint-btn wide" onClick={() => repo.signOut().then(refreshAuth)}>
            다른 계정으로 로그인
          </button>
        </div>
      </div>
    );
  }

  const join = async () => {
    if (!role) return;
    setBusy(true);
    try {
      await repo.join(role, name.trim() || (role === 'husband' ? '남편' : '아내'));
      await refreshAuth();
    } catch (e) {
      showToast((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="screen auth">
      <div className="auth-box">
        <h1>누구로 들어올까요?</h1>
        <p className="hint">알림에 이름을 보여 주고 누구 일정인지 나누는 데 써요. 한 번 고르면 바뀌지 않아요.</p>
        <div className="role-pick">
          {(['husband', 'wife'] as Role[]).map((r) => {
            const isTaken = taken?.includes(r) ?? false;
            return (
              <button type="button" key={r} className={`role ${role === r ? 'on' : ''}`} disabled={isTaken} aria-pressed={role === r} onClick={() => setRole(r)}>
                {r === 'husband' ? '남편' : '아내'}
                <small>{isTaken ? '이미 있어요' : ''}</small>
              </button>
            );
          })}
        </div>
        <input className="name-input" placeholder="이름 (알림에 보여요)" aria-label="이름" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="button" className="big-btn" disabled={!role || busy} onClick={join}>
          시작하기
        </button>
      </div>
    </div>
  );
}
