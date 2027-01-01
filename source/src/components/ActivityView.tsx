import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { go, useStore, withNim } from '../store';
import type { Activity } from '../lib/types';
import { ACTIVITY_LABEL } from '../lib/types';
import { botProfile } from '../lib/bot';
import { formatDay, newId, nowTimeLocal, todayLocal } from '../lib/dates';
import { useToday } from '../lib/useToday';
import { isDemo } from '../lib/config';
import { enablePush, pushState, type PushResult } from '../lib/push';
import type { AiStatus } from '../lib/ai';
import { addedLabel, buildTalk, groupLabel, isMineMsg, sortingNews, targetsOf, type AiAdded, type AiChatMsg, type AiNews } from '../lib/talk';
import { talkBox, useTalkBox } from '../lib/talkBox';
import { attachText, type AiAttached } from '../lib/aiAttach';
import type { DiaryPhoto } from '../lib/types';
import { AttachButton, AttachedView, AttachTray, useAiAttach } from './AiAttach';
import { BotAvatar, Face } from './BotAvatar';
import { Viewer } from './DiaryView';
import { usePdf } from './PdfCard';
import { Icon, Nav, SettingsButton } from './ui';

const PUSH_TEXT: Partial<Record<PushResult, string>> = {
  'no-key': '알림을 준비하고 있어요. 잠시 뒤에 다시 해 주세요.',
  'ios-home': '아이폰은 공유 버튼 > 홈 화면에 추가 후, 홈 화면의 앱에서 켜 주세요.',
  unsupported: '이 브라우저는 폰 알림을 지원하지 않아요.',
  denied: '알림이 막혀 있어요. 폰 설정에서 이 앱의 알림을 허용해 주세요.',
  'not-ready': '이 앱은 아직 알림을 받을 수 없어요. 앱 새 버전을 받아 주세요.',
};

/** 사본이 없는 첫 방문에 나눈 말을 기다리는 시간. 넘으면 있는 것만으로 보인다 */
const WAIT_MS = 2_500;

function when(iso: string, today: string): string {
  const t = Date.parse(iso);
  const mins = Math.floor((Date.now() - t) / 60_000);
  if (todayLocal(t) === today) {
    if (mins < 1) return '방금';
    if (mins < 60) return `${mins}분 전`;
  }
  return nowTimeLocal(t);
}

/**
 * 알림 = AI 와 나누는 대화 공간(2026-12-20 사용자: "알림 창 자체가 하나의 대화 공간이 되는 방식은 어때?").
 * 오래된 것이 위, 새것이 아래. AI 가 남긴 말(아침 브리핑·미리 챙겨요·물음 답)은 왼쪽 말풍선, 상대 소식·기념일은 테두리 작은 카드,
 * 내가 AI 에게 한 말은 오른쪽, 상대가 AI 에게 한 말은 왼쪽(2026-12-21부터 둘이 같이 본다). 아래 입력 칸에서 브리핑에 답하거나 묻고, 앞으로도 지킬 말은 AI 가 내 지침에 담는다.
 * 상대가 한 일이 둘 이상 쌓였으면 열 때 AI 가 정리한 말풍선 하나로 보이고, 원래 카드는 '하나씩 보기'로 펼친다(서버 aiNews).
 * 말 속에 날짜가 정해진 약속·할 일이 있으면 AI 가 일정·할 일로 바로 넣고 답 아래에 보인다(누르면 그 일정·날짜, '되돌리기').
 * 입력 칸 왼쪽 + 로 사진·동영상·PDF 를 붙여 부탁할 수 있다(AiAttach.tsx, 2027-01-01).
 * 줄기 규칙은 src/lib/talk.ts.
 */
export function ActivityView() {
  const { activity, me, partner, alone, members, events, memos, diary, markActivitySeen, repo, showToast, reload } = useStore();
  const bot = useMemo(() => botProfile(members), [members]);
  const botName = bot.name || 'AI';
  const aiOn = !!me?.prefs?.aiConsent;
  const [push, setPush] = useState(() => (isDemo ? 'on' : pushState()));
  const [pushNote, setPushNote] = useState('');
  const today = useToday();
  // 이번에 열었을 때 기준으로 '새 알림' 줄을 둔다
  const seenBefore = useRef(me?.prefs.seenAt ?? '');
  // 나눈 말·정리는 화면 밖(talkBox)에 있어 다시 열면 지난번 모습 그대로 바로 보인다
  if (me) talkBox.open(me.userId);
  const { chat, news, ready, loaded, sorting } = useTalkBox();
  const setChat = talkBox.setChat;
  // 상대 소식을 정리하는 동안은 카드 대신 '•••' 로. 첫 그림부터 그래야 해서 부르기 전에도 정리 중으로 본다
  const [asked, setAsked] = useState(false);
  const sortSince = sorting ?? (asked ? null : seenBefore.current);
  const [unfolded, setUnfolded] = useState<Record<string, boolean>>({});
  const [text, setText] = useState('');
  const attach = useAiAttach();
  const pdf = usePdf(undefined, () => {});
  const [viewer, setViewer] = useState<{ photos: DiaryPhoto[]; start: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    markActivitySeen();
  }, [activity, markActivitySeen]);

  // 내가 AI 와 나눈 말·AI 를 부를 수 있는지는 열 때마다 뒤에서 새로 받는다(옛 서버면 조용히 비운다)
  useEffect(() => {
    const slow = window.setTimeout(talkBox.giveUp, WAIT_MS);
    repo
      .ai<{ list: AiChatMsg[] }>('aiChat', { shared: true })
      .then((r) => talkBox.gotChat(r.list ?? []))
      .catch(talkBox.giveUp);
    repo
      .ai<AiStatus>('aiStatus')
      .then((st) => talkBox.setReady(st.ready))
      .catch(() => {});
    // 상대 소식 정리: 이번에 열기 전에 본 뒤로 쌓인 것만
    void talkBox.sort(seenBefore.current, (since) => repo.ai<{ list: AiNews[] }>('aiNews', { since }).then((r) => r.list ?? []));
    setAsked(true);
    return () => window.clearTimeout(slow);
  }, [repo]);

  const eventIds = useMemo(() => new Set(events.map((e) => e.id)), [events]);
  const memoIds = useMemo(() => new Set(memos.map((m) => m.id)), [memos]);
  const diaryIds = useMemo(() => new Set(diary.map((d) => d.id)), [diary]);
  const items = useMemo(() => {
    const wait = aiOn && ready !== false && sortSince !== null ? sortingNews(activity, partner, me?.role, sortSince, news) : null;
    return buildTalk(activity, chat, me?.userId, seenBefore.current, today, wait ? [...news, wait] : news);
  }, [activity, chat, me?.userId, me?.role, partner, today, news, aiOn, ready, sortSince]);
  const waitingFor = chat.find((m) => m.sending);
  const waiting = !!waitingFor;

  // 처음과 새 말이 붙을 때 맨 아래로(위로 올려 읽는 중이면 그대로)
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [items, waiting, unfolded, attach.list.length]);

  const turnOnPush = async () => {
    try {
      const r = await enablePush(repo);
      if (r === 'ok') setPush('on');
      else setPushNote(PUSH_TEXT[r] ?? '');
    } catch (e) {
      setPushNote((e as Error).message);
    }
  };

  const linked = (a: Activity) => (a.eventId && eventIds.has(a.eventId)) || (a.memoId && memoIds.has(a.memoId)) || (a.diaryId && diaryIds.has(a.diaryId));
  const open = (a: Activity) => {
    if (a.kind === 'ai_brief') go(a.eventDate ? `/?d=${a.eventDate}` : '/');
    else if (a.kind === 'ai_ann' && a.eventId && eventIds.has(a.eventId)) go(`/anniversary?e=${a.eventId}${a.eventDate ? `&d=${a.eventDate}` : ''}`);
    else if (a.eventId && eventIds.has(a.eventId)) go(`/event/${a.eventId}${a.eventDate ? `?d=${a.eventDate}` : ''}`);
    else if (a.memoId && memoIds.has(a.memoId)) go(`/memo?open=${a.memoId}`);
    else if (a.diaryId && diaryIds.has(a.diaryId)) go(`/diary?open=${a.diaryId}`);
  };

  const ask = useCallback(
    async (id: string, body: string, with_: AiAttached = {}) => {
      const { photos, clip, files } = with_;
      const attached: AiAttached = { ...(photos ? { photos } : {}), ...(clip ? { clip } : {}), ...(files ? { files } : {}) };
      stick.current = true;
      setChat((list) => [...list.filter((m) => m.id !== id), { id, role: 'me', body: body || attachText(attached), ...(body ? {} : { bare: true }), ...attached, createdAt: list.find((m) => m.id === id)?.createdAt ?? new Date().toISOString(), sending: true }]);
      try {
        const r = await repo.ai<{ mine: AiChatMsg; reply: AiChatMsg }>('askAi', { id, text: body, ...attached });
        setChat((list) => [...list.filter((m) => m.id !== id && m.id !== r.reply.id), r.mine, r.reply]);
        // AI 가 일정·할 일을 넣었으면 달력에도 바로 보이게
        if (r.reply.added?.items.length) await reload();
      } catch (e) {
        setChat((list) => list.map((m) => (m.id === id ? { ...m, sending: false, failed: (e as Error).message } : m)));
      }
    },
    [repo, reload],
  );

  const send = () => {
    const body = text.trim();
    if ((!body && !attach.list.length) || waiting || attach.busy) return;
    setText('');
    void ask(newId(), body, attach.take());
  };

  const undo = async (m: AiChatMsg) => {
    try {
      const r = await repo.ai<{ reply: AiChatMsg }>('undoAiGuide', { id: m.id });
      setChat((list) => list.map((x) => (x.id === m.id ? r.reply : x)));
      showToast('담기 전 지침으로 되돌렸어요.');
    } catch (e) {
      showToast((e as Error).message);
    }
  };

  const undoAdd = async (m: AiChatMsg) => {
    try {
      const r = await repo.ai<{ reply: AiChatMsg }>('undoAiAdd', { id: m.id });
      setChat((list) => list.map((x) => (x.id === m.id ? r.reply : x)));
      await reload();
      showToast('넣은 것을 뺐어요.');
    } catch (e) {
      showToast((e as Error).message);
    }
  };

  const openAdded = (a: AiAdded) => {
    if (a.kind === 'event' && eventIds.has(a.eventId)) go(`/event/${a.eventId}?d=${a.date}`);
    else go(`/?d=${a.date}${a.calId ? `&tab=${a.calId}` : ''}`);
  };

  // 입력 칸: AI 를 켜고 부를 키가 있어야 쓴다. 아니면 켜는 길 하나만
  const canAsk = aiOn && ready !== false;
  const hint = attach.list.length ? '어떻게 할까요? 예: 일정에 넣어 줘' : alone || !partner ? '브리핑에 답하거나 물어보기' : 'AI 에게 말하기 · 둘이 같이 봐요';

  const aiBubble = (a: Activity) => {
    const day = a.eventDate ? (a.eventDate === today ? '오늘' : formatDay(a.eventDate)) : '';
    const target = a.kind === 'ai_brief' ? `${day || '오늘'} 달력 보기` : linked(a) ? a.title : '';
    return (
      <li key={a.id} className="theirs side first talk-ai">
        <BotAvatar photo={bot.avatar} size={30} />
        <div className="side-col">
          <span className="author">
            <b>{botName}</b> · {ACTIVITY_LABEL[a.kind]}
          </span>
          <div className={`bubble ${a.kind === 'ai_brief' ? 'brief' : ''}`}>{a.detail}</div>
          <span className="talk-under">
            {target && (
              <button type="button" className="talk-link" onClick={() => open(a)}>
                {target}
                <Icon name="right" size={12} weight={2.2} />
              </button>
            )}
            <span className="stamp">{when(a.createdAt, today)}</span>
          </span>
        </div>
      </li>
    );
  };

  const newsCard = (list: Activity[], key: string) => {
    const a = list[list.length - 1];
    const actor = members.find((m) => m.userId === a.actorId);
    const name = actor?.name ?? '상대';
    const targets = targetsOf(list);
    const single = targets.length === 1;
    const quote = a.kind === 'comment' || a.kind === 'diary_comment' ? `“${a.detail}”` : a.kind === 'reaction' && single ? a.detail.replace(/^(\S+) (.+)$/, '$1 “$2”') : '';
    const where = single && a.title ? `${a.title}${a.eventDate ? ` · ${formatDay(a.eventDate)}` : ''}` : '';
    const canOpen = single && !!linked(a);
    const inner = (
      <>
        <Face name={name} photo={actor?.avatar ?? null} size={26} />
        <span className="news-main">
          <span className="news-line">
            <b>{withNim(name)}</b>이 {groupLabel(list, ACTIVITY_LABEL[a.kind])}
          </span>
          {quote && <span className="news-quote">{quote}</span>}
          {where && (
            <span className="news-where">
              {where}
              {!linked(a) && !a.kind.endsWith('deleted') && ' · 지금은 없어요'}
            </span>
          )}
          {!single && (
            <span className="news-chips">
              {targets.slice(0, 4).map((t) => (
                <button type="button" key={t.id} className="talk-link" disabled={!linked(t)} onClick={() => open(t)}>
                  {t.title || '제목 없음'}
                </button>
              ))}
              {targets.length > 4 && <span className="news-where">외 {targets.length - 4}개</span>}
            </span>
          )}
        </span>
        <span className="stamp">{when(a.createdAt, today)}</span>
      </>
    );
    return (
      <li key={key} className="talk-news">
        {canOpen ? (
          <button type="button" className="news-card" onClick={() => open(a)}>
            {inner}
          </button>
        ) : (
          <div className="news-card">{inner}</div>
        )}
      </li>
    );
  };

  const annCard = (a: Activity) => (
    <li key={a.id} className="talk-news">
      <button type="button" className="news-card" disabled={!(a.eventId && eventIds.has(a.eventId))} onClick={() => open(a)}>
        <span className="bot-ava ann" aria-hidden="true">
          <Icon name="heart" size={14} />
        </span>
        <span className="news-main">
          <span className="news-line">
            <b>{a.title}</b>
          </span>
          {a.detail && <span className="news-quote">{a.detail}</span>}
        </span>
        <span className="stamp">{when(a.createdAt, today)}</span>
      </button>
    </li>
  );

  const digest = (key: string, n: AiNews, groups: Activity[][], count: number, targets: Activity[]) => {
    const open_ = !!unfolded[n.id];
    return (
      <li key={key} className="talk-digest">
        <ul className="bubbles talk talk-digest-in">
          <li className="theirs side first talk-ai">
            <BotAvatar photo={bot.avatar} size={30} />
            <div className="side-col">
              <span className="author">
                <b>{botName}</b> · {partner ? `${withNim(partner.name)} 소식` : '상대방 소식'}
              </span>
              <div className="bubble">{n.body || <span className="typing">•••</span>}</div>
              <span className="talk-under">
                {targets.map((t) => (
                  <button type="button" key={t.id} className="talk-link" disabled={!linked(t)} onClick={() => open(t)}>
                    {t.title || '제목 없음'}
                    <Icon name="right" size={12} weight={2.2} />
                  </button>
                ))}
                <span className="stamp">{when(n.createdAt, today)}</span>
              </span>
              {count > 0 && (
                <button type="button" className="talk-fold" aria-expanded={open_} onClick={() => setUnfolded((u) => ({ ...u, [n.id]: !open_ }))}>
                  {open_ ? '접기' : `하나씩 보기 ${count}`}
                  <Icon name={open_ ? 'up' : 'down'} size={12} weight={2.2} />
                </button>
              )}
            </div>
          </li>
          {open_ && groups.map((g) => newsCard(g, `d-${g[0].id}`))}
        </ul>
      </li>
    );
  };

  const attached = (m: AiChatMsg) => <AttachedView m={m} opening={pdf.opening} onPhotos={(photos, start) => setViewer({ photos, start })} onPdf={(f) => void pdf.open(f)} />;
  const chatRow = (m: AiChatMsg) => {
    const mine = isMineMsg(m, me?.userId);
    const who = mine ? null : members.find((x) => x.userId === m.userId);
    if (m.role === 'me' && !mine)
      return (
        <li key={m.id} className="theirs side first talk-ai talk-partner">
          <Face name={who?.name ?? '상대'} photo={who?.avatar ?? null} size={30} />
          <div className="side-col">
            <span className="author">
              <b>{who?.name ?? '상대방'}</b>
            </span>
            {attached(m)}
            {!m.bare && <div className="bubble">{m.body}</div>}
            <span className="stamp">{when(m.createdAt, today)}</span>
          </div>
        </li>
      );
    return m.role === 'me' ? (
      <li key={m.id} className="mine">
        {attached(m)}
        {!m.bare && <div className="bubble">{m.body}</div>}
        {m.failed ? (
          <span className="stamp talk-failed">
            {m.failed}{' '}
            <button type="button" className="talk-retry" onClick={() => void ask(m.id, m.bare ? '' : m.body, m)}>
              다시 보내기
            </button>
          </span>
        ) : (
          <span className="stamp">{m.sending ? '보내는 중' : when(m.createdAt, today)}</span>
        )}
      </li>
    ) : (
      <li key={m.id} className="theirs side talk-ai">
        <BotAvatar photo={bot.avatar} size={30} />
        <div className="side-col">
          <div className="bubble">{m.body}</div>
          {m.guide && (
            <span className="talk-guide">
              {m.guide.undone ? (
                '지침에 담았다가 되돌렸어요'
              ) : (
                <>
                  <Icon name="check" size={12} weight={2.4} />
                  <span>
                    내 지침에 담았어요 · {m.guide.note}
                    <button type="button" className="talk-retry" onClick={() => void undo(m)}>
                      되돌리기
                    </button>
                  </span>
                </>
              )}
            </span>
          )}
          {m.added && (
            <span className="talk-guide talk-added">
              {m.added.undone ? (
                '넣었다가 뺐어요'
              ) : (
                <>
                  <Icon name="check" size={12} weight={2.4} />
                  <span>
                    {m.added.items.map((a) => (
                      <button key={`${a.eventId}-${a.title}-${a.date}`} type="button" className="talk-added-item" onClick={() => openAdded(a)}>
                        {addedLabel(a)}
                      </button>
                    ))}
                    {mine && (
                      <button type="button" className="talk-retry talk-added-undo" onClick={() => void undoAdd(m)}>
                        되돌리기
                      </button>
                    )}
                  </span>
                </>
              )}
            </span>
          )}
        </div>
      </li>
    );
  };

  const empty = items.length === 0;
  return (
    <div className="screen ai-talk">
      <Nav right={<SettingsButton />} />
      <h1 className="large-title">대화</h1>

      {push === 'off' && (
        <div className="push-card">
          <Icon name="bell" size={20} />
          <span>
            폰 알림도 받으려면 켜 주세요.
            {pushNote && <small>{pushNote}</small>}
          </span>
          <button type="button" className="pill-btn" onClick={turnOnPush}>
            켜기
          </button>
        </div>
      )}

      <div
        className="talk-scroll"
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {!loaded ? null : empty ? (
          <p className="empty">
            {aiOn
              ? alone || !partner
                ? '일정이 있는 날 아침에 AI 가 오늘 브리핑을 남겨요. 아래 칸에서 브리핑에 답하거나 무엇이든 물어보세요.'
                : `일정이 있는 날 아침 브리핑과 ${withNim(partner.name)}의 소식이 여기에 쌓여요. 아래 칸에서 AI 에게 물어볼 수도 있어요.`
              : alone || !partner
                ? 'AI 를 켜면 일정이 있는 날 아침마다 오늘 브리핑이 여기에 쌓여요. 미리 챙겨 주는 말과 기념일도 모여요.'
                : `${withNim(partner.name)}이 일정을 추가하거나 댓글을 남기면 여기에 쌓여요.`}
          </p>
        ) : (
          <ul className="bubbles talk">
            {items.map((it) => {
              if (it.type === 'day')
                return (
                  <li key={it.key} className="talk-day">
                    {it.label}
                  </li>
                );
              if (it.type === 'new')
                return (
                  <li key={it.key} className="talk-new">
                    새 알림
                  </li>
                );
              if (it.type === 'ai') return aiBubble(it.a);
              if (it.type === 'ann') return annCard(it.a);
              if (it.type === 'news') return newsCard(it.list, it.key);
              if (it.type === 'digest') return digest(it.key, it.n, it.list, it.count, it.targets);
              return chatRow(it.m);
            })}
            {waiting && (
              <li className="theirs side talk-ai">
                <BotAvatar photo={bot.avatar} size={30} />
                <div className="side-col">
                  <div className="bubble">
                    {attachText(waitingFor) && '읽고 있어요 '}
                    <span className="typing">•••</span>
                  </div>
                </div>
              </li>
            )}
          </ul>
        )}
      </div>

      {canAsk && <AttachTray list={attach.list} onRemove={attach.remove} />}
      {canAsk ? (
        <div className="composer talk-composer">
          <AttachButton onMedia={attach.addMedia} onPdfs={(f) => void attach.addPdfs(f)} />
          <div className="composer-field">
            <textarea
              ref={inputRef}
              rows={1}
              maxLength={500}
              placeholder={hint}
              aria-label={hint}
              enterKeyHint="send"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => {
                const imgs = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'));
                if (!imgs.length) return;
                e.preventDefault();
                attach.addMedia(imgs);
              }}
              onKeyDown={(e) => {
                // 엔터로 보내기, Shift+엔터는 줄 바꿈. 한글 조합 중 엔터는 글자 확정이라 넘긴다
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <button type="button" className="send" disabled={(!text.trim() && !attach.list.length) || waiting || attach.busy} onClick={send} aria-label="보내기">
              <Icon name="arrowUp" size={18} weight={2.6} />
            </button>
          </div>
        </div>
      ) : (
        <div className="talk-off">
          <span>{aiOn ? '내 AI 키를 넣으면 여기서 AI 에게 답하고 물어볼 수 있어요' : 'AI 를 켜면 아침 브리핑을 받고 여기서 물어볼 수 있어요'}</span>
          <button type="button" className="pill-btn" onClick={() => go('/settings')}>
            {aiOn ? '키 넣기' : '켜기'}
          </button>
        </div>
      )}
      {viewer && <Viewer photos={viewer.photos} start={viewer.start} onClose={() => setViewer(null)} />}
    </div>
  );
}
