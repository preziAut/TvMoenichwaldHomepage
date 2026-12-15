import type { CollectionEntry } from 'astro:content';

type EventDate = CollectionEntry<'termine'>['data'];
const viennaDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Vienna' });

// Calendar entries contain Austrian local wall times, including all-day ranges.
export function calendarStatus(event: EventDate, today = viennaDay.format(new Date())) {
  if (event.end.slice(0, 10) < today) return 'Archiv';
  if (event.start.slice(0, 10) > today) return 'Kommender Termin';
  return 'Heute';
}

export function calendarDate(event: EventDate) {
  const formatDay = (value: string) => value.slice(0, 10).split('-').reverse().join('.');
  const start = formatDay(event.start);
  const end = formatDay(event.end);
  const from = event.start.slice(11, 16);
  const until = event.end.slice(11, 16);
  if (event.allDay) return start === end ? start : start + ' – ' + end;
  if (start !== end) return start + ' · ' + from + ' Uhr – ' + end + ' · ' + until + ' Uhr';
  return start + ' · ' + (from === until ? from : from + '–' + until) + ' Uhr';
}
