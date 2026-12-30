import { useState } from 'react';
import { back, go, useStore } from '../store';
import { INVITE_LENGTH, clearPendingInvite, normalizeInvite, partnerCall, pendingInvite } from '../lib/brand';
import { BackButton, Nav } from './ui';

/** 이미 (혼자) 캘린더를 쓰는 사람이 받은 초대 코드로 들어가기. 쓰던 일정·메모·일기를 가져갈지 두고 갈지 고른다 */
export function JoinOtherView() {
  const { repo, me, partner, events, memos, diary, choose, showToast, refreshAuth } = useStore();
  const [code, setCode] = useState(() => pendingInvite());
  const [busy, setBusy] = useState(false);
  const { full } = repo.coupleInfo();
  const together = full ?? !!partner;
  const leave = () => {
    clearPendingInvite();
    back('/');
  };
  const join = async () => {
    if (busy || code.length !== INVITE_LENGTH) return;
    let solo: 'bring' | 'leave' = 'leave';
    if (events.length || memos.length || diary.length) {
      const got = await choose('지금 쓰던 일정·메모·일기를 어떻게 할까요?', [
        { id: 'bring', label: '함께 쓰는 캘린더로 가져가기' },
        { id: 'leave', label: '두고 들어가기' },
      ]);
      if (!got) return;
      solo = got as 'bring' | 'leave';
    }
    setBusy(true);
    try {
      await repo.joinCouple(code, me?.name ?? '', solo);
      clearPendingInvite();
      await refreshAuth();
      showToast('함께 쓰는 캘린더로 들어왔어요.');
      go('/', true);
    } catch (e) {
      showToast((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="screen grouped invite">
      <Nav left={<BackButton onClick={leave} />} title="" />
      <div className="group-wrap invite-body">
        {together ? (
          <>
            <h1>이미 함께 쓰는 캘린더가 있어요</h1>
            <p className="hint">지금은 {partnerCall(partner?.name)}과 같이 쓰고 있어요. 다른 초대를 받으려면 먼저 설정에서 연결을 해제해 주세요.</p>
            <button type="button" className="big-btn" onClick={leave}>
              달력으로
            </button>
          </>
        ) : (
          <>
            <h1>받은 초대 코드로 들어가요</h1>
            <p className="hint">들어가면 초대한 사람과 같은 캘린더를 써요. 지금 쓰던 일정·메모·일기는 가져갈 수도, 두고 갈 수도 있어요. 두고 간 것은 지우지 않고 보관해 두고, 나중에 연결을 해제하면 다시 쓸 수 있어요.</p>
            <input className="name-input code-input" placeholder="K7P2QX" aria-label="초대 코드" autoCapitalize="characters" autoComplete="off" value={code} onChange={(e) => setCode(normalizeInvite(e.target.value))} />
            <button type="button" className="big-btn" disabled={busy || code.length !== INVITE_LENGTH} onClick={() => void join()}>
              {busy ? '들어가는 중…' : '들어가기'}
            </button>
            <button type="button" className="tint-btn wide" onClick={leave}>
              그만두기
            </button>
          </>
        )}
      </div>
    </div>
  );
}
