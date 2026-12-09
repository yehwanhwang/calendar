import { getHolidayPreset } from '@hyunbinseo/holidays-kr';

// 우주항공청 월력요항 기준 공휴일(대체공휴일 포함). 데이터가 없는 해는 빈 값.
const cache = new Map<number, Record<string, string[]>>();

export async function loadHolidays(year: number): Promise<Record<string, string[]>> {
  const hit = cache.get(year);
  if (hit) return hit;
  let data: Record<string, string[]> = {};
  try {
    data = (await getHolidayPreset(String(year) as never)) as Record<string, string[]>;
  } catch {
    data = {};
  }
  cache.set(year, data);
  return data;
}

export async function loadHolidaysForYears(years: number[]): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const y of Array.from(new Set(years))) Object.assign(out, await loadHolidays(y));
  return out;
}
