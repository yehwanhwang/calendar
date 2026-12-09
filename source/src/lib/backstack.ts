// 뒤로 버튼(안드로이드)·Esc 키로 닫을 것들의 쌓임.
// 시트·확인 창·펼친 그날 목록처럼 화면 위에 열린 것을 먼저 닫고, 없으면 화면을 되돌린다.
import { useEffect, useRef } from 'react';

const stack: Array<{ close: () => void }> = [];

/** 열려 있는 동안(active) 뒤로 버튼이 이것부터 닫게 한다 */
export function useBackClose(active: boolean, close: () => void) {
  const ref = useRef(close);
  ref.current = close;
  useEffect(() => {
    if (!active) return;
    const entry = { close: () => ref.current() };
    stack.push(entry);
    return () => {
      const i = stack.lastIndexOf(entry);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [active]);
}

/** 맨 위에 열린 것을 닫았으면 true */
export function closeTop(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top.close();
  return true;
}

if (typeof window !== 'undefined') {
  // 컴퓨터에서 Esc 로도 닫는다
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && closeTop()) e.preventDefault();
  });
}
