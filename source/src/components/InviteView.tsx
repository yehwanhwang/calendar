import { useEffect, useState } from 'react';
import { back, go, useStore } from '../store';
import { BackButton, Nav } from './ui';
import { dayLabel, inviteMessage, partnerCall } from '../lib/brand';
import type { CoupleInfo } from '../lib/types';

/** 짝 초대: 코드를 크게 보여 주고 보내거나 복사한다. 캘린더를 막 만들었을 때, 그리고 설정의 '짝 초대하기'에서 연다. */
export function InviteView() {
  const { repo, me, partner, showToast, confirm } = useStore();
  const [info, setInfo] = useState<CoupleInfo>(() => repo.coupleInfo());
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchCode = async () => {
    setBusy(true);
    try {
      setInfo(await repo.newInviteCode());
      setFailed(null);
    } catch (e) {
      setFailed((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // 짝이 지금 들어와 있는지: 서버가 알려 주면 그 값, 모르면 짝 줄이 있는지로 본다.
  // (되돌린 캘린더에는 아직 돌아오지 않은 짝의 줄이 남아 있다)
  const waiting = !(info.full ?? !!partner);

  useEffect(() => {
    if (waiting && !info.inviteCode) void fetchCode();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 짝이 들어오면 바로 알 수 있게, 기다리는 동안은 자주 물어본다
  useEffect(() => {
    if (!waiting) return;
    let alive = true;
    const ask = async () => {
      await repo.refresh?.();
      if (!alive) return;
      const next = repo.coupleInfo();
      setInfo((old) => ({ ...next, inviteCode: next.inviteCode ?? old.inviteCode, inviteExpiresAt: next.inviteExpiresAt ?? old.inviteExpiresAt }));
    };
    const t = window.setInterval(() => void ask(), 4000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [waiting, repo]);

  const code = info.inviteCode;
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(done);
    } catch {
      showToast('복사하지 못했어요. 코드를 길게 눌러 복사해 주세요.');
    }
  };
  const send = async () => {
    if (!code) return;
    const text = inviteMessage(code, me?.name ?? '');
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return; // 고르다 닫은 것
        /* 보내기 창을 못 열면 아래에서 복사 */
      }
    }
    await copy(text, '초대 문구를 복사했어요. 카카오톡에 붙여 넣어 보내 주세요.');
  };

  return (
    <div className="screen grouped invite">
      <Nav left={<BackButton onClick={() => back('/')} />} title="" />
      <div className="group-wrap invite-body">
        {!waiting ? (
          <>
            <h1>{partnerCall(partner?.name)}과 연결됐어요</h1>
            <p className="hint">이제 두 사람이 같은 달력을 써요. 한 사람이 바꾸면 다른 사람에게 알려 줘요.</p>
            <button type="button" className="big-btn" onClick={() => go('/', true)}>
              시작하기
            </button>
          </>
        ) : (
          <>
            <h1>함께 쓸 사람을 초대해요</h1>
            <p className="hint">같이 쓰고 싶은 한 사람에게 초대를 보내 주세요. 받은 사람이 주소를 열거나, 카카오로 로그인한 뒤 ‘초대 코드로 들어가기’에 아래 코드를 넣으면 같은 캘린더를 써요.</p>
            <button type="button" className="invite-code" disabled={!code} onClick={() => code && void copy(code, '초대 코드를 복사했어요.')}>
              {code ?? failed ?? '코드를 받는 중…'}
            </button>
            <p className="fine">{[dayLabel(info.inviteExpiresAt) && `${dayLabel(info.inviteExpiresAt)}까지 쓸 수 있어요`, code && '누르면 복사돼요'].filter(Boolean).join(' · ')}</p>
            <button type="button" className="big-btn" disabled={!code} onClick={() => void send()}>
              초대 보내기
            </button>
            <button
              type="button"
              className="tint-btn wide"
              disabled={busy}
              onClick={async () => {
                if (code && !(await confirm('새 코드를 받으면 예전 코드는 더 쓸 수 없어요.', '새 코드 받기', false))) return;
                await fetchCode();
              }}
            >
              {code ? '새 코드 받기' : '다시 받기'}
            </button>
            <button type="button" className="tint-btn wide" onClick={() => go('/', true)}>
              나중에 할게요
            </button>
          </>
        )}
      </div>
    </div>
  );
}
