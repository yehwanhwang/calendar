import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { squarePhoto } from '../lib/photos';
import { todayLocal } from '../lib/dates';
import { partnerCall } from '../lib/brand';
import { PhotoImg } from './DiaryView';
import { Sheet, TintButton } from './ui';

/** 내 프로필: 부르는 이름(애칭)과 사진. 상대 화면·알림·내 이름을 딴 카테고리에 이 이름으로 보인다. */
export function ProfileSheet({ onClose }: { onClose: () => void }) {
  const { repo, reload, showToast, partner, me } = useStore();
  const [name, setName] = useState(me?.name ?? '');
  const [busy, setBusy] = useState(false);
  /** 새로 고른 사진(null = 빼기, undefined = 그대로) */
  const [pic, setPic] = useState<{ full: Blob; thumb: Blob; preview: string } | null | undefined>(undefined);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => () => void (pic && URL.revokeObjectURL(pic.preview)), [pic]);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPic(await squarePhoto(file));
    } catch {
      showToast('열 수 없는 사진이에요. 다른 사진을 골라 주세요.');
    }
  };
  const save = async () => {
    const n = name.trim();
    if (!n || busy) return;
    setBusy(true);
    try {
      if (n !== me?.name.trim()) await repo.saveName(n);
      if (pic !== undefined) await repo.ai('saveAvatar', { avatar: pic ? await repo.uploadPhoto(pic.full, pic.thumb, todayLocal()) : null });
      await reload('members');
      await reload('categories');
      onClose();
    } catch (e) {
      showToast((e as Error).message);
      setBusy(false);
    }
  };
  const has = pic ? true : pic === undefined && !!me?.avatar;
  return (
    <Sheet
      title="내 프로필"
      onClose={onClose}
      left={<TintButton onClick={onClose}>취소</TintButton>}
      right={
        <TintButton bold disabled={busy || !name.trim()} onClick={() => void save()}>
          {busy ? '저장 중…' : '완료'}
        </TintButton>
      }
    >
      <div className="bot-edit">
        <button type="button" className="profile-pic" aria-label="프로필 사진 고르기" onClick={() => fileRef.current?.click()}>
          {pic ? <img src={pic.preview} alt="" /> : has && me?.avatar ? <PhotoImg photo={{ ...me.avatar, w: 1, h: 1 }} eager alt="" /> : (name.trim().slice(0, 1) || '?')}
        </button>
        <span className="profile-links">
          <button type="button" className="link" onClick={() => fileRef.current?.click()}>
            사진 바꾸기
          </button>
          {has && (
            <button type="button" className="link muted" onClick={() => setPic(null)}>
              사진 빼기
            </button>
          )}
        </span>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      <div className="group-wrap">
        <div className="group">
          <label className="row">
            <input value={name} maxLength={20} placeholder="이름이나 애칭" aria-label="부르는 이름" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void save()} />
          </label>
        </div>
        <p className="group-foot">달력·알림에서 {partner ? partnerCall(partner.name) + '에게도 ' : ''}이 이름으로 보여요. 애칭도 괜찮아요. 사진은 가운데를 동그랗게 잘라 써요.</p>
      </div>
    </Sheet>
  );
}
