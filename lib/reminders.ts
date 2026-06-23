// Pure, framework-free reminder logic. Safe to import from client components.

export type ReminderType = "once" | "daily" | "weekly" | "interval";

export interface Reminder {
  id: string;
  message: string;
  type: ReminderType;
  fireAt?: number; // once: epoch ms
  time?: string; // daily / weekly: "HH:MM" (local)
  days?: number[]; // weekly + windowed interval: 0=Sun .. 6=Sat
  everyMinutes?: number; // interval
  windowStart?: string; // interval: only fire from this "HH:MM" ...
  windowEnd?: string; // interval: ... through this "HH:MM" (inclusive)
  createdAt: number;
  enabled: boolean;
  lastFired?: number;
  done?: boolean; // once: delivered
}

export const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const DOW_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const MIN = 60_000;
// How late a scheduled occurrence may still fire when a tick was delayed — e.g. a
// throttled/background tab only ticks ~once a minute. Past this grace, a missed
// occurrence is skipped rather than firing hours-stale.
const CATCHUP = 5 * MIN;

function parseHHMM(t: string): { h: number; m: number } {
  const [h, m] = t.split(":").map((n) => parseInt(n, 10));
  return { h: h || 0, m: m || 0 };
}

export function toMinutes(hhmm: string): number {
  const { h, m } = parseHHMM(hhmm);
  return h * 60 + m;
}

/** An interval reminder constrained to a daily window + set of weekdays. */
function isWindowed(r: Reminder): boolean {
  return (
    r.type === "interval" &&
    !!r.windowStart &&
    !!r.windowEnd &&
    !!r.days?.length
  );
}

/** Compact label for a set of weekdays, e.g. "Mon–Sat", "Weekdays", "Mon, Wed". */
export function formatDays(days: number[]): string {
  const d = days.slice().sort((a, b) => a - b);
  if (d.length === 7) return "Every day";
  if (d.length === 6 && !d.includes(0)) return "Mon–Sat";
  if (d.length === 5 && d.every((x) => x >= 1 && x <= 5)) return "Weekdays";
  if (d.length === 2 && d.includes(0) && d.includes(6)) return "Weekends";
  return d.map((x) => DOW[x]).join(", ");
}

/** The most recent scheduled occurrence at or before `now`, or null. */
function prevOccurrence(r: Reminder, now: number): number | null {
  switch (r.type) {
    case "daily": {
      if (!r.time) return null;
      const { h, m } = parseHHMM(r.time);
      const d = new Date(now);
      d.setHours(h, m, 0, 0);
      if (d.getTime() > now) d.setDate(d.getDate() - 1);
      return d.getTime();
    }
    case "weekly": {
      if (!r.time || !r.days?.length) return null;
      const { h, m } = parseHHMM(r.time);
      for (let i = 0; i < 8; i++) {
        const cand = new Date(now);
        cand.setDate(cand.getDate() - i);
        cand.setHours(h, m, 0, 0);
        if (r.days.includes(cand.getDay()) && cand.getTime() <= now) {
          return cand.getTime();
        }
      }
      return null;
    }
    case "interval": {
      if (!isWindowed(r) || !r.everyMinutes) return null;
      const start = toMinutes(r.windowStart!);
      const end = toMinutes(r.windowEnd!);
      if (end < start) return null; // inverted window (blocked by the form)
      for (let i = 0; i < 8; i++) {
        const day = new Date(now);
        day.setDate(day.getDate() - i);
        if (!r.days!.includes(day.getDay())) continue;
        let upper: number;
        if (i === 0) {
          const cur = new Date(now).getHours() * 60 + new Date(now).getMinutes();
          if (cur < start) continue; // today's window hasn't opened yet
          upper = Math.min(cur, end);
        } else {
          upper = end;
        }
        const t = start + Math.floor((upper - start) / r.everyMinutes) * r.everyMinutes;
        const occ = new Date(day);
        occ.setHours(Math.floor(t / 60), t % 60, 0, 0);
        if (occ.getTime() <= now) return occ.getTime();
      }
      return null;
    }
    default:
      return null;
  }
}

/** Should this reminder fire on a tick at time `now`? */
export function isDue(r: Reminder, now: number): boolean {
  if (!r.enabled) return false;
  if (r.type === "once") {
    return !r.done && r.fireAt != null && now >= r.fireAt;
  }
  // Free-running interval: fire whenever a full interval has elapsed (this is
  // already level-triggered and catches up after a gap).
  if (r.type === "interval" && !isWindowed(r)) {
    if (!r.everyMinutes) return false;
    return now - (r.lastFired ?? r.createdAt) >= r.everyMinutes * MIN;
  }
  // Daily / weekly / windowed interval: level-triggered. Fire once for the most
  // recent scheduled occurrence if it hasn't been delivered yet and is still
  // within the catch-up grace — robust to a throttled tab dropping ticks.
  const occ = prevOccurrence(r, now);
  if (occ == null) return false;
  return now - occ <= CATCHUP && (r.lastFired ?? 0) < occ;
}

/** State change to apply after a reminder has fired. */
export function applyFired(r: Reminder, now: number): Reminder {
  if (r.type === "once") return { ...r, done: true, enabled: false, lastFired: now };
  return { ...r, lastFired: now };
}

/** Epoch ms of the next time this reminder will speak, or null if never. */
export function nextFire(r: Reminder, now: number): number | null {
  if (!r.enabled) return null;
  switch (r.type) {
    case "once":
      return r.done ? null : r.fireAt ?? null;
    case "daily": {
      if (!r.time) return null;
      const { h, m } = parseHHMM(r.time);
      const next = new Date(now);
      next.setHours(h, m, 0, 0);
      if (next.getTime() <= now) next.setDate(next.getDate() + 1);
      return next.getTime();
    }
    case "weekly": {
      if (!r.time || !r.days?.length) return null;
      const { h, m } = parseHHMM(r.time);
      for (let i = 0; i < 8; i++) {
        const cand = new Date(now);
        cand.setDate(cand.getDate() + i);
        cand.setHours(h, m, 0, 0);
        if (r.days.includes(cand.getDay()) && cand.getTime() > now) {
          return cand.getTime();
        }
      }
      return null;
    }
    case "interval": {
      if (!r.everyMinutes) return null;
      if (isWindowed(r)) {
        const start = toMinutes(r.windowStart!);
        const end = toMinutes(r.windowEnd!);
        for (let i = 0; i < 8; i++) {
          const day = new Date(now);
          day.setDate(day.getDate() + i);
          if (!r.days!.includes(day.getDay())) continue;
          for (let t = start; t <= end; t += r.everyMinutes) {
            const occ = new Date(day);
            occ.setHours(Math.floor(t / 60), t % 60, 0, 0);
            if (occ.getTime() > now) return occ.getTime();
          }
        }
        return null;
      }
      const next = (r.lastFired ?? r.createdAt) + r.everyMinutes * MIN;
      return next <= now ? now : next;
    }
    default:
      return null;
  }
}

export function formatMinutes(n: number): string {
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

/** Human-readable schedule label (the cadence, not the countdown). */
export function describe(r: Reminder): string {
  switch (r.type) {
    case "once":
      return r.done ? "One-time · delivered" : "One-time";
    case "daily":
      return `Every day at ${r.time}`;
    case "weekly":
      return `${formatDays(r.days ?? [])} at ${r.time}`;
    case "interval": {
      const base = `Every ${formatMinutes(r.everyMinutes ?? 0)}`;
      if (isWindowed(r)) {
        return `${base} · ${r.windowStart}–${r.windowEnd} · ${formatDays(r.days!)}`;
      }
      return base;
    }
    default:
      return "";
  }
}

/** Short countdown like "5m 12s", "2h 3m", "1d 4h", or "now". */
export function formatCountdown(ms: number): string {
  if (ms <= 0) return "now";
  const s = Math.round(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}

/** Sort by soonest next fire; finished/disabled sink to the bottom. */
export function sortByNext(list: Reminder[], now: number): Reminder[] {
  return [...list].sort((a, b) => {
    const na = nextFire(a, now);
    const nb = nextFire(b, now);
    if (na == null && nb == null) return b.createdAt - a.createdAt;
    if (na == null) return 1;
    if (nb == null) return -1;
    return na - nb;
  });
}
