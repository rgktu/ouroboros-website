export function isoWeek(date: Date) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  day.setUTCDate(day.getUTCDate() + 3 - ((day.getUTCDay() + 6) % 7));
  const year = day.getUTCFullYear();
  return { year, week: Math.ceil(((day.getTime() - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7) };
}
export function weekStart(year: number, week: number) {
  const start = new Date(Date.UTC(year, 0, 4));
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7) + (week - 1) * 7);
  return start;
}
export function currentWeek() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const value = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return isoWeek(new Date(Date.UTC(value('year'), value('month') - 1, value('day'))));
}
export function weekLabel(year: number, week: number) {
  const start = weekStart(year, week);
  const end = new Date(start.getTime() + 6 * 86400000);
  const format = (date: Date, withYear: boolean) =>
    date.toLocaleDateString('de-DE', {
      timeZone: 'UTC',
      day: '2-digit',
      month: '2-digit',
      ...(withYear ? { year: 'numeric' as const } : {}),
    });
  return `KW ${week} · ${format(start, start.getUTCFullYear() !== end.getUTCFullYear())} – ${format(end, true)}`;
}
