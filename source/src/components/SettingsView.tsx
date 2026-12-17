import { useEffect, useState } from 'react';
import { back, go, useStore } from '../store';
import { isDemo } from '../lib/config';
import { enablePush, isIOS, isStandalone, pushState, type PushResult } from '../lib/push';
import type { ImportBundle } from '../lib/repo';
import { buildTimeTreeImport, parseTimeTree, planTimeTree, type TimeTreePlan, type TtWho } from '../lib/timetree';
import { ApiError } from '../lib/sheetRepo';
import { todayKST } from '../lib/dates';
import type { Category } from '../lib/types';
import { resetDemo, switchDemoUser } from '../lib/localRepo';
import { APK_URL, appInfo, isNativeApp } from '../lib/native';
import { isAndroid } from '../lib/device';
import { Avatar, BackButton, Dot, Icon, Nav, Segmented, Sheet, Switch, TintButton } from './ui';
import { NOTIFY_ITEMS, wantsNotify } from '../lib/notify';
import { AI_CONSENT_TEXT } from '../lib/ai';
import { BOT_NAME_MAX, botProfile } from '../lib/bot';
import { preparePhoto } from '../lib/photos';
import { BotAvatar } from './BotAvatar';
import { ownerLabel } from '../lib/types';
import { APP_DOWNLOAD_URL, BRAND_NAME, LEGAL_PAGES_LIVE, PRIVACY_URL, TERMS_URL, partnerCall } from '../lib/brand';
import { CategoryEditorSheet, blankCategory } from './CategoryViews';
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
  const { me, partner, repo, user, reload, refreshAuth, showToast, confirm, categories, events, defaultCategoryId, setNotify } = useStore();
  const [push, setPush] = useState<string>(() => (pushState() === 'on' ? PUSH_TEXT.ok : ''));
  const [bundle, setBundle] = useState<ImportBundle | null>(null);
  const [importCat, setImportCat] = useState<string>('');
  const [importing, setImporting] = useState(false);
  /** 타임트리 원본(.json)을 골랐을 때: 옮길 계획, 라벨별 누구 일정인지, 내 출근을 날짜 찍기로 할지 */
  const [tt, setTt] = useState<TimeTreePlan | null>(null);
  const [ttOwners, setTtOwners] = useState<Record<number, TtWho>>({});
  const [ttStamps, setTtStamps] = useState(true);
  const [ttRoutesOff, setTtRoutesOff] = useState<Record<string, boolean>>({});
  const [ttJunk, setTtJunk] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [naming, setNaming] = useState(false);
  const [botEditing, setBotEditing] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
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

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setBundle(null);
    setTt(null);
    // 타임트리 원본(.json): 카테고리·출근·기념일을 우리 기능에 맞춰 옮긴다
    if (/\.json$/i.test(file.name) || text.trimStart().startsWith('{')) {
      try {
        if (!me) return;
        const plan = planTimeTree(
          parseTimeTree(text),
          { userId: me.userId, name: me.name, role: me.role },
          partner ? { userId: partner.userId, name: partner.name, role: partner.role } : null,
          { categories, events },
        );
        setTt(plan);
        setTtOwners(Object.fromEntries(plan.labels.map((l) => [l.id, l.who])));
        setTtStamps(true);
        setTtRoutesOff({});
        setTtJunk(false);
      } catch {
        showToast('타임트리 원본 파일을 읽지 못했어요.');
      }
      return;
    }
    try {
      const { parseIcs } = await import('../lib/ics');
      setBundle(parseIcs(text));
      setImportCat(defaultCategoryId() ?? '');
    } catch {
      showToast('.ics 파일을 읽지 못했어요.');
    }
  };

  const ttCatOf = (who: TtWho) => {
    const owner = who === 'both' ? 'both' : who === 'me' ? me?.role : partner?.role;
    return categories.find((c) => c.kind === 'event' && c.owner === owner)?.id ?? null;
  };
  const ttBuild = (useStamps: boolean) => buildTimeTreeImport(tt!, { owners: ttOwners, categoryOf: ttCatOf, useStamps, today: todayKST(), routesOff: ttRoutesOff, keepJunk: ttJunk });
  const ttPreview = tt ? ttBuild(ttStamps) : null;
  const ttWorkCat = categories.find((c) => c.kind === 'event' && c.owner === me?.role && /출근|근무|회사|일터/.test(c.name))?.name ?? null;

  const runTimeTreeImport = async () => {
    if (!tt || !me) return;
    setImporting(true);
    try {
      let plan = ttBuild(ttStamps);
      let stamped = 0;
      try {
        if (plan.stampDates.length) {
          // 내 출근 날은 달력 밑줄로
          await repo.ai('setMarks', { add: plan.stampDates });
          stamped = plan.stampDates.length;
        } else if (plan.unstampDates.length) {
          // 출근을 일정으로 넣기로 했으면, 전에 밑줄 쳐 둔 날은 지운다(밑줄과 일정이 겹치지 않게)
          await repo.ai('setMarks', { remove: plan.unstampDates });
        }
      } catch (e) {
        // 날짜 찍기가 아직 없는 서버면 출근도 일정으로 넣는다
        const unknown = (e instanceof ApiError && e.code === 'unknown_function') || (e as Error).message === 'unknown_function';
        if (!unknown) throw e;
        plan = ttBuild(false);
      }
      // sync: 전에 같은 파일로 넣은 일정이 있으면 카테고리를 이번 것으로 고치고, 이번에 빼기로 한 일정은 지운다(손댄 일정은 그대로)
      const r = await repo.importBundle({ events: plan.events, comments: plan.comments, memos: plan.memos, sync: true, drop: plan.drop });
      await reload();
      setTt(null);
      const parts = [
        r.events ? `일정 ${r.events}개를 가져왔어요` : '',
        r.comments ? `대화 ${r.comments}개` : '',
        r.memos ? `메모 ${r.memos}개` : '',
        stamped ? `출근 ${stamped}일을 찍었어요` : '',
        r.updated ? `${r.updated}개는 카테고리를 고쳤어요` : '',
        r.removed ? `${r.removed}개는 지웠어요` : '',
      ].filter(Boolean);
      showToast(parts.length ? `${parts.join(', ')}.` : '바뀐 것이 없어요.');
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setImporting(false);
    }
  };

  const runImport = async () => {
    if (!bundle) return;
    setImporting(true);
    try {
      const cat = importCat || null;
      const r = await repo.importBundle({ ...bundle, events: bundle.events.map((e) => ({ ...e, categoryId: cat })) });
      await reload();
      setBundle(null);
      showToast(`일정 ${r.events}개, 댓글 ${r.comments}개를 가져왔어요${r.skipped ? ` (이미 있는 ${r.skipped}개는 건너뜀)` : ''}.`);
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setImporting(false);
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
  const eventCats = categories.filter((c) => c.kind === 'event');

  return (
    <div className="screen grouped settings">
      <Nav left={<BackButton onClick={() => back('/')} />} title="설정" />
      <div className="group-wrap">
        <p className="group-label">우리</p>
        <div className="group">
          <button type="button" className="row" disabled={!me} onClick={() => setNaming(true)} aria-label="부르는 이름 바꾸기">
            <Avatar mine name={me?.name ?? user?.name ?? '나'} />
            <span className="k">{me?.name ?? user?.name ?? '나'}</span>
            <span className="v">나 · 이름 바꾸기</span>
            <span className="chev">
              <Icon name="right" size={16} />
            </span>
          </button>
          {partner && (
            <div className="row">
              <Avatar mine={false} name={partner.name} />
              <span className="k">{partner.name}</span>
              <span className="v">{together ? '함께 쓰는 사람' : '아직 돌아오지 않았어요'}</span>
            </div>
          )}
          {!together &&
            (multi ? (
              <button type="button" className="row blue" onClick={() => go('/invite')}>
                <Icon name="plus" size={18} weight={2.2} /> 짝 초대하기
              </button>
            ) : (
              <div className="row">
                <span className="hint">짝이 아직 들어오지 않았어요. 짝이 같은 주소에서 카카오로 로그인하면 돼요.</span>
              </div>
            ))}
        </div>
        {!together && multi && <p className="group-foot">초대를 보내면 짝이 이 캘린더에 들어와요.</p>}

        <p className="group-label">카테고리</p>
        <div className="group">
          {categories.map((c) => (
            <button key={c.id} type="button" className="row" onClick={() => setEditing(c)}>
              <Dot color={c.color} />
              <span className="k">{c.name}</span>
              <span className="v">
                {/* 누구 일정이 카테고리 이름과 같으면('지우' 카테고리 · 지우) 빼고 개수만 */}
                {[c.kind === 'todo' ? '할 일 목록' : ownerLabel(c.owner, me, partner), !c.notify && '알림 끔', String(countOf(c))]
                  .filter((x, i) => x && !(i === 0 && x === c.name.trim()))
                  .join(' · ')}
              </span>
              <span className="chev">
                <Icon name="right" size={16} />
              </span>
            </button>
          ))}
          <button type="button" className="row blue" onClick={() => setEditing(blankCategory(categories.length))}>
            <Icon name="plus" size={18} weight={2.2} /> 카테고리 추가
          </button>
        </div>
        <p className="group-foot">알림을 끈 카테고리는 짝에게 폰 알림이 가지 않고 알림 탭에도 남지 않아요. 달력에서 가리기는 달력 위 ‘카테고리’에서 각자 해요.</p>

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
              : `${partnerCall(partner?.name)}이 무언가 하면 아래에서 고른 것만 알려 줘요.`)}
        </p>

        <p className="group-label">알림 받기</p>
        <div className="group">
          {NOTIFY_ITEMS.map((x) => (
            <label key={x.key} className="row">
              <span className="k two-line">
                {x.label}
                <span className="sub">{x.sub}</span>
              </span>
              <Switch label={x.label} checked={wantsNotify(me?.prefs, x.key)} onChange={(on) => void setNotify(x.key, on)} />
            </label>
          ))}
        </div>
        <p className="group-foot">끈 것은 폰 알림이 오지 않고 알림 탭에도 보이지 않아요. 내가 고른 건 나한테만 적용돼요.</p>

        <p className="group-label">AI</p>
        <div className="group">
          <label className="row">
            <span className="k two-line">
              AI 쓰기
              <span className="sub">{aiShown ? '일정 대화 물음에 찾아봐 답하고, 미리 챙겨 주고, 자동 입력을 써요' : '꺼져 있어요 · 켜면 날씨·길을 찾아봐 미리 챙겨 줘요'}</span>
            </span>
            <Switch label="AI 쓰기" checked={aiShown} onChange={(on) => void setAi(on)} />
          </label>
          <button type="button" className="row" onClick={() => setBotEditing(true)} aria-label="대화 속 AI 이름·프사 바꾸기">
            <BotAvatar photo={bot.avatar} size={30} />
            <span className="k">대화 속 AI</span>
            <span className="v">{bot.name || '이름 없음'}</span>
            <span className="chev">
              <Icon name="right" size={16} />
            </span>
          </button>
        </div>
        <p className="group-foot">끄면 내 물음에는 답하지 않아요. 둘 중 한 사람이라도 켜 두면 아침에 미리 챙겨 주는 말은 와요.</p>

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

        <p className="group-label">타임트리에서 가져오기</p>
        <div className="group">
          <label className="row blue file-row">
            <Icon name="calendar" size={18} /> 파일 고르기 (.ics · .json)
            <input type="file" accept=".ics,.json,text/calendar,application/json" className="sr-only" onChange={(e) => pickFile(e.target.files?.[0])} />
          </label>
          {tt && (
            <>
              <div className="row">
                <span className="k">
                  일정 {ttPreview?.events.length ?? 0}개{tt.anniversaries ? ` · 기념일 ${tt.anniversaries}개` : ''}
                  {ttPreview && ttPreview.comments.length > 0 ? ` · 대화 ${ttPreview.comments.length}개` : ''}
                  {tt.memos.length > 0 ? ` · 메모 ${tt.memos.length}개` : ''}
                  {tt.memos.length > 0 && <small className="tt-note">타임트리 메모는 메모 탭으로 가요(달린 대화는 메모 글 아래에)</small>}
                </span>
              </div>
              {tt.stampDates.length > 0 && (
                <label className="row">
                  <span className="k">
                    내 출근 {tt.stampDates.length}일은 달력에 밑줄로
                    <small className="tt-note">끄면 {ttWorkCat ? `'${ttWorkCat}' 카테고리 ` : ''}일정으로 넣어요</small>
                  </span>
                  <input type="checkbox" checked={ttStamps} onChange={(e) => setTtStamps(e.target.checked)} aria-label="내 출근은 달력에 밑줄로" />
                </label>
              )}
              {tt.routes.map((r) => (
                <label className="row" key={r.categoryId}>
                  <span className="k">
                    {r.name} 일정 {ttRoutesOff[r.categoryId] ? r.count : (ttPreview?.events.filter((e) => e.categoryId === r.categoryId).length ?? r.count)}개는 '{r.name}' 카테고리로
                    <small className="tt-note">{r.samples.join(', ')}</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={!ttRoutesOff[r.categoryId]}
                    onChange={(e) => setTtRoutesOff((o) => ({ ...o, [r.categoryId]: !e.target.checked }))}
                    aria-label={`${r.name} 일정은 ${r.name} 카테고리로`}
                  />
                </label>
              ))}
              {tt.junk.count > 0 && (
                <label className="row">
                  <span className="k">
                    할 일·메모용 일정 {tt.junk.count}개는 빼기
                    <small className="tt-note">{tt.junk.samples.join(', ')}</small>
                  </span>
                  <input type="checkbox" checked={!ttJunk} onChange={(e) => setTtJunk(!e.target.checked)} aria-label="할 일·메모용 일정은 빼기" />
                </label>
              )}
              {(tt.dupes > 0 || tt.photos > 0) && (
                <div className="row">
                  <span className="k tt-note">
                    {[tt.dupes ? `달력에 이미 있는 일정 ${tt.dupes}개는 넣지 않아요.` : '', tt.photos ? `대화에 올린 사진 ${tt.photos}장은 아직 옮기지 못해요.` : ''].filter(Boolean).join(' ')}
                  </span>
                </div>
              )}
              {tt.labels.map((l) => (
                <div className="row tt-label" key={l.id}>
                  <span className="tt-label-text">
                    <span className="tt-swatch" style={{ background: l.color }} aria-hidden="true" />
                    {l.name ? `${l.name} · ` : ''}
                    {l.samples.join(', ')} <span className="tt-count">{l.count}개</span>
                  </span>
                  <Segmented<TtWho>
                    label="누구 일정인지"
                    value={ttOwners[l.id] ?? 'both'}
                    onChange={(v) => setTtOwners((o) => ({ ...o, [l.id]: v }))}
                    options={[
                      { value: 'both', label: '함께' },
                      { value: 'me', label: me?.name?.trim() || '나' },
                      { value: 'partner', label: partner?.name?.trim() || '짝', disabled: !partner },
                    ]}
                  />
                </div>
              ))}
              <button type="button" className="row blue" disabled={importing} onClick={runTimeTreeImport}>
                {importing ? '가져오는 중…' : '가져오기'}
              </button>
            </>
          )}
          {bundle && (
            <>
              <div className="row">
                <span className="k">
                  일정 {bundle.events.length}개 · 댓글 {bundle.comments.length}개
                </span>
              </div>
              <label className="row">
                <span className="k">넣을 카테고리</span>
                <select className="repeat-select" aria-label="넣을 카테고리" value={importCat} onChange={(e) => setImportCat(e.target.value)}>
                  {eventCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="row blue" disabled={importing} onClick={runImport}>
                {importing ? '가져오는 중…' : '가져오기'}
              </button>
            </>
          )}
        </div>
        <p className="group-foot">PC에서 timetree-exporter로 뽑은 .ics 파일을 고르면 지난 일정과 댓글을 한 번에 옮겨요. 타임트리 원본(.json)을 고르면 색 라벨은 함께·{me?.name?.trim() || '나'}·{partner?.name?.trim() || '짝'} 카테고리로, 운동·출근처럼 달력에 있는 카테고리 이름에 맞는 일정은 그 카테고리로, 내 출근은 날짜 밑줄로, 생일과 결혼기념일은 기념일로 옮겨요. 같은 파일을 다시 고르면 겹쳐 들어가지 않고, 전에 넣은 일정이 지금 고른 대로 고쳐져요(직접 고친 일정은 그대로 둬요).</p>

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
                  if (!(await confirm('로그아웃할까요? 다시 카카오로 로그인하면 이어서 쓸 수 있어요.', '로그아웃', false))) return;
                  await repo.signOut();
                  await refreshAuth();
                }}
              >
                로그아웃
              </button>
              {multi && together && (
                <button type="button" className="row destructive" onClick={leave}>
                  짝 연결 해제
                </button>
              )}
              {multi && (
                <button type="button" className="row destructive" onClick={deleteAccount}>
                  계정 삭제
                </button>
              )}
            </div>
            {multi && together && <p className="group-foot">짝 연결을 해제하면 두 사람 모두 이 캘린더에서 나가요. 30일 동안은 내려받거나 되돌릴 수 있어요.</p>}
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
      {naming && me && <NameSheet current={me.name} onClose={() => setNaming(false)} />}
      {botEditing && <BotSheet onClose={() => setBotEditing(false)} />}
      {trashOpen && <TrashSheet onClose={() => setTrashOpen(false)} />}
    </div>
  );
}

/** 부르는 이름(애칭). 짝 화면·알림·내 이름을 딴 카테고리에 이 이름으로 보인다. */
function NameSheet({ current, onClose }: { current: string; onClose: () => void }) {
  const { repo, reload, showToast, partner } = useStore();
  const [name, setName] = useState(current);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const n = name.trim();
    if (!n || n === current.trim()) return onClose();
    setBusy(true);
    try {
      await repo.saveName(n);
      await reload('members');
      await reload('categories');
      onClose();
    } catch (e) {
      showToast((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Sheet
      title="부르는 이름"
      onClose={onClose}
      left={<TintButton onClick={onClose}>취소</TintButton>}
      right={
        <TintButton bold disabled={busy || !name.trim()} onClick={save}>
          완료
        </TintButton>
      }
    >
      <div className="group-wrap">
        <div className="group">
          <label className="row">
            <input value={name} maxLength={20} autoFocus placeholder="이름이나 애칭" aria-label="부르는 이름" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
          </label>
        </div>
        <p className="group-foot">달력·알림에서 {partner ? partnerCall(partner.name) + '에게도 ' : ''}이 이름으로 보여요. 애칭도 괜찮아요.</p>
      </div>
    </Sheet>
  );
}


/** 대화 속 AI 의 이름·프사 바꾸기(둘에게 같게 보인다, 서버 setBotProfile) */
function BotSheet({ onClose }: { onClose: () => void }) {
  const { repo, reload, showToast, me, partner } = useStore();
  const cur = botProfile([me, partner].filter((m): m is NonNullable<typeof m> => !!m));
  const [name, setName] = useState(cur.name);
  const [avatar, setAvatar] = useState(cur.avatar);
  const [busy, setBusy] = useState(false);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const prep = await preparePhoto(file);
      URL.revokeObjectURL(prep.preview);
      setAvatar(await repo.uploadPhoto(prep.full, prep.thumb, todayKST()));
    } catch (e) {
      showToast((e as Error).message || '사진을 올리지 못했어요.');
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    try {
      await repo.ai('setBotProfile', { name: name.trim(), avatar });
      await reload('members');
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
        <p className="group-foot">일정 대화와 알림에서 이 이름·프사로 보여요. 둘 중 누가 바꿔도 둘에게 같게 보여요.</p>
      </div>
    </Sheet>
  );
}
