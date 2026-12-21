import { describe, expect, it } from 'vitest';
import type { Activity } from './types';
import { addedLabel, buildTalk, groupLabel, targetsOf } from './talk';

const act = (over: Partial<Activity>): Activity => ({ id: Math.random().toString(36).slice(2), kind: 'event_created', actorId: 'B', eventId: null, memoId: null, title: '', detail: '', eventDate: null, createdAt: '2026-12-19T12:00:00Z', ...over });

describe('알림 탭 대화 줄기', () => {
  it('내가 한 일은 빼고, 오래된 것이 위, 날이 바뀌면 날짜 줄, 본 뒤 첫 알림 앞에 새 알림 줄', () => {
    const list = buildTalk(
      [
        act({ id: 'brief', kind: 'ai_brief', actorId: null, detail: '오늘은…', createdAt: '2026-12-20T00:00:00Z' }),
        act({ id: 'mine', actorId: 'A', title: '마곡 더클라임', createdAt: '2026-12-19T13:00:00Z' }),
        act({ id: 'c', kind: 'comment', title: '소백산', detail: '어떤 코스?', createdAt: '2026-12-19T12:10:00Z' }),
      ],
      [{ id: 'm1', role: 'me', body: '더 짧게', createdAt: '2026-12-20T00:03:00Z' }],
      'A',
      '2026-12-19T20:00:00Z',
      '2026-12-20',
    );
    expect(list.map((x) => (x.type === 'day' ? `day:${x.label}` : x.type === 'news' ? `news:${x.list.map((a) => a.id)}` : x.type === 'ai' ? `ai:${x.a.id}` : x.type === 'chat' ? `chat:${x.m.id}` : x.type))).toEqual([
      'day:어제',
      'news:c',
      'day:오늘',
      'new',
      'ai:brief',
      'chat:m1',
    ]);
  });

  it('같은 사람이 잇달아 한 같은 종류는 한 카드로, 댓글은 묶지 않는다', () => {
    const list = buildTalk(
      [
        act({ eventId: 'e1', title: '보강', createdAt: '2026-12-19T13:00:00Z' }),
        act({ eventId: 'e2', title: '리허설', createdAt: '2026-12-19T13:01:00Z' }),
        act({ kind: 'comment', eventId: 'e1', detail: '1', createdAt: '2026-12-19T13:02:00Z' }),
        act({ kind: 'comment', eventId: 'e1', detail: '2', createdAt: '2026-12-19T13:03:00Z' }),
        act({ kind: 'event_updated', eventId: 'e1', title: '보강', createdAt: '2026-12-19T13:04:00Z' }),
        act({ kind: 'event_updated', eventId: 'e1', title: '보강', createdAt: '2026-12-19T13:05:00Z' }),
      ],
      [],
      'A',
      '',
      '2026-12-19',
    );
    const news = list.filter((x) => x.type === 'news');
    expect(news.map((x) => (x.type === 'news' ? x.list.length : 0))).toEqual([2, 1, 1, 2]);
    const first = news[0].type === 'news' ? news[0].list : [];
    expect(groupLabel(first, '일정을 추가했어요')).toBe('일정 2개를 추가했어요');
    // 같은 일정을 두 번 바꾼 건 하나로
    const last = news[3].type === 'news' ? news[3].list : [];
    expect(targetsOf(last)).toHaveLength(1);
    expect(groupLabel(last, '일정을 바꿨어요')).toBe('일정을 바꿨어요');
  });

  it('AI 가 넣은 일정·할 일 한 줄 (앱 AiAdded.label 과 같다)', () => {
    expect(addedLabel({ kind: 'todo', eventId: 'e1', title: '수영 재등록', date: '2027-03-21' })).toBe('할 일 · 3월 21일 (일) 수영 재등록');
    expect(addedLabel({ kind: 'event', eventId: 'e2', title: '치과', date: '2026-12-23', startTime: '14:00' })).toBe('일정 · 12월 23일 (수) 14:00 치과');
  });
});
