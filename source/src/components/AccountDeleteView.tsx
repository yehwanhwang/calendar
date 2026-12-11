import { useState } from 'react';
import { useStore } from '../store';

/** 로그인 뒤 돌아올 화면. 카카오 로그인은 사이트 첫 주소로 돌아오므로 여기에 적어 둔다. */
export const AFTER_LOGIN_KEY = 'couple.after-login';

export function rememberAfterLogin(path: string) {
  try {
    localStorage.setItem(AFTER_LOGIN_KEY, path);
  } catch {
    /* 저장이 안 되면 로그인 뒤 첫 화면으로 */
  }
}

export function takeAfterLogin(): string | null {
  try {
    const p = localStorage.getItem(AFTER_LOGIN_KEY);
    localStorage.removeItem(AFTER_LOGIN_KEY);
    return p && p.startsWith('/') ? p : null;
  } catch {
    return null;
  }
}

/**
 * 웹 계정 삭제(/#/account/delete). 플레이 스토어 정책상 앱을 다시 깔지 않고도 지울 수 있어야 한다.
 * 로그인 전, 짝 연결 전에도 열린다.
 */
export function AccountDeleteView() {
  const { repo, phase, user, confirm, showToast } = useStore();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <div className="screen auth">
        <div className="auth-box">
          <h1>계정을 삭제했어요</h1>
          <p className="hint">그동안 함께해 주셔서 고마워요. 카카오 연결도 끊었어요. 짝이 있었다면 짝은 30일 동안 데이터를 내보낼 수 있고, 그 뒤 모두 영구 삭제돼요.</p>
          <a className="tint-btn wide" href="./delete-account/">
            삭제 안내 다시 보기
          </a>
        </div>
      </div>
    );
  }

  const signedOut = phase === 'signed-out';
  return (
    <div className="screen auth">
      <div className="auth-box">
        <h1>계정 삭제</h1>
        <div className="hint delete-notes">
          <p>삭제하면 이렇게 돼요.</p>
          <ul>
            <li>내 회원 정보·로그인·알림 정보는 바로 지워지고, 카카오 연결도 끊어져요.</li>
            <li>짝이 있으면 커플이 끝나요. 짝은 30일 동안 데이터를 내보낼 수 있고, 그 뒤 일정·일기·사진까지 모두 영구 삭제돼요.</li>
            <li>짝이 없으면 바로 모두 영구 삭제돼요. 되돌릴 수 없어요.</li>
          </ul>
        </div>
        {signedOut ? (
          <>
            <p className="hint">먼저 앱에서 쓰던 카카오 계정으로 로그인해 주세요.</p>
            <button
              type="button"
              className="kakao-btn"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                rememberAfterLogin('/account/delete');
                repo.signInWithKakao().catch((e) => {
                  setBusy(false);
                  showToast((e as Error).message);
                });
              }}
            >
              카카오로 로그인
            </button>
          </>
        ) : (
          <>
            {user?.name && <p className="hint">{user.name}님 계정을 삭제해요.</p>}
            <button
              type="button"
              className="big-btn danger"
              disabled={busy}
              onClick={async () => {
                const ok = await confirm('정말 계정을 삭제할까요? 되돌릴 수 없어요.', '삭제', true);
                if (!ok) return;
                setBusy(true);
                try {
                  await repo.deleteAccount();
                  setDone(true);
                } catch (e) {
                  showToast((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? '삭제하는 중…' : '계정 삭제'}
            </button>
          </>
        )}
        <a className="tint-btn wide" href="./#/">
          취소
        </a>
        <p className="hint legal-links">
          <a href="./privacy/">개인정보처리방침</a> · <a href="./delete-account/">삭제 안내</a>
        </p>
      </div>
    </div>
  );
}
