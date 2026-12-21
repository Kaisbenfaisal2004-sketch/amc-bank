// A running timer (reading, speaking, writing) remembers on the device when it last counted.
// So time with the screen off still counts when you come back, even if the phone closed the app meanwhile.
// A timer stops only when you pause it or leave its screen.
import { dayKey, msLeftInDay } from './day.js';

const key = kind => 'kais_run_' + kind;
export function keepRun(kind, at, info) { try { localStorage.setItem(key(kind), JSON.stringify(Object.assign({ at }, info || {}))); } catch (e) {} }
export function endRun(kind) { try { localStorage.removeItem(key(kind)); } catch (e) {} }
export function readRun(kind) {
  try { const r = JSON.parse(localStorage.getItem(key(kind))); return r && r.at > 0 && r.at <= Date.now() + 60000 ? r : null; } catch (e) { return null; }
}
// the seconds between two moments, split by the app's day (a new day starts at 5 AM): [[dayKey, seconds], ...]
export function spans(from, to) {
  const out = [];
  let t = from;
  while (t < to) {
    const end = Math.min(to, t + Math.max(1000, msLeftInDay(new Date(t))));
    out.push([dayKey(new Date(t)), (end - t) / 1000]); t = end;
  }
  return out;
}
