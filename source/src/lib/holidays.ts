import { getHolidayPreset } from '@hyunbinseo/holidays-kr';

// 우주항공청 월력요항 기준 공휴일(대체공휴일 포함). 데이터가 없는 해는 빈 값.
const cache = new Map<number, Record<string, string[]>>();

// 달력에 흔히 쓰는 이름으로 (법정 명칭 → 평소 부르는 이름). 앱 native-app/tools/gen-data.mjs 와 같게.
const FRIENDLY: [string, string][] = [
  ['기독탄신일', '크리스마스'],
  ['1월 1일', '신정'],
  ['3ㆍ1절', '삼일절'],
  ['제22대국회의원선거', '국회의원 선거'],
  ['제21대 국회의원선거', '국회의원 선거'],
];
export const friendlyHolidayName = (n: string) => FRIENDLY.reduce((s, [a, b]) => s.split(a).join(b), n);

export async function loadHolidays(year: number): Promise<Record<string, string[]>> {
  const hit = cache.get(year);
  if (hit) return hit;
  let data: Record<string, string[]> = {};
  try {
    const raw = (await getHolidayPreset(String(year) as never)) as Record<string, string[]>;
    data = Object.fromEntries(Object.entries(raw).map(([d, names]) => [d, names.map(friendlyHolidayName)]));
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
