// 타임트리에서 내보낸 .ics 를 우리 일정·댓글로 바꾼다 (timetree-exporter 결과 기준)
import ICAL from 'ical.js';
import type { CalEvent, Repeat } from './types';
import type { ImportBundle } from './repo';
import { addDays, newId, pad } from './dates';

const KST_MS = 9 * 3_600_000;

interface LocalStamp {
  date: string;
  time: string | null;
}

/** ICAL.Time → 한국 시간 날짜·시각 */
function toLocal(t: ICAL.Time): LocalStamp {
  if (t.isDate) return { date: `${t.year}-${pad(t.month)}-${pad(t.day)}`, time: null };
  const zone = t.zone as ICAL.Timezone | null;
  const isUtc = zone && (zone === ICAL.Timezone.utcTimezone || zone.tzid === 'UTC' || zone.tzid === 'Z');
  if (isUtc) {
    const ms = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second) + KST_MS;
    const iso = new Date(ms).toISOString();
    return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
  }
  // 시간대가 없거나 Asia/Seoul 이면 적힌 그대로 한국 시간으로 본다
  return { date: `${t.year}-${pad(t.month)}-${pad(t.day)}`, time: `${pad(t.hour)}:${pad(t.minute)}` };
}

function mapRepeat(rrule: ICAL.Recur | null): Repeat {
  if (!rrule) return 'none';
  if (rrule.interval && rrule.interval !== 1) return 'none';
  switch (rrule.freq) {
    case 'WEEKLY':
      return 'weekly';
    case 'MONTHLY':
      return 'monthly';
    case 'YEARLY':
      return 'yearly';
    default:
      return 'none';
  }
}

/** "이름: 내용" 으로 들어온 댓글을 나눈다 */
function splitComment(text: string): { author: string | null; body: string } {
  const m = text.match(/^\s*([^:\n]{1,30}):\s+([\s\S]+)$/);
  if (m) return { author: m[1].trim(), body: m[2].trim() };
  return { author: null, body: text.trim() };
}

export function parseIcs(text: string, categoryId: string | null = null): ImportBundle {
  const root = new ICAL.Component(ICAL.parse(text));
  for (const tz of root.getAllSubcomponents('vtimezone')) {
    try {
      ICAL.TimezoneService.register(new ICAL.Timezone(tz));
    } catch {
      /* 등록 실패는 무시 — 한국 시간으로 본다 */
    }
  }
  const events: CalEvent[] = [];
  const comments: ImportBundle['comments'] = [];
  const now = new Date().toISOString();

  for (const vevent of root.getAllSubcomponents('vevent')) {
    // 반복 일정의 예외 회차(RECURRENCE-ID)는 건너뛴다
    if (vevent.hasProperty('recurrence-id')) continue;
    const ev = new ICAL.Event(vevent);
    if (!ev.startDate) continue;
    const start = toLocal(ev.startDate);
    let endDate = start.date;
    let endTime: string | null = start.time;
    if (ev.endDate) {
      const end = toLocal(ev.endDate);
      if (ev.startDate.isDate) {
        endDate = addDays(end.date, -1); // 하루 종일 일정의 DTEND 는 다음 날
        if (endDate < start.date) endDate = start.date;
      } else {
        endDate = end.date;
        endTime = end.time;
      }
    }
    const rruleProp = vevent.getFirstPropertyValue('rrule') as ICAL.Recur | null;
    const repeat = mapRepeat(rruleProp);
    const uidValue = (vevent.getFirstPropertyValue('uid') as string | null) ?? null;
    const id = newId();
    const title = (ev.summary || '').trim() || '(제목 없음)';
    const memoParts = [ev.description, ev.location ? `장소: ${ev.location}` : '']
      .map((s) => (s ?? '').trim())
      .filter(Boolean);
    events.push({
      id,
      title,
      categoryId,
      startDate: start.date,
      endDate,
      startTime: start.time,
      endTime: start.time ? endTime : null,
      repeat,
      repeatDays: [],
      lunarMonth: null,
      lunarDay: null,
      lunarLeap: false,
      isAnniversary: false,
      memo: memoParts.join('\n'),
      checklist: [],
      sourceUid: uidValue ? `timetree:${uidValue}` : null,
      createdBy: null,
      updatedBy: null,
      createdAt: now,
      updatedAt: now,
    });
    let i = 0;
    for (const prop of vevent.getAllProperties('comment')) {
      const raw = String(prop.getFirstValue() ?? '').trim();
      if (!raw) continue;
      const { author, body } = splitComment(raw);
      comments.push({
        id: newId(),
        eventId: id,
        authorName: author ?? '타임트리',
        body,
        // 순서를 지키려고 1초씩 늘린다
        createdAt: new Date(Date.parse(`${start.date}T00:00:00+09:00`) + i * 1000).toISOString(),
      });
      i++;
    }
  }
  return { events, comments };
}
