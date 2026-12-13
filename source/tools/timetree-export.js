// 타임트리 원본 내보내기(version 2): timetreeapp.com 에 로그인한 브라우저의 개발자 도구 콘솔에서 실행한다.
// 캘린더 이름(NAME)의 일정 전부 + 일정마다 대화(글)를 모아 timetree-원본.json 으로 내려받는다.
// 우리 웹 설정 → 타임트리에서 가져오기 에서 이 파일을 고른다. 대화 사진은 수만 센다(아직 옮기지 않는다).
(async (NAME = '부부') => {
  const H = { 'X-Timetreea': 'web/2.1.0/ko' };
  const get = async (u) => {
    const r = await fetch(u, { headers: H, credentials: 'include' });
    if (!r.ok) throw new Error(`${r.status} ${u}`);
    return r.json();
  };
  const cals = (await get('/api/v2/calendars')).calendars ?? [];
  const cal = cals.find((c) => c.name === NAME) ?? cals[0];
  const c = cal.id;
  const user = (await get('/api/v1/user')).user;
  const users = ((await get(`/api/v2/calendars/${c}/users`)).calendar_users ?? []).map((u) => ({ id: u.user_id ?? u.id, name: u.name }));
  const labels = ((await get(`/api/v1/calendar/${c}/labels`)).calendar_labels ?? []).map((l) => ({ id: l.id, name: l.name, color: l.color }));
  let since = 0;
  const events = [];
  for (let i = 0; i < 100; i++) {
    const j = await get(`/api/v1/calendar/${c}/events/sync?since=${since}`);
    events.push(...(j.events ?? []));
    if (!j.chunk) break;
    since = j.since;
  }
  const live = events.filter((e) => !e.deactivated_at);
  const comments = [];
  let photos = 0;
  const queue = [...live];
  const worker = async () => {
    while (queue.length) {
      const e = queue.shift();
      const acts = (await get(`/api/v1/calendar/${c}/event/${e.id}/activities`)).event_activities ?? [];
      for (const a of acts) {
        if (a.type !== 0 || a.deactivated_at) continue;
        if (a.attachment?.images) photos += a.attachment.images.length;
        const content = a.attachment?.content;
        if (content && content.trim()) comments.push({ id: a.id, event_id: a.event_id, author_id: a.author_id, content, created_at: a.created_at });
      }
    }
  };
  await Promise.all([1, 2, 3, 4].map(worker));
  const dump = { source: 'timetree', version: 2, calendar: { id: c, name: cal.name }, me: user.id, users, labels, events: live, comments, photos };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(dump)], { type: 'application/json' }));
  a.download = 'timetree-원본.json';
  a.click();
  return { events: live.length, memos: live.filter((e) => e.category === 2).length, comments: comments.length, photos };
})();
