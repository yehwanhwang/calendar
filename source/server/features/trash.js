// 휴지통: 지운 일정(대화·사진 포함)·메모·일기를 30일 모아 두었다가 되살리거나 영구 삭제한다.
// 넣는 곳은 couple.js 의 deleteEvent·deleteMemo·deleteDiary(toTrash). 할 일 목록은 넣지 않는다.
// trash 표는 동기화하지 않고 화면이 listTrash 로 그때그때 받는다. 사진 파일은 영구 삭제 때 지운다.
export const TRASH_DAYS = 30;
const DAY = 86400000;

export default (ctx) => {
  const { store, live, data, env, trashFiles } = ctx;
  const expiresAt = (t) => new Date(Date.parse(t.deletedAt) + TRASH_DAYS * DAY).toISOString();
  const expired = (t) => Date.parse(t.deletedAt) + TRASH_DAYS * DAY <= env.now();

  /** 휴지통 칸들을 지우고 사진 파일도 지운다(잠금 안에서 줄을, 밖에서 파일을) */
  async function drop(list) {
    const files = [];
    env.lock(() => {
      for (const t of list) {
        if (!data('trash', t.id)) continue;
        files.push(...trashFiles(t));
        store.remove('trash', t.id);
      }
      store.flush();
    });
    if (files.length && env.photos) await env.photos.remove(files);
    return files.length;
  }

  /** 화면에 보일 한 줄 */
  function view(t, me) {
    const base = { id: t.id, kind: t.kind, deletedBy: t.deletedBy, deletedAt: t.deletedAt, expiresAt: expiresAt(t) };
    if (t.kind === 'event') {
      const e = t.rows.events[0];
      const talk = t.rows.comments ?? [];
      const photos = talk.reduce((n, c) => n + (c.video ? 0 : (c.photos?.length ?? 0)), 0);
      return { ...base, title: e.title, date: e.startDate, endDate: e.endDate, time: e.startTime, categoryId: e.categoryId, comments: talk.length, photos, canPurge: true };
    }
    if (t.kind === 'memo') {
      const m = t.rows.memos[0];
      return { ...base, title: m.title || m.body.split('\n')[0].slice(0, 60), body: m.body.slice(0, 120), categoryId: m.categoryId ?? null, canPurge: true };
    }
    const d = t.rows.diary[0];
    return {
      ...base,
      title: d.body.split('\n')[0].slice(0, 60),
      date: d.date,
      photo: d.photos[0]?.t ?? null,
      photos: d.photos.length,
      // 일기는 쓴 사람만 지울 수 있었으니 영구 삭제도 쓴 사람만
      canPurge: d.createdBy === me.userId,
    };
  }

  return {
    fns: {
      /** 휴지통 목록(최근에 지운 것부터). 30일 지난 것은 이때도 비운다. */
      listTrash: async (p, who) => {
        const me = ctx.requireMember(who);
        const old = live('trash').map((r) => r.data).filter(expired);
        if (old.length) await drop(old);
        const items = live('trash')
          .map((r) => r.data)
          .sort((a, b) => (a.deletedAt < b.deletedAt ? 1 : -1))
          .map((t) => view(t, me));
        return { days: TRASH_DAYS, items };
      },

      /** 되살리기: 지울 때 모습 그대로 다시 넣는다(번호가 올라 두 사람 기기에 동기화로 간다) */
      restoreTrash: (p, who) =>
        ctx.write(who, (me) => {
          const t = data('trash', ctx.id(p.id)) ?? ctx.fail('not_found');
          const category = (cid) => (cid && data('categories', cid) ? cid : null);
          let out = { kind: t.kind, id: t.itemId };
          if (t.kind === 'event') {
            const e = t.rows.events[0];
            if (!data('events', e.id)) {
              const back = { ...e, categoryId: category(e.categoryId) };
              store.put('events', e.id, back, `${back.startDate} ${back.title}`);
              for (const c of t.rows.comments ?? []) if (!data('comments', c.id)) store.put('comments', c.id, c, String(c.body ?? '').slice(0, 40));
              if (ctx.notifies(back)) {
                ctx.log(me, ctx.eventLog(back, 'event_created'));
                ctx.queuePush(me, { title: `${ctx.nim(me.name)}이 지운 일정을 되살렸어요`, body: `${back.title} · ${ctx.fmtDay(back.startDate)}`, url: `./#/event/${back.id}?d=${back.startDate}`, tag: `event-${back.id}` }, 'event');
              }
              out = { ...out, date: back.startDate };
            }
          } else if (t.kind === 'memo') {
            const m = t.rows.memos[0];
            if (!data('memos', m.id)) {
              store.put('memos', m.id, { ...m, categoryId: category(m.categoryId) }, m.title);
              ctx.log(me, { kind: 'memo_created', memoId: m.id, eventId: null, title: m.title, detail: '', eventDate: null });
            }
          } else {
            const d = t.rows.diary[0];
            if (!data('diary', d.id)) store.put('diary', d.id, d, `${d.date} ${d.body.slice(0, 40)} (사진 ${d.photos.length})`);
            out = { ...out, date: d.date };
          }
          store.remove('trash', t.id);
          return out;
        }),

      /** 영구 삭제(사진 파일까지). 일기는 쓴 사람만. */
      purgeTrash: async (p, who) => {
        const me = ctx.requireMember(who);
        const t = data('trash', ctx.id(p.id));
        if (!t) return { id: p.id };
        if (!view(t, me).canPurge) ctx.fail('forbidden');
        await drop([t]);
        return { id: t.id };
      },
    },
    internal: {
      /** 매일(cron): 30일 지난 것을 비운다 */
      sweepTrash: async () => ({ removed: await drop(live('trash').map((r) => r.data).filter(expired)) }),
    },
  };
};
