import { useEffect, useState } from 'react';
import { back, go, useStore } from '../store';
import { isDemo } from '../lib/config';
import { enablePush, isIOS, isStandalone, pushState, type PushResult } from '../lib/push';
import { todayLocal } from '../lib/dates';
import type { Category } from '../lib/types';
import { resetDemo, switchDemoUser } from '../lib/localRepo';
import { APK_URL, appInfo, isNativeApp } from '../lib/native';
import { isAndroid } from '../lib/device';
import { Avatar, BackButton, Dot, Icon, Nav, Segmented, Sheet, Switch, TintButton } from './ui';
import { NOTIFY_ITEMS, NOTIFY_ITEMS_SOLO, wantsNotify } from '../lib/notify';
import { CalTabsGroup } from './TabCalendar';
import { AI_CONSENT_TEXT, AI_GUIDE_MAX, type AiStatus } from '../lib/ai';
import { AiKeySheet, aiKeyLabel } from './AiKeySheet';
import { BOT_NAME_MAX, botProfile } from '../lib/bot';
import { preparePhoto } from '../lib/photos';
import { BotAvatar } from './BotAvatar';
import { isEventCat, ownerLabel } from '../lib/types';
import { APP_DOWNLOAD_URL, BRAND_NAME, LEGAL_PAGES_LIVE, PRIVACY_URL, TERMS_URL, partnerCall } from '../lib/brand';
import { CategoryEditorSheet, blankCategory } from './CategoryViews';
import { ProfileSheet } from './ProfileSheet';
import { downloadBackup } from '../lib/backup';
import { TrashSheet } from './TrashSheet';

const PUSH_TEXT: Record<PushResult, string> = {
  ok: '이 기기에서 알림을 받아요.',
  demo: '미리보기에서는 폰 알림을 보내지 않아요.',
  'no-key': '알림을 준비하고 있어요. 잠시 뒤에 다시 해 주세요.',
  'ios-home': '아이폰은 공유 버튼 > 홈 화면에 추가 후, 홈 화면의 앱에서 켜 주세요.',
  unsupported: '이 브라우저는 알림을 지원하지 않아요.',
  denied: '알림이 꺼져 있어요. 폰 설정에서 이 앱의 알림을 허용해 주세요.',
  'not-ready': '이 앱은 아직 알림을 받을 수 없어요. 아래에서 앱 새 버전을 받아 주세요.',
};

export function SettingsView() {
  const { me, partner, alone, repo, user, reload, refreshAuth, showToast, confirm, categories, events, setNotify } = useStore();
  const [push, setPush] = useState<string>(() => (pushState() === 'on' ? PUSH_TEXT.ok : ''));
  const [editing, setEditing] = useState<Category | null>(null);
  const [naming, setNaming] = useState(false);
  const [botEditing, setBotEditing] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // 내 AI 키(Claude/ChatGPT): 설정을 열 때 한 번 받아 온다
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [keyOpen, setKeyOpen] = useState(false);
  useEffect(() => {
    let live = true;
    repo
      .ai<AiStatus>('aiStatus')
      .then((st) => live && setAiStatus(st))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [repo]);
  const bot = botProfile([me, partner].filter((m): m is NonNullable<typeof m> => !!m));
  // AI 켜기·끄기: 화면에 바로 보이고, 서버 값을 받아 오면 그 값으로
  const [aiOn, setAiOn] = useState<boolean | null>(null);
  const aiShown = aiOn ?? !!me?.prefs?.aiConsent;
  const setAi = async (on: boolean) => {
    if (on && !(await confirm(AI_CONSENT_TEXT, '켜기'))) return;
    setAiOn(on);
    try {
      await repo.ai('setAiConsent', { on });
      await reload('members');
      setAiOn(null);
    } catch (e) {
      setAiOn(!on);
      showToast((e as Error).message);
    }
  };
  const native = isNativeApp();
  /** 초대 코드·짝 해제·계정 삭제는 여러 커플 서버에서만 보인다 */
  const { multi, full } = repo.coupleInfo();
  // 짝이 지금 들어와 있는지(되돌린 캘린더에는 아직 돌아오지 않은 짝의 줄이 남아 있다)
  const together = full ?? !!partner;
  const [appVersion, setAppVersion] = useState('');
  useEffect(() => {
    if (native) void appInfo().then((i) => setAppVersion(i.version));
  }, [native]);

  const turnOnPush = async () => {
    try {
      setPush(PUSH_TEXT[await enablePush(repo)]);
    } catch (e) {
      setPush((e as Error).message);
    }
  };

  const deleteAccount = async () => {
    const who = partnerCall(partner?.name);
    const ok = await confirm(
      `계정을 삭제할까요? ${
        together
          ? `${who}과의 연결이 끝나요. ${who}은 30일 동안 데이터를 내려받을 수 있고, 그 뒤 캘린더의 모든 데이터가 영구 삭제돼요.`
          : '캘린더의 모든 일정·메모·일기와 사진이 바로 영구 삭제돼요.'
      } 내 정보와 로그인 기록도 지우고 카카오 연결도 끊어요. 되돌릴 수 없어요.`,
      '삭제',
      true,
    );
    if (!ok) return;
    try {
      await repo.deleteAccount();
      await refreshAuth();
    } catch (e) {
      showToast((e as Error).message);
    }
  };

  const leave = async () => {
    const who = partnerCall(partner?.name);
    const ok = await confirm(
      `${who}과 연결을 해제할까요? 두 사람 모두 바로 이 캘린더에서 나가고 ${who}에게 알림이 가요. 일정·메모·일기는 30일 동안 보관해 그 안에 내려받거나 되돌릴 수 있고, 그 뒤에는 모두 지워져요.`,
      '연결 해제',
      true,
    );
    if (!ok) return;
    try {
      await repo.leaveCouple();
      await refreshAuth();
    } catch (e) {
      showToast((e as Error).message);
    }
  };

  const countOf = (c: Category) => events.filter((e) => e.categoryId === c.id).length;

  return (
    <div className="screen grouped settings">
      <Nav left={<BackButton onClick={() => back('/')} />} title="설정" />
      <div className="group-wrap">
        <p className="group-label">{alone ? '나' : '우리'}</p>
        <div className="group">
          <button type="button" className="row" disabled={!me} onClick={() => setNaming(true)} aria-label="내 프로필 바꾸기">
            <Avatar mine name={me?.name ?? user?.name ?? '나'} photo={me?.avatar} />
            <span className="k">{me?.name ?? user?.name ?? '나'}</span>
            <span className="v">{alone ? '이름·사진' : '나 · 이름·사진'}</span>
            <span className="chev">
              <Icon name="right" size={16} />
            </span>
          </button>
          {partner && (
            <div className="row">
              <Avatar mine={false} name={partner.name} photo={partner.avatar} />
              <span className="k">{partner.name}</span>
              <span className="v">{together ? '함께 쓰는 사람' : '아직 돌아오지 않았어요'}</span>
            </div>
          )}
          {!together &&
            (multi ? (
              <button type="button" className="row blue" onClick={() => go('/invite')}>
                <Icon name="plus" size={18} weight={2.2} /> 함께 쓸 사람 초대하기
              </button>
            ) : (
              <div className="row">
                <span className="hint">함께 쓸 사람이 아직 들어오지 않았어요. 같은 주소에서 카카오로 로그인하면 돼요.</span>
              </div>
            ))}
        </div>
        {!together && multi && (
          <>
            <div className="group">
              <button type="button" className="row blue" onClick={() => go('/join')}>
                받은 초대 코드로 들어가기
              </button>
            </div>
            <p className="group-foot">혼자 써도 돼요. 한 사람을 초대하거나, 받은 코드로 들어가면 같은 캘린더를 함께 봐요.</p>
          </>
        )}
        {together && !isDemo && (
          <div className="group">
            <button type="button" className="row" onClick={() => go('/free')}>
              <span className="k two-line">
                둘 다 쉬는 날
                <span className="sub">일정을 보고 둘 다 쉬는 날을 찾아 함께 할 일을 제안해요</span>
              </span>
              <span className="chev">
                <Icon name="right" size={16} />
              </span>
            </button>
          </div>
        )}

        <p className="group-label">카테고리</p>
        <div className="group">
          {/* 할 일은 날짜마다 적는 것이라 카테고리로 보이지 않는다(앱과 같게) */}
          {categories.filter(isEventCat).map((c) => (
            <button key={c.id} type="button" className="row" onClick={() => setEditing(c)}>
              <Dot color={c.color} />
              <span className="k">{c.name}</span>
              <span className="v">
                {/* 누구 일정이 카테고리 이름과 같으면('지우' 카테고리 · 지우) 빼고 개수만 */}
                {[alone ? '' : ownerLabel(c.owner, me, partner), !alone && !c.notify && '알림 끔', String(countOf(c))]
                  .filter((x, i) => x && !(i === 0 && x === c.name.trim()))
                  .join(' · ')}
              </span>
              <span className="chev">
                <Icon name="right" size={16} />
              </span>
            </button>
          ))}
          <button type="button" className="row blue" onClick={() => setEditing(blankCategory(categories.length, alone && me ? me.role : 'both'))}>
            <Icon name="plus" size={18} weight={2.2} /> 카테고리 추가
          </button>
        </div>
        <p className="group-foot">{alone ? '달력에서 잠깐 가리기는 달력 위 ‘카테고리’에서 해요.' : '알림을 끈 카테고리는 상대방에게 폰 알림이 가지 않고 대화 탭에도 남지 않아요. 달력에서 가리기는 달력 위 ‘카테고리’에서 각자 해요.'}</p>

        <CalTabsGroup />

        <p className="group-label">폰 알림</p>
        <div className="group">
          <button type="button" className="row blue" onClick={turnOnPush}>
            <Icon name="bell" size={18} /> {native ? '이 폰에서 알림 다시 켜기' : '이 기기에서 알림 켜기'}
          </button>
        </div>
        <p className="group-foot">
          {push ||
            (isIOS() && !isStandalone() && !isDemo
              ? '아이폰은 먼저 공유 버튼 > 홈 화면에 추가를 해 주세요.'
              : alone
                ? 'AI 가 미리 챙겨 줄 때와 기념일에 알려 줘요.'
                : `${partnerCall(partner?.name)}이 무언가 하면 아래에서 고른 것만 알려 줘요.`)}
        </p>

        {/* 혼자일 때 오는 알림은 AI 말과 기념일뿐이라 그 둘만 고른다 */}
        <p className="group-label">알림 받기</p>
        <div className="group">
          {(alone ? NOTIFY_ITEMS_SOLO : NOTIFY_ITEMS).map((x) => (
            <label key={x.key} className="row">
              <span className="k two-line">
                {x.label}
                <span className="sub">{x.sub}</span>
              </span>
              <Switch label={x.label} checked={wantsNotify(me?.prefs, x.key)} onChange={(on) => void setNotify(x.key, on)} />
            </label>
          ))}
        </div>
        <p className="group-foot">{alone ? '끈 것은 폰 알림이 오지 않고 대화 탭에도 보이지 않아요.' : '끈 것은 폰 알림이 오지 않고 대화 탭에도 보이지 않아요. 내가 고른 건 나한테만 적용돼요.'}</p>

        <p className="group-label">AI</p>
        <div className="group">
          <label className="row">
            <span className="k two-line">
              AI 쓰기
              <span className="sub">{aiShown ? '일정 대화 물음에 찾아봐 답하고, 미리 챙겨 주고, 자동 입력을 써요' : '꺼져 있어요 · 켜면 날씨·길을 찾아봐 미리 챙겨 줘요'}</span>
            </span>
            <Switch label="AI 쓰기" checked={aiShown} onChange={(on) => void setAi(on)} />
          </label>
          <button type="button" className="row" onClick={() => setKeyOpen(true)}>
            <span className="k two-line">
              내 AI 키
              <span className="sub">내 물음에 답할 AI</span>
            </span>
            <span className="v nowrap">{aiKeyLabel(aiStatus)}</span>
            <span className="chev">
              <Icon name="right" size={16} />
            </span>
          </button>
          <button type="button" className="row" onClick={() => setBotEditing(true)} aria-label="대화 속 AI 이름·프사 바꾸기">
            <BotAvatar photo={bot.avatar} size={30} />
            <span className="k">대화 속 AI</span>
            <span className="v">{bot.name || '이름 없음'}</span>
            <span className="chev">
              <Icon name="right" size={16} />
            </span>
          </button>
        </div>
        <p className="group-foot">{alone ? '끄면 일정 대화의 물음에 답하지 않고, 아침에 미리 챙겨 주는 말도 오지 않아요.' : '끄면 내 물음에는 답하지 않아요. 둘 중 한 사람이라도 켜 두면 아침에 미리 챙겨 주는 말은 와요(키를 넣은 사람이 번갈아 내요).'}</p>

        <div className="group">
          <button type="button" className="row" onClick={() => setTrashOpen(true)}>
            <span className="k two-line">
              휴지통
              <span className="sub">지운 일정·일기·메모를 30일 동안 모아 둬요</span>
            </span>
            <span className="chev">
              <Icon name="right" size={16} />
            </span>
          </button>
          <button
            type="button"
            className="row"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await downloadBackup(repo);
              } catch (e) {
                showToast((e as Error).message);
              } finally {
                setSaving(false);
              }
            }}
          >
            <span className="k two-line">
              내 데이터 내려받기
              <span className="sub">{saving ? '모으는 중…' : '일정·메모·일기 글을 파일 하나로 받아요(사진은 빼고)'}</span>
            </span>
            <Icon name="download" size={18} />
          </button>
        </div>

        {native ? (
          <>
            <p className="group-label">앱</p>
            <div className="group">
              <div className="row">
                <span className="k">앱 버전</span>
                <span className="v">{appVersion || '-'}</span>
              </div>
              <a className="row blue" href={APK_URL}>
                <Icon name="right" size={18} /> 앱 새 버전 받기
              </a>
            </div>
            <p className="group-foot">화면은 앱을 다시 받지 않아도 늘 최신이에요. 로그인·알림이 바뀌었을 때만 새 버전을 받아 그 위에 설치해요.</p>
          </>
        ) : (
          isAndroid() && (
            <>
              <p className="group-label">앱</p>
              <div className="group">
                <a className="row blue" href={APP_DOWNLOAD_URL}>
                  <Icon name="right" size={18} /> 안드로이드 앱 받기
                </a>
              </div>
              <p className="group-foot">앱으로 쓰면 카카오톡으로 바로 로그인되고 알림이 확실히 와요.</p>
            </>
          )
        )}

        {isDemo && (
          <>
            <p className="group-label">미리보기</p>
            <div className="group">
              <div className="row-block">
                <Segmented
                  label="누구로 보기"
                  value={me?.role ?? 'a'}
                  onChange={async (v) => {
                    switchDemoUser(v);
                    await refreshAuth();
                  }}
                  options={[
                    { value: 'a', label: '지우로 보기' },
                    { value: 'b', label: '하늘로 보기' },
                  ]}
                />
              </div>
              <button
                type="button"
                className="row tint"
                onClick={async () => {
                  if (!(await confirm('예시 데이터를 처음 상태로 돌릴까요?', '처음으로'))) return;
                  resetDemo();
                  await refreshAuth();
                  showToast('처음 상태로 돌렸어요.');
                }}
              >
                예시 데이터 처음으로
              </button>
            </div>
            <p className="group-foot">하늘로 보면 할 일 목록을 직접 적고 체크해 볼 수 있어요.</p>
          </>
        )}

        {!isDemo && (
          <>
            <p className="group-label">계정</p>
            <div className="group">
              <button
                type="button"
                className="row"
                onClick={async () => {
                  const left = repo.unsent?.() ?? 0;
                  const ok = left
                    ? await confirm(`아직 서버에 보내지 못한 것이 ${left}개 있어요. 지금 로그아웃하면 그것은 사라져요. 인터넷에 연결된 뒤 로그아웃하는 게 좋아요.`, '그래도 로그아웃')
                    : await confirm('로그아웃할까요? 다시 카카오로 로그인하면 이어서 쓸 수 있어요.', '로그아웃', false);
                  if (!ok) return;
                  await repo.signOut();
                  await refreshAuth();
                }}
              >
                로그아웃
              </button>
              {multi && together && (
                <button type="button" className="row destructive" onClick={leave}>
                  연결 해제
                </button>
              )}
              {multi && (
                <button type="button" className="row destructive" onClick={deleteAccount}>
                  계정 삭제
                </button>
              )}
            </div>
            {multi && together && <p className="group-foot">연결을 해제하면 두 사람 모두 이 캘린더에서 나가요. 30일 동안은 내려받거나 되돌릴 수 있어요.</p>}
          </>
        )}
        <p className="version">
          {BRAND_NAME}
          {isDemo ? ' · 미리보기' : ''}
          {LEGAL_PAGES_LIVE && (
            <>
              {' '}
              · <a href={TERMS_URL}>이용약관</a> · <a href={PRIVACY_URL}>개인정보처리방침</a>
            </>
          )}
        </p>
      </div>
      {editing && <CategoryEditorSheet category={editing} onClose={() => setEditing(null)} />}
      {naming && me && <ProfileSheet onClose={() => setNaming(false)} />}
      {botEditing && <BotSheet status={aiStatus} onSaved={setAiStatus} onClose={() => setBotEditing(false)} />}
      {trashOpen && <TrashSheet onClose={() => setTrashOpen(false)} />}
      {keyOpen && <AiKeySheet status={aiStatus} onClose={() => setKeyOpen(false)} onSaved={setAiStatus} />}
    </div>
  );
}

/**
 * 대화 속 AI 의 이름·프사 바꾸기(둘에게 같게 보인다, 서버 setBotProfile)와 내 지침(나만, 서버 setAiGuide).
 * 지침은 AI 가 답할 때 시스템 프롬프트 끝에 붙는다(server/ai.js withGuide).
 */
function BotSheet({ status, onSaved, onClose }: { status: AiStatus | null; onSaved: (st: AiStatus) => void; onClose: () => void }) {
  const { repo, reload, showToast, me, partner, alone } = useStore();
  const cur = botProfile([me, partner].filter((m): m is NonNullable<typeof m> => !!m));
  const [name, setName] = useState(cur.name);
  const [avatar, setAvatar] = useState(cur.avatar);
  const [guide, setGuide] = useState(status?.guide ?? '');
  const [guideTouched, setGuideTouched] = useState(false);
  // 상태를 늦게 받아 오면 손대기 전 칸만 채운다
  useEffect(() => {
    if (!guideTouched && status) setGuide(status.guide ?? '');
  }, [status, guideTouched]);
  const [busy, setBusy] = useState(false);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const prep = await preparePhoto(file);
      URL.revokeObjectURL(prep.preview);
      setAvatar(await repo.uploadPhoto(prep.full, prep.thumb, todayLocal()));
    } catch (e) {
      showToast((e as Error).message || '사진을 올리지 못했어요.');
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    try {
      if (name.trim() !== cur.name || avatar !== cur.avatar) {
        await repo.ai('setBotProfile', { name: name.trim(), avatar });
        await reload('members');
      }
      if (guideTouched && guide.trim() !== (status?.guide ?? '')) onSaved(await repo.ai<AiStatus>('setAiGuide', { guide: guide.trim() }));
      onClose();
    } catch (e) {
      showToast((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Sheet
      title="대화 속 AI"
      onClose={onClose}
      left={<TintButton onClick={onClose}>취소</TintButton>}
      right={
        <TintButton bold disabled={busy} onClick={save}>
          완료
        </TintButton>
      }
    >
      <div className="bot-edit">
        <label className="bot-edit-ava">
          <BotAvatar photo={avatar} size={88} />
          <input type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files?.[0])} />
          <span className="link">{busy ? '올리는 중…' : '프사 바꾸기'}</span>
        </label>
        {avatar && (
          <button type="button" className="link muted" onClick={() => setAvatar(null)}>
            기본 로봇으로
          </button>
        )}
      </div>
      <div className="group-wrap">
        <div className="group">
          <label className="row">
            <input value={name} maxLength={BOT_NAME_MAX} placeholder="이름 없음" aria-label="AI 이름" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
          </label>
        </div>
        <p className="group-foot">일정 대화와 알림에서 이 이름·프사로 보여요.{alone ? '' : ' 둘 중 누가 바꿔도 둘에게 같게 보여요.'}</p>
      </div>
      <div className="group-wrap">
        <p className="group-label">내 지침</p>
        <div className="group">
          <div className="row-block">
            <textarea
              value={guide}
              maxLength={AI_GUIDE_MAX}
              rows={4}
              placeholder={'AI 가 따랐으면 하는 것\n예) 짧게 반말로. 산·캠핑을 좋아해요.'}
              aria-label="내 AI 지침"
              onChange={(e) => {
                setGuide(e.target.value);
                setGuideTouched(true);
              }}
            />
          </div>
        </div>
        <p className="group-foot">AI 가 답할 때 이 지침을 따라요. 말투나 좋아하는 것을 적어 두세요.{alone ? '' : ' 상대방에게는 보이지 않아요.'}</p>
      </div>
    </Sheet>
  );
}
