import { useEffect, useState } from 'react';
import { todayLocal } from './dates';

/** 오늘(이 기기 시계). 화면을 켜 둔 채 자정이 지나거나 며칠 뒤 다시 돌아와도 바뀐다 */
export function useToday(): string {
  const [today, setToday] = useState(() => todayLocal());
  useEffect(() => {
    let timer: number | undefined;
    const check = () => {
      setToday(todayLocal());
      const next = new Date();
      next.setHours(24, 0, 1, 0);
      window.clearTimeout(timer);
      timer = window.setTimeout(check, next.getTime() - Date.now());
    };
    const seen = () => !document.hidden && check();
    check();
    document.addEventListener('visibilitychange', seen);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', seen);
    };
  }, []);
  return today;
}
