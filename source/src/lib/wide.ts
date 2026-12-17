import { useEffect, useState } from 'react';

/**
 * 넓은 화면(컴퓨터 브라우저): 왼쪽 메뉴 + 가운데 큰 달력 + 오른쪽 패널.
 * 이보다 좁으면(폰·앱·좁은 창) 지금처럼 폰 화면 하나로 보인다.
 */
export const WIDE_QUERY = '(min-width: 900px)';

function matches(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.(WIDE_QUERY).matches === true;
}

export function useWide(): boolean {
  const [wide, setWide] = useState(matches);
  useEffect(() => {
    const mq = window.matchMedia?.(WIDE_QUERY);
    if (!mq) return;
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return wide;
}
