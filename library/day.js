// When a new day starts in reading, speaking and writing: 5:00 AM on this device's clock, not midnight.
// Time from midnight to 4:59 AM still counts for the day before (same as the Notion daily table).
export const DAY_START_HOUR = 5;
const pad = n => String(n).padStart(2, '0');
// One-off late day ends, each asked for that day only: the day ends at 7:00 AM instead of 5:00 AM.
// 21 Dec 2026: the day of 20 Dec ends at 7:00 AM on 21 Dec. 31 Dec 2026: the day of 30 Dec ends at 7:00 AM on 31 Dec.
// 1 Jan 2027: the day of 31 Dec ends at 7:00 AM on 1 Jan.
// Each change covers only its own morning; after it the usual 5:00 AM start is back.
const LATE = [[2026, 11, 21], [2026, 11, 31], [2027, 0, 1]].map(([y, m, d]) => ({ from: new Date(y, m, d, DAY_START_HOUR).getTime(), to: new Date(y, m, d, 7).getTime() }));
const lateAt = t => LATE.find(x => t >= x.from && t < x.to);
const isLate = t => !!lateAt(t);
// the moment moved back by 5 hours, so its calendar date is the app's day
export const appDate = (d = new Date()) => new Date(d.getTime() - (isLate(d.getTime()) ? 7 : DAY_START_HOUR) * 3600 * 1000);
// 'YYYY-MM-DD' of a date as it is (use on dates already moved by appDate)
export const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
// the app's day for a moment: 'YYYY-MM-DD'
export const dayKey = (d = new Date()) => ymd(appDate(d));
// milliseconds until the next 5:00 AM, when the app's day ends
export function msLeftInDay(now = new Date()) {
  const t = now.getTime(), L = LATE.find(x => t >= x.from - 24 * 3600 * 1000 && t < x.to); if (L) return L.to - t;   // a day that ends at 7 AM
  const end = new Date(now); end.setHours(DAY_START_HOUR, 0, 0, 0);
  if (end <= now) end.setDate(end.getDate() + 1);
  return end - now;
}
