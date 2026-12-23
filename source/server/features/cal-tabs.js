// 탭 달력: 출근·생리처럼 되풀이되는 날을 일정과 따로 넣고 보는 달력(2026-12-23). 규칙은 화면과 같은 src/lib/calTabs.ts.
//
// 화면이 부르는 함수(모두 바뀐 두 사람 줄 { members: [...] } 를 돌려준다)
//   setCalDays({ id, partner?, add?, remove? })   날짜 넣고 빼기. partner 면 상대 것에. 생리는 빼면 두 사람 것에서 다 빠진다
//   setSticker({ date, emoji, on })               일정 달력의 날짜 스티커 하나 붙이고 떼기(누가 붙였든 뗄 수 있다)
//   saveCalTab({ tab: { id, name, kind } })       달력 만들기·이름 바꾸기
//   deleteCalTab({ id })                          달력 지우기(두 사람이 넣은 날도 같이)
// 상대가 넣은 것도 고칠 수 있다(2026-12-23 사용자: "아내가 입력한 것도 지울 수 있도록"). 폰 알림은 보내지 않는다.
import { PERIOD_TAB, TAB_DAYS_MAX, TAB_MAX, TAB_NAME_MAX, WORK_TAB, calTabsOf, deleteTab, editSticker, editTabDays, newTab, saveTab, tabDays } from '../../src/lib/calTabs.ts';
import { todayKST } from '../../src/lib/dates.ts';
import { cleanEmoji, dateList } from '../freetime.js';

export default (ctx) => {
  const { live, store, env } = ctx;
  const members = () => live('members').map((r) => r.data);
  const today = () => todayKST(env.now());

  /** 두 사람 줄을 한꺼번에 고친다. fn(두 사람, 나) → 바뀐 줄 */
  const edit = (who, fn) =>
    ctx.write(who, (me) => {
      const changed = fn(members(), me);
      for (const m of changed) store.put('members', m.userId, m, `${m.role} ${m.name}`);
      return { members: changed };
    });

  const tabOf = (id) => calTabsOf(members()).find((t) => t.id === id) ?? ctx.fail('not_found');

  return {
    fns: {
      setCalDays: (p, who) =>
        edit(who, (list, me) => {
          const tab = tabOf(p.id);
          const target = p.partner ? (list.find((m) => m.userId !== me.userId) ?? ctx.fail('not_found')) : me;
          const changed = editTabDays(list, target.userId, { id: tab.id, add: dateList(p.add, 'add'), remove: dateList(p.remove, 'remove') }, today());
          if (changed.some((m) => tabDays(m.prefs, tab.id).length > TAB_DAYS_MAX)) ctx.fail('bad_input:too_many');
          return changed;
        }),

      setSticker: (p, who) => edit(who, (list, me) => editSticker(list, me.userId, { date: ctx.date(p.date, 'date'), emoji: cleanEmoji(p.emoji), on: p.on !== false })),

      saveCalTab: (p, who) =>
        edit(who, (list, me) => {
          const name = ctx.text(p.tab?.name, TAB_NAME_MAX, 'name', false).trim() || ctx.fail('bad_input:name');
          const kind = p.tab?.kind === 'period' || p.tab?.id === PERIOD_TAB ? 'period' : 'mark';
          const id = [WORK_TAB, PERIOD_TAB].includes(p.tab?.id) ? p.tab.id : ctx.id(p.tab?.id);
          const tabs = calTabsOf(list);
          const old = tabs.find((t) => t.id === id);
          if (!old && tabs.length >= TAB_MAX) ctx.fail('bad_input:too_many');
          if (!old && kind === 'period' && tabs.some((t) => t.kind === 'period')) ctx.fail('bad_input:kind');
          return saveTab(list, me.userId, old ? { ...old, name } : newTab(tabs, name, kind, id), ctx.nowIso());
        }),

      deleteCalTab: (p, who) => edit(who, (list, me) => deleteTab(list, me.userId, tabOf(p.id).id, ctx.nowIso())),
    },
  };
};
