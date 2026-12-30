import { useState } from 'react';
import { go, useStore } from '../store';
import type { Category, ColorName, Member, Who } from '../lib/types';
import { COLORS, ROLE_PAIR, isEventCat, ownerLabel } from '../lib/types';
import { PARTNER_TODOS } from '../lib/prepTodos';
import { partnerCall } from '../lib/brand';
import { newId } from '../lib/dates';
import { Dot, Icon, Segmented, Sheet, Switch, TintButton } from './ui';

const COLOR_LABEL: Record<ColorName, string> = {
  red: '빨강',
  orange: '주황',
  yellow: '노랑',
  green: '초록',
  mint: '민트',
  teal: '청록',
  blue: '파랑',
  indigo: '남색',
  purple: '보라',
  pink: '분홍',
  brown: '갈색',
  gray: '회색',
};

function catSub(c: Category, me: Member | null, partner: Member | null, alone = false): string {
  // 혼자일 때는 누구 일정·상대에게 알림이 뜻이 없어 보이지 않는다
  const parts = [alone ? '' : ownerLabel(c.owner, me, partner)];
  if (!c.notify && !alone) parts.push('알림 끔');
  return parts.filter(Boolean).join(' · ');
}

/** 달력에 보일 카테고리 고르기 (나에게만 적용) */
export function CategoryFilterSheet({ onClose }: { onClose: () => void }) {
  const { categories, hidden, toggleHidden, me, partner, alone } = useStore();
  return (
    <Sheet title="카테고리" onClose={onClose} left={<span />} right={<TintButton bold onClick={onClose}>완료</TintButton>}>
      <div className="group-wrap">
        <div className="group">
          {/* 할 일은 날짜마다 적는 것이라 카테고리로 보이지 않는다 */}
          {categories.filter(isEventCat).map((c) => {
            const on = !hidden.has(c.id);
            return (
              <button key={c.id} type="button" className={`row c-${c.color}`} role="checkbox" aria-checked={on} onClick={() => void toggleHidden(c.id)}>
                <span className={`cat-check ${on ? 'on' : ''}`} aria-hidden="true">
                  {on && <Icon name="check" size={13} weight={2.8} />}
                </span>
                <span className="k">{c.name}</span>
                <span className="v">{catSub(c, me, partner, alone)}</span>
              </button>
            );
          })}
        </div>
        {!alone && (
          <div className="group">
            <button type="button" className="row" role="checkbox" aria-checked={hidden.has(PARTNER_TODOS)} onClick={() => void toggleHidden(PARTNER_TODOS)}>
              <span className={`cat-check ${hidden.has(PARTNER_TODOS) ? 'on' : ''}`} aria-hidden="true">
                {hidden.has(PARTNER_TODOS) && <Icon name="check" size={13} weight={2.8} />}
              </span>
              <span className="k">{partnerCall(partner?.name)} 할 일도 보기</span>
            </button>
          </div>
        )}
        <p className="group-foot">{alone ? '끈 카테고리는 달력에서 가려져요. 다시 켜면 보여요.' : `끈 카테고리는 내 달력에서만 가려져요. ${partnerCall(partner?.name)} 달력에는 그대로 보여요.`}</p>
        <div className="group">
          <button
            type="button"
            className="row blue"
            onClick={() => {
              onClose();
              go('/settings');
            }}
          >
            카테고리 편집
          </button>
        </div>
      </div>
    </Sheet>
  );
}

/** 일정 편집에서 카테고리 고르기 */
export function CategoryPickerSheet({ value, onPick, onClose }: { value: string | null; onPick: (c: Category) => void; onClose: () => void }) {
  const { categories, me, partner, alone } = useStore();
  const list = categories.filter(isEventCat);
  return (
    <Sheet title="카테고리" onClose={onClose}>
      <div className="group-wrap">
        <div className="group">
          {list.map((c) => (
            <button key={c.id} type="button" className={`row c-${c.color}`} role="radio" aria-checked={c.id === value} onClick={() => onPick(c)}>
              <Dot color={c.color} />
              <span className="k">{c.name}</span>
              <span className="v">{catSub(c, me, partner, alone)}</span>
              <span className="check-mark">{c.id === value && <Icon name="check" size={18} weight={2.4} />}</span>
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

/** 새 카테고리. 혼자 쓸 때는 내 것으로 만든다(나중에 한 사람이 들어와도 내 일정으로 남는다) */
export function blankCategory(sort: number, owner: Who = 'both'): Category {
  return { id: newId(), name: '', color: 'blue', owner, kind: 'event', notify: true, sort };
}

/** 새 기본 달력(탭으로 따로 쓰는 카테고리). 되풀이되는 일정을 담는 곳이라 상대 알림은 꺼 둔 채로 시작한다 */
export function blankTabCategory(categories: readonly Category[], owner: Who = 'both'): Category {
  const used = new Set(categories.map((c) => c.color));
  const color = (['blue', 'green', 'orange', 'purple', 'teal', 'pink', 'brown', 'indigo', 'mint', 'yellow'] as ColorName[]).find((c) => !used.has(c)) ?? 'blue';
  return { id: newId(), name: '', color, owner, kind: 'event', notify: false, sort: categories.reduce((n, c) => Math.max(n, c.sort), 0) + 1, tab: true };
}

/** 카테고리 이름·색·누구·알림 고치기. 기본 달력(tab 이 붙은 카테고리)도 이 창으로 만들고 고친다 */
export function CategoryEditorSheet({ category, onClose, onSaved }: { category: Category; onClose: () => void; onSaved?: (id: string) => void }) {
  const { categories, events, repo, reload, showToast, confirm, me, partner, alone } = useStore();
  const partnerName = partner?.name?.trim() || '상대방';
  const isNew = !categories.some((c) => c.id === category.id);
  const [c, setC] = useState<Category>(category);
  const [busy, setBusy] = useState(false);
  // 지울 때 일정을 옮길 곳: 일정 달력의 카테고리(없으면 다른 달력)
  const others = [...categories.filter((x) => x.id !== c.id && isEventCat(x)), ...categories.filter((x) => x.id !== c.id && x.kind === 'event' && x.tab)];
  const what = c.tab ? '달력' : '카테고리';
  const set = (p: Partial<Category>) => setC((x) => ({ ...x, ...p }));

  const save = async () => {
    const name = c.name.trim();
    if (!name) {
      showToast('이름을 적어 주세요.');
      return;
    }
    setBusy(true);
    try {
      await repo.saveCategory({ ...c, name });
      await reload('categories');
      onSaved?.(c.id);
      onClose();
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const to = others.find((x) => x.owner === 'both') ?? others[0];
    if (!to) return;
    const n = events.filter((e) => e.categoryId === c.id).length;
    const msg = c.tab
      ? `'${c.name}' 달력을 지울까요?${n ? ` 일정 ${n}개는 일정 달력의 '${to.name}'로 옮겨져요.` : ''}`
      : n
        ? `'${c.name}'을 지울까요? 일정 ${n}개는 '${to.name}'로 옮겨져요.`
        : `'${c.name}'을 지울까요?`;
    if (!(await confirm(msg))) return;
    setBusy(true);
    try {
      await repo.deleteCategory(c.id, to.id);
      await reload();
      onClose();
    } catch (e) {
      showToast((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Sheet
      title={c.tab ? (isNew ? '기본 달력' : '달력 고치기') : isNew ? '새 카테고리' : '카테고리 편집'}
      onClose={onClose}
      left={<TintButton onClick={onClose}>취소</TintButton>}
      right={
        <TintButton bold disabled={busy || !c.name.trim()} onClick={save}>
          {isNew ? '추가' : '완료'}
        </TintButton>
      }
    >
      <div className="group-wrap">
        <div className="group">
          <label className="row">
            <Dot color={c.color} />
            <input value={c.name} maxLength={c.tab ? 8 : 20} placeholder={c.tab ? '달력 이름 (예: 근무, 운동, 아이)' : '이름 (예: 운동, 출근)'} autoFocus={isNew} aria-label={`${what} 이름`} onChange={(e) => set({ name: e.target.value })} />
          </label>
        </div>

        <p className="group-label">색</p>
        <div className="group">
          <div className="palette" role="radiogroup" aria-label="색">
            {COLORS.map((color: ColorName) => (
              <button
                key={color}
                type="button"
                role="radio"
                aria-checked={c.color === color}
                aria-label={COLOR_LABEL[color]}
                className={`c-${color} ${c.color === color ? 'on' : ''}`}
                onClick={() => set({ color })}
              >
                {c.color === color && <Icon name="check" size={16} weight={2.8} />}
              </button>
            ))}
          </div>
        </div>

        {/* 혼자 쓸 때는 누구 일정인지 나눌 일이 없다 */}
        {!alone && (
          <>
        <p className="group-label">누구 일정</p>
        <div className="group">
          <div className="row-block">
            <Segmented<Who>
              label="누구 일정"
              value={c.owner}
              onChange={(owner) => set({ owner })}
              options={['both', me?.role, partner?.role ?? (me ? ROLE_PAIR[me.role] : undefined)]
                .filter((v): v is string => !!v)
                .map((v) => ({ value: v, label: ownerLabel(v, me, partner) }))}
            />
          </div>
        </div>
        <p className="group-foot">누구의 일정인지 나눠요.</p>
          </>
        )}

        {!alone && (
          <>
            <div className="group">
              <label className="row">
                <span className="k">{partnerName}에게 알림</span>
                <Switch label={`${partnerName}에게 알림`} checked={c.notify} onChange={(notify) => set({ notify })} />
              </label>
            </div>
            <p className="group-foot">끄면 이 {what} 일정은 {partnerCall(partner?.name)}에게 폰 알림이 가지 않고 대화 탭에도 남지 않아요. 출근·운동처럼 늘 반복되는 일정에 좋아요.</p>
          </>
        )}

        {!isNew && others.length > 0 && (
          <div className="group">
            <button type="button" className="row tint" disabled={busy} onClick={remove}>
              {what} 삭제
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
