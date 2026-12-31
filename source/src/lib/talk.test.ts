import { describe, expect, it } from 'vitest';
import type { Activity } from './types';
import { addedLabel, buildTalk, groupLabel, isMineMsg, targetsOf, sortingNews } from './talk';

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
    const mark = { kind: 'mark' as const, eventId: '', calId: 'work', title: '출근', date: '2027-01-04' };
    expect(addedLabel({ ...mark, action: 'add', dates: ['2027-01-04', '2027-01-06', '2027-01-11'] })).toBe('출근 · 1월 4·6·11일');
    expect(addedLabel({ ...mark, action: 'remove', dates: ['2027-01-04'] })).toBe('출근에서 뺌 · 1월 4일');
    expect(addedLabel({ ...mark, title: '생리', action: 'add', dates: ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-20'] })).toBe('생리 · 12월 30일~1월 1일, 1월 20일');
  });

  it('AI 가 정리한 상대 소식은 그 알림들 자리에 하나로, 정리한 알림은 접어 두고 같은 종류는 묶는다', () => {
    const list = buildTalk(
      [
        act({ id: 'old', kind: 'comment', detail: '전에 본 말', createdAt: '2026-12-21T01:00:00Z' }),
        act({ id: 'e1', eventId: 'x1', title: '등산', createdAt: '2026-12-21T10:00:00Z' }),
        act({ id: 'e2', eventId: 'x2', title: '치과', createdAt: '2026-12-21T10:01:00Z' }),
        act({ id: 'c1', kind: 'comment', eventId: 'x2', detail: '같이 갈래?', createdAt: '2026-12-21T10:02:00Z' }),
        act({ id: 'mine', actorId: 'A', createdAt: '2026-12-21T10:03:00Z' }),
      ],
      [
        { id: 'p1', role: 'me', userId: 'B', shared: true, body: '정상 추워?', createdAt: '2026-12-21T09:00:00Z' },
        { id: 'p1-r', role: 'ai', userId: 'B', shared: true, body: '영하 6도예요.', createdAt: '2026-12-21T09:00:05Z' },
      ],
      'A',
      '2026-12-21T05:00:00Z',
      '2026-12-21',
      [{ id: 'n1', body: '등산과 치과를 넣었어요.', ids: ['e1', 'e2', 'c1'], targets: ['e2', 'e1'], createdAt: '2026-12-21T10:02:00Z' }],
    );
    const shape = list.map((x) => (x.type === 'digest' ? `digest:${x.list.map((g) => g.map((a) => a.id).join('+')).join(',')}:${x.targets.map((a) => a.id)}` : x.type === 'news' ? `news:${x.list.map((a) => a.id)}` : x.type === 'chat' ? `chat:${x.m.id}` : x.type));
    // 상대가 AI 에게 한 말도 '새 알림' 뒤로
    expect(shape).toEqual(['day', 'news:old', 'new', 'chat:p1', 'chat:p1-r', 'digest:e1+e2,c1:e2,e1']);
    const d = list.find((x) => x.type === 'digest');
    expect(d?.type === 'digest' && d.count).toBe(3);
  });

  it('정리하는 동안은 카드 대신 빈 정리 하나로 보이고, 정리할 것이 둘보다 적으면 카드 그대로', () => {
    const now = Date.parse('2026-12-21T12:00:00Z');
    const list = [
      act({ id: 'seen', kind: 'comment', createdAt: '2026-12-21T01:00:00Z' }),
      act({ id: 'c1', kind: 'comment', createdAt: '2026-12-21T10:00:00Z' }),
      act({ id: 'mine', actorId: 'A', createdAt: '2026-12-21T10:01:00Z' }),
      act({ id: 'brief', kind: 'ai_brief', actorId: null, createdAt: '2026-12-21T10:02:00Z' }),
      act({ id: 'c2', kind: 'comment', createdAt: '2026-12-21T10:03:00Z' }),
    ];
    const since = '2026-12-21T05:00:00Z';
    const wait = sortingNews(list, { userId: 'B' }, 'a', since, [], now);
    expect(wait).toEqual({ id: 'news-a-c2', body: '', ids: ['c1', 'c2'], targets: [], createdAt: '2026-12-21T10:03:00Z' });
    const shape = buildTalk(list, [], 'A', since, '2026-12-21', [wait!]).map((x) => (x.type === 'news' ? `news:${x.list.map((a) => a.id)}` : x.key));
    expect(shape).toEqual(['day-2026-12-21', 'news:seen', 'new', 'brief', 'n-news-a-c2']);
    // 하나뿐, 이미 정리함, 3일이 지남, 상대가 없음
    expect(sortingNews(list, { userId: 'B' }, 'a', '2026-12-21T10:00:00Z', [], now)).toBeNull();
    expect(sortingNews(list, { userId: 'B' }, 'a', since, [{ id: 'n', body: '정리', ids: ['c1', 'c2'], targets: [], createdAt: '2026-12-21T10:03:00Z' }], now)).toBeNull();
    expect(sortingNews(list, { userId: 'B' }, 'a', '', [], now + 4 * 86_400_000)).toBeNull();
    expect(sortingNews(list, null, 'a', since, [], now)).toBeNull();
  });

  it('내가 AI 에게 한 말은 새 알림이 아니고, 옛 서버 말(userId 없음)은 내 말로 본다', () => {
    const list = buildTalk([], [{ id: 'm', role: 'me', body: '안녕', createdAt: '2026-12-21T10:00:00Z' }], 'A', '2026-12-21T05:00:00Z', '2026-12-21');
    expect(list.map((x) => x.type)).toEqual(['day', 'chat']);
    expect(isMineMsg({ id: 'm', role: 'me', body: '', createdAt: '' }, 'A')).toBe(true);
    expect(isMineMsg({ id: 'm', role: 'me', userId: 'B', body: '', createdAt: '' }, 'A')).toBe(false);
  });
});
