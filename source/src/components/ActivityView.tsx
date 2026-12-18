import { useEffect, useMemo, useRef, useState } from 'react';
import { go, useStore, withNim } from '../store';
import type { Activity } from '../lib/types';
import { ACTIVITY_LABEL, isAiActivity } from '../lib/types';
import { botProfile } from '../lib/bot';
import { addDays, formatDay, nowTimeKST, todayKST } from '../lib/dates';
import { isDemo } from '../lib/config';
import { enablePush, pushState, type PushResult } from '../lib/push';
import { BotAvatar } from './BotAvatar';
import { Avatar, Icon, Nav, SettingsButton } from './ui';

const PUSH_TEXT: Partial<Record<PushResult, string>> = {
  'no-key': '서버에 알림 키가 아직 없어요. 시트의 Apps Script 에서 setup 을 한 번 실행해 주세요.',
  'ios-home': '아이폰은 공유 버튼 > 홈 화면에 추가 후, 홈 화면의 앱에서 켜 주세요.',
  unsupported: '이 브라우저는 폰 알림을 지원하지 않아요.',
  denied: '알림이 막혀 있어요. 폰 설정에서 이 앱의 알림을 허용해 주세요.',
  'not-ready': '이 앱은 아직 알림을 받을 수 없어요. 앱 새 버전을 받아 주세요.',
};

function when(a: Activity, today: string): string {
  const t = Date.parse(a.createdAt);
  const mins = Math.floor((Date.now() - t) / 60_000);
  if (todayKST(t) === today) {
    if (mins < 1) return '방금';
    if (mins < 60) return `${mins}분 전`;
    if (mins < 6 * 60) return `${Math.floor(mins / 60)}시간 전`;
  }
  return nowTimeKST(t);
}

/** 알림: AI 가 남긴 것(아침 브리핑·챙겨 준 말·기념일)과 함께 쓰는 사람이 바꾼 것들을 최신순으로 */
export function ActivityView() {
  const { activity, me, partner, alone, members, events, memos, diary, markActivitySeen, repo } = useStore();
  const bot = useMemo(() => botProfile(members), [members]);
  const aiOn = !!me?.prefs?.aiConsent;
  const [push, setPush] = useState(() => (isDemo ? 'on' : pushState()));
  const [pushNote, setPushNote] = useState('');
  const today = todayKST();
  // 이번에 열었을 때 기준으로 새 알림을 표시해 둔다
  const seenBefore = useRef(me?.prefs.seenAt ?? '');

  useEffect(() => {
    markActivitySeen();
  }, [activity, markActivitySeen]);

  const eventIds = useMemo(() => new Set(events.map((e) => e.id)), [events]);
  const memoIds = useMemo(() => new Set(memos.map((m) => m.id)), [memos]);
  const diaryIds = useMemo(() => new Set(diary.map((d) => d.id)), [diary]);

  const groups = useMemo(() => {
    const out: Array<{ label: string; list: Activity[] }> = [];
    const yesterday = addDays(today, -1);
    for (const a of activity) {
      const d = todayKST(Date.parse(a.createdAt));
      const label = d === today ? '오늘' : d === yesterday ? '어제' : formatDay(d, d.slice(0, 4) !== today.slice(0, 4));
      const last = out[out.length - 1];
      if (last && last.label === label) last.list.push(a);
      else out.push({ label, list: [a] });
    }
    return out;
  }, [activity, today]);

  const turnOnPush = async () => {
    try {
      const r = await enablePush(repo);
      if (r === 'ok') setPush('on');
      else setPushNote(PUSH_TEXT[r] ?? '');
    } catch (e) {
      setPushNote((e as Error).message);
    }
  };

  const open = (a: Activity) => {
    // 브리핑은 그 날 달력으로, 기념일 알림은 기념일 제안 화면으로
    if (a.kind === 'ai_brief') go(a.eventDate ? `/?d=${a.eventDate}` : '/');
    else if (a.kind === 'ai_ann' && a.eventId && eventIds.has(a.eventId)) go(`/anniversary?e=${a.eventId}${a.eventDate ? `&d=${a.eventDate}` : ''}`);
    else if (a.eventId && eventIds.has(a.eventId)) go(`/event/${a.eventId}${a.eventDate ? `?d=${a.eventDate}` : ''}`);
    else if (a.memoId && memoIds.has(a.memoId)) go(`/memo?open=${a.memoId}`);
    else if (a.diaryId && diaryIds.has(a.diaryId)) go(`/diary?open=${a.diaryId}`);
  };

  return (
    <div className="screen">
      <Nav right={<SettingsButton />} />
      <h1 className="large-title">알림</h1>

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

      {activity.length === 0 && (
        <p className="empty">
          {!alone && partner
            ? `아직 알림이 없어요. ${partner.name}님이 일정을 추가하거나 댓글을 남기면 여기에 최신순으로 쌓여요.`
            : aiOn
              ? '아직 알림이 없어요. 일정이 있는 날 아침에 AI 가 오늘 브리핑을 남겨요. 미리 챙겨 주는 말과 기념일도 여기에 모여요.'
              : 'AI 를 켜면 일정이 있는 날 아침마다 오늘 브리핑이 여기에 쌓여요. 미리 챙겨 주는 말과 기념일도 모여요.'}
          {(alone || !partner) && !aiOn && (
            <>
              <br />
              <button type="button" className="tint-btn bold" onClick={() => go('/settings')}>
                설정에서 AI 켜기
              </button>
            </>
          )}
        </p>
      )}

      {groups.map((g) => (
        <section key={g.label} className="act-group">
          <h2>{g.label}</h2>
          <ul className="act-list">
            {g.list.map((a) => {
              if (isAiActivity(a)) {
                const isNew = a.createdAt > seenBefore.current;
                const linked = a.kind === 'ai_brief' || Boolean(a.eventId && eventIds.has(a.eventId));
                const day = a.eventDate ? formatDay(a.eventDate) : '';
                return (
                  <li key={a.id}>
                    <button type="button" className={`act-row ai ${isNew ? 'unread' : ''}`} disabled={!linked} onClick={() => open(a)}>
                      {isNew && <span className="new-dot" aria-label="새 알림" />}
                      <BotAvatar photo={bot.avatar} size={36} />
                      <span className="act-main">
                        <span className="act-line">
                          {/* 기념일 알림은 AI 를 꺼도 오는 것이라 이름 없이 제목만 */}
                          {a.kind === 'ai_ann' ? <b>{a.title}</b> : <><b>{bot.name || 'AI'}</b> {ACTIVITY_LABEL[a.kind]}</>}
                        </span>
                        {a.detail && <span className={`act-quote ${a.kind === 'ai_brief' ? 'full' : 'more'}`}>{a.detail}</span>}
                        <span className="act-target">
                          {a.kind === 'ai_brief' || a.kind === 'ai_ann' ? day : `${a.title}${day ? ` · ${day}` : ''}`}
                          {!linked && ' · 지금은 없어요'}
                        </span>
                      </span>
                      <span className="act-time">{when(a, today)}</span>
                    </button>
                  </li>
                );
              }
              const actor = members.find((m) => m.userId === a.actorId);
              const isMe = a.actorId === me?.userId;
              const who = isMe ? '내가' : `${withNim(actor?.name ?? '상대')}이`;
              const isNew = !isMe && a.createdAt > seenBefore.current;
              const linked = (a.eventId && eventIds.has(a.eventId)) || (a.memoId && memoIds.has(a.memoId)) || (a.diaryId && diaryIds.has(a.diaryId));
              const gone = !linked && !a.kind.endsWith('deleted');
              const quote = a.kind === 'comment' || a.kind === 'diary_comment' ? `“${a.detail}”` : a.kind === 'reaction' ? a.detail.replace(/^(\S+) (.+)$/, '$1 “$2”') : '';
              const target = a.eventId
                ? `${a.title}${a.eventDate ? ` · ${formatDay(a.eventDate)}` : ''}${a.kind === 'checklist' && a.detail ? ` · ${a.detail}` : ''}`
                : a.diaryId && a.eventDate
                  ? `${a.title} · ${formatDay(a.eventDate)}`
                  : a.title;
              return (
                <li key={a.id}>
                  <button type="button" className={`act-row ${isNew ? 'unread' : ''}`} disabled={!linked} onClick={() => open(a)}>
                    {isNew && <span className="new-dot" aria-label="새 알림" />}
                    <Avatar mine={isMe} name={isMe ? (me?.name ?? '나') : (actor?.name ?? '?')} />
                    <span className="act-main">
                      <span className="act-line">
                        <b>{who}</b> {ACTIVITY_LABEL[a.kind]}
                      </span>
                      {quote && <span className="act-quote">{quote}</span>}
                      <span className="act-target">
                        {target}
                        {gone && ' · 지금은 없어요'}
                      </span>
                    </span>
                    <span className="act-time">{when(a, today)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {activity.length > 0 && <p className="group-foot">{alone ? '설정 → 알림 받기에서 끈 것은 여기에 보이지 않아요.' : '알림을 끈 카테고리와 설정 → 알림 받기에서 끈 것은 여기에 보이지 않아요.'}</p>}
    </div>
  );
}
