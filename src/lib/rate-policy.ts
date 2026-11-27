import type { RateSnapshot } from './pricing-types';
// Publication eligibility is a cache policy, never a financial freshness override.
export function expectedPublication(now = new Date()) {
  const parts = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
  const date = parts.slice(0,10), time = parts.slice(11,16);
  const day = new Date(date+'T12:00:00Z');
  if (time < '15:35') day.setUTCDate(day.getUTCDate()-1);
  while ([0,6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate()-1);
  return day.toISOString().slice(0,10);
}
export function needsRateCheck(rate: RateSnapshot | null, now = new Date()) {
  if (!rate || !rate.eurValue) return true;
  const age=now.getTime()-Date.parse(rate.fetchedAt);
  return !Number.isFinite(age) || age<0 || (age>=900000 && rate.publishedAt < expectedPublication(now));
}
