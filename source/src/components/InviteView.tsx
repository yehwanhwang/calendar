import { useEffect, useState } from 'react';
import { back, go, useStore } from '../store';
import { BackButton, Nav } from './ui';
import { dayLabel, inviteMessage } from '../lib/brand';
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

  useEffect(() => {
    if (!partner && !info.inviteCode) void fetchCode();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      } catch {
        /* 취소하면 아무것도 안 한다 */
        return;
      }
    }
    await copy(text, '초대 문구를 복사했어요. 카카오톡에 붙여 넣어 보내 주세요.');
  };

  return (
    <div className="screen grouped invite">
      <Nav left={<BackButton onClick={() => back('/')} />} title="" />
      <div className="group-wrap invite-body">
        {partner ? (
          <>
            <h1>{partner.name}님과 연결됐어요</h1>
            <p className="hint">이제 두 사람이 같은 달력을 써요. 한 사람이 바꾸면 다른 사람에게 알려 줘요.</p>
            <button type="button" className="big-btn" onClick={() => go('/', true)}>
              시작하기
            </button>
          </>
        ) : (
          <>
            <h1>짝을 초대해요</h1>
            <p className="hint">아래 코드를 짝에게 보내 주세요. 짝이 앱을 설치하고 카카오로 로그인한 뒤 ‘초대 코드로 들어가기’에 넣으면 같은 캘린더를 써요.</p>
            <button type="button" className="invite-code" disabled={!code} onClick={() => code && void copy(code, '초대 코드를 복사했어요.')}>
              {code ?? failed ?? '코드를 받는 중…'}
            </button>
            <p className="fine">{[dayLabel(info.inviteExpiresAt) && `${dayLabel(info.inviteExpiresAt)}까지 쓸 수 있어요`, code && '누르면 복사돼요'].filter(Boolean).join(' · ')}</p>
            <button type="button" className="big-btn" disabled={!code} onClick={() => void send()}>
              초대 코드 보내기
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
