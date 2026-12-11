import { useEffect, useState } from 'react';
import { back, go, useStore } from '../store';
import { isDemo } from '../lib/config';
import { enablePush, isIOS, isStandalone, pushState, type PushResult } from '../lib/push';
import type { ImportBundle } from '../lib/repo';
import type { Category } from '../lib/types';
import { resetDemo, switchDemoUser } from '../lib/localRepo';
import { APK_URL, appInfo, isNativeApp } from '../lib/native';
import { isAndroid } from '../lib/device';
import { Avatar, BackButton, Dot, Icon, Nav, OWNER_LABEL, Segmented } from './ui';
import { CategoryEditorSheet, blankCategory } from './CategoryViews';

const PUSH_TEXT: Record<PushResult, string> = {
  ok: '이 기기에서 알림을 받아요.',
  demo: '미리보기에서는 폰 알림을 보내지 않아요.',
  'no-key': '서버에 알림 키가 아직 없어요. 시트의 Apps Script 에서 setup 을 한 번 실행해 주세요.',
  'ios-home': '아이폰은 공유 버튼 > 홈 화면에 추가 후, 홈 화면의 앱에서 켜 주세요.',
  unsupported: '이 브라우저는 알림을 지원하지 않아요.',
  denied: '알림이 꺼져 있어요. 폰 설정에서 이 앱의 알림을 허용해 주세요.',
  'not-ready': '이 앱은 아직 알림을 받을 수 없어요. 아래에서 앱 새 버전을 받아 주세요.',
};

export function SettingsView() {
  const { me, partner, repo, user, reload, refreshAuth, showToast, confirm, categories, events, defaultCategoryId } = useStore();
  const [push, setPush] = useState<string>(() => (pushState() === 'on' ? PUSH_TEXT.ok : ''));
  const [bundle, setBundle] = useState<ImportBundle | null>(null);
  const [importCat, setImportCat] = useState<string>('');
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const native = isNativeApp();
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
    try {
      const { parseIcs } = await import('../lib/ics');
      setBundle(parseIcs(await file.text()));
      setImportCat(defaultCategoryId() ?? '');
    } catch {
      showToast('.ics 파일을 읽지 못했어요.');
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


  const countOf = (c: Category) => events.filter((e) => e.categoryId === c.id).length;
  const eventCats = categories.filter((c) => c.kind === 'event');

  return (
    <div className="screen grouped settings">
      <Nav left={<BackButton onClick={() => back('/')} />} title="설정" />
      <div className="group-wrap">
        <p className="group-label">우리</p>
        <div className="group">
          <div className="row">
            <Avatar role={me?.role ?? null} name={me?.name ?? user?.name ?? '나'} />
            <span className="k">{me?.name ?? user?.name ?? '나'}</span>
            <span className="v">{me ? OWNER_LABEL[me.role] : ''} · 나</span>
          </div>
          <div className="row">
            {partner ? (
              <>
                <Avatar role={partner.role} name={partner.name} />
                <span className="k">{partner.name}</span>
                <span className="v">{OWNER_LABEL[partner.role]}</span>
              </>
            ) : (
              <span className="hint">상대가 아직 들어오지 않았어요. 같은 주소로 로그인하면 돼요.</span>
            )}
          </div>
        </div>

        <p className="group-label">카테고리</p>
        <div className="group">
          {categories.map((c) => (
            <button key={c.id} type="button" className="row" onClick={() => setEditing(c)}>
              <Dot color={c.color} />
              <span className="k">{c.name}</span>
              <span className="v">
                {c.kind === 'todo' ? '할 일 목록' : OWNER_LABEL[c.owner]}
                {!c.notify && ' · 알림 끔'} · {countOf(c)}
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
        <p className="group-foot">알림을 끈 카테고리는 상대에게 폰 알림이 가지 않고 알림 탭에도 남지 않아요. 달력에서 가리기는 달력 위 ‘카테고리’에서 각자 해요.</p>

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
              : '상대가 일정을 추가·수정·삭제하거나 댓글을 달면 폰으로 알려 줘요.')}
        </p>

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
                <a className="row blue" href={APK_URL}>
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
            <Icon name="calendar" size={18} /> .ics 파일 고르기
            <input type="file" accept=".ics,text/calendar" className="sr-only" onChange={(e) => pickFile(e.target.files?.[0])} />
          </label>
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
        <p className="group-foot">PC에서 timetree-exporter로 뽑은 .ics 파일을 고르면 지난 일정과 댓글을 한 번에 옮겨요. 같은 파일을 다시 골라도 겹쳐 들어가지 않아요.</p>

        {isDemo && (
          <>
            <p className="group-label">미리보기</p>
            <div className="group">
              <div className="row-block">
                <Segmented
                  label="누구로 보기"
                  value={me?.role ?? 'husband'}
                  onChange={async (v) => {
                    switchDemoUser(v);
                    await refreshAuth();
                  }}
                  options={[
                    { value: 'husband', label: '남편으로 보기' },
                    { value: 'wife', label: '아내로 보기' },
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
            <p className="group-foot">아내로 보면 할 일 목록을 직접 적고 체크해 볼 수 있어요.</p>
          </>
        )}

        <p className="group-label">정보</p>
        <div className="group">
          <a className="row" href="./privacy/" target="_blank" rel="noopener">
            개인정보처리방침
          </a>
          <a className="row" href="./terms/" target="_blank" rel="noopener">
            이용약관
          </a>
        </div>

        {!isDemo && (
          <div className="group">
            <button
              type="button"
              className="row tint"
              onClick={async () => {
                await repo.signOut();
                await refreshAuth();
              }}
            >
              로그아웃
            </button>
            <button type="button" className="row tint" onClick={() => go('/account/delete')}>
              계정 삭제
            </button>
          </div>
        )}
        <p className="version">부부 캘린더 1단계 · {isDemo ? '미리보기' : '구글 시트 서버 · 카카오 로그인'}</p>
      </div>
      {editing && <CategoryEditorSheet category={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
