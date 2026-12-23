// 탭 달력: 되풀이되는 날을 일정과 따로 넣고 보는 달력(2026-12-23). 미리 들어 있는 달력은 없고 모두 직접 만든다.
// 규칙은 화면과 같은 src/lib/calTabs.ts.
//
// 화면이 부르는 함수(모두 바뀐 두 사람 줄 { members: [...] } 를 돌려준다)
//   setCalDays({ id, item?, partner?, add?, remove? })  날짜 넣고 빼기. item = 찍을 것 id(없으면 첫 번째), partner 면 상대 것에.
//                                                       함께 쓰는 달력(생리 포함)은 빼면 두 사람 것에서 다 빠진다
//   setSticker({ date, emoji, on })                     일정 달력의 날짜 스티커 하나 붙이고 떼기(누가 붙였든 뗄 수 있다)
//   saveCalTab({ tab: { id, name, kind, items?, who?, busy?, hidden? } })  달력 만들기·고치기(색은 서버가 정한다)
//   orderCalTabs({ ids })                               달력 순서 바꾸기
//   deleteCalTab({ id })                                달력 지우기(두 사람이 넣은 날도 같이)
// 상대가 넣은 것도 고칠 수 있다(2026-12-23 사용자: "아내가 입력한 것도 지울 수 있도록"). 폰 알림은 보내지 않는다.
import { ITEM_MAX, ITEM_NAME_MAX, PERIOD_TAB, TAB_DAYS_MAX, TAB_MAX, TAB_NAME_MAX, WORK_TAB, calTabsOf, cleanTab, deleteTab, editSticker, editTabDays, orderTabs, saveTab, tabDays, tabSlots } from '../../src/lib/calTabs.ts';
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
          const item = p.item == null || p.item === '' ? null : String(p.item);
          if (item != null && !(tab.items ?? []).some((x) => x.id === item)) ctx.fail('not_found');
          const target = p.partner ? (list.find((m) => m.userId !== me.userId) ?? ctx.fail('not_found')) : me;
          const changed = editTabDays(list, target.userId, { id: tab.id, item, add: dateList(p.add, 'add'), remove: dateList(p.remove, 'remove') }, today());
          if (changed.some((m) => tabSlots(tab).some((s) => tabDays(m.prefs, s.key).length > TAB_DAYS_MAX))) ctx.fail('bad_input:too_many');
          return changed;
        }),

      setSticker: (p, who) => edit(who, (list, me) => editSticker(list, me.userId, { date: ctx.date(p.date, 'date'), emoji: cleanEmoji(p.emoji), on: p.on !== false })),

      saveCalTab: (p, who) =>
        edit(who, (list, me) => {
          const raw = p.tab ?? {};
          const tabs = calTabsOf(list);
          const id = [WORK_TAB, PERIOD_TAB].includes(raw.id) ? raw.id : ctx.id(raw.id);
          const old = tabs.find((t) => t.id === id);
          const kind = old?.kind ?? (raw.kind === 'period' || id === PERIOD_TAB ? 'period' : 'mark');
          if (!old && id === WORK_TAB) ctx.fail('bad_input:id');
          if (!old && tabs.length >= TAB_MAX) ctx.fail('bad_input:too_many');
          if (!old && kind === 'period' && (id !== PERIOD_TAB || tabs.some((t) => t.kind === 'period'))) ctx.fail('bad_input:kind');
          const items = raw.items == null ? [] : Array.isArray(raw.items) ? raw.items : ctx.fail('bad_input:items');
          if (items.length > ITEM_MAX) ctx.fail('bad_input:too_many');
          const tab = cleanTab(tabs, {
            id,
            name: ctx.text(raw.name, TAB_NAME_MAX, 'name', false),
            kind,
            items: items.map((it) => ({ id: String(it?.id ?? ''), name: ctx.text(it?.name, ITEM_NAME_MAX, 'item', false), rest: it?.rest === true })),
            who: raw.who === 'together' ? 'together' : 'each',
            busy: raw.busy === true,
            hidden: raw.hidden === true,
          });
          return saveTab(list, me.userId, tab ?? ctx.fail('bad_input:name'), ctx.nowIso());
        }),

      orderCalTabs: (p, who) =>
        edit(who, (list, me) => orderTabs(list, me.userId, (Array.isArray(p.ids) ? p.ids : ctx.fail('bad_input:ids')).slice(0, TAB_MAX).map(String), ctx.nowIso())),

      deleteCalTab: (p, who) => edit(who, (list, me) => deleteTab(list, me.userId, tabOf(p.id).id, ctx.nowIso())),
    },
  };
};
