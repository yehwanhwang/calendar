import { describe, expect, it } from 'vitest';
import { parseIcs } from './ics';

const sample = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//TimeTree Exporter//EN',
  'BEGIN:VEVENT',
  'UID:abc-123',
  'SUMMARY:성수동 브런치',
  'DTSTART:20261205T020000Z',
  'DTEND:20261205T040000Z',
  'DESCRIPTION:예약 11시',
  'COMMENT:아내: 3번 출구에서 봐요',
  'COMMENT:좋아요',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:trip-1',
  'SUMMARY:제주 여행',
  'DTSTART;VALUE=DATE:20261224',
  'DTEND;VALUE=DATE:20261228',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:weekly-1',
  'SUMMARY:분리수거',
  'DTSTART;TZID=Asia/Seoul:20261201T210000',
  'DTEND;TZID=Asia/Seoul:20261201T213000',
  'RRULE:FREQ=WEEKLY',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('parseIcs', () => {
  it('turns TimeTree events and comments into ours', () => {
    const { events, comments } = parseIcs(sample, 'cat-both');
    expect(events).toHaveLength(3);
    const [brunch, trip, weekly] = events;
    expect(brunch).toMatchObject({ categoryId: 'cat-both', title: '성수동 브런치', startDate: '2026-12-05', startTime: '11:00', endTime: '13:00', memo: '예약 11시', sourceUid: 'timetree:abc-123' });
    expect(trip).toMatchObject({ startDate: '2026-12-24', endDate: '2026-12-27', startTime: null });
    expect(weekly).toMatchObject({ repeat: 'weekly', startTime: '21:00', endTime: '21:30' });
    expect(comments).toHaveLength(2);
    expect(comments[0]).toMatchObject({ eventId: brunch.id, authorName: '아내', body: '3번 출구에서 봐요' });
    expect(comments[1]).toMatchObject({ authorName: '타임트리', body: '좋아요' });
  });
});
