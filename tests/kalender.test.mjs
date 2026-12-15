import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarDate, calendarStatus } from '../src/lib/kalender.ts';

test('calendar separates future, current and archived dates across a multi-day event', () => {
  const camp = { start: '2024-07-08T00:00:00', end: '2024-07-12T23:59:59', allDay: true };
  assert.equal(calendarStatus(camp, '2024-07-07'), 'Kommender Termin');
  assert.equal(calendarStatus(camp, '2024-07-08'), 'Heute');
  assert.equal(calendarStatus(camp, '2024-07-12'), 'Heute');
  assert.equal(calendarStatus(camp, '2024-07-13'), 'Archiv');
  assert.equal(calendarDate(camp), '08.07.2024 – 12.07.2024');
});

test('calendar keeps Austrian start and end times and does not repeat the day', () => {
  const match = { start: '2024-07-06T09:00:00', end: '2024-07-06T19:00:00', allDay: false };
  assert.equal(calendarDate(match), '06.07.2024 · 09:00–19:00 Uhr');
  assert.equal(calendarDate({ ...match, allDay: true }), '06.07.2024');
  assert.equal(calendarDate({ ...match, end: '2024-07-07T10:00' }), '06.07.2024 · 09:00 Uhr – 07.07.2024 · 10:00 Uhr');
});
