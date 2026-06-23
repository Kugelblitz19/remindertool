"use client";

import { useEffect, useRef, useState } from "react";
import {
  type Reminder,
  type ReminderType,
  DOW,
  DOW_LONG,
  applyFired,
  describe,
  formatCountdown,
  isDue,
  nextFire,
  sortByNext,
  toMinutes,
} from "@/lib/reminders";
import {
  type VoiceSettings,
  defaultVoiceSettings,
  describeVoice,
  isEnglishIndia,
  notificationsSupported,
  notify,
  primeVoice,
  resolveVoice,
  speak,
  speechSupported,
} from "@/lib/voice";

const REMINDERS_KEY = "hey-kunal:reminders";
const SETTINGS_KEY = "hey-kunal:settings";

export default function Home() {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [settings, setSettings] = useState<VoiceSettings>(defaultVoiceSettings);
  const [now, setNow] = useState(0);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | "unsupported">(
    "default",
  );
  const [flash, setFlash] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const remindersRef = useRef(reminders);
  const settingsRef = useRef(settings);
  remindersRef.current = reminders;
  settingsRef.current = settings;

  // Load persisted state, voices, notification permission, service worker.
  useEffect(() => {
    try {
      const r = localStorage.getItem(REMINDERS_KEY);
      if (r) setReminders(JSON.parse(r));
      const s = localStorage.getItem(SETTINGS_KEY);
      if (s) setSettings({ ...defaultVoiceSettings, ...JSON.parse(s) });
    } catch {}
    setNotifPerm(notificationsSupported() ? Notification.permission : "unsupported");
    setNow(Date.now());
    setLoaded(true);

    const loadVoices = () => setVoices(window.speechSynthesis?.getVoices() ?? []);
    loadVoices();
    window.speechSynthesis?.addEventListener?.("voiceschanged", loadVoices);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    return () =>
      window.speechSynthesis?.removeEventListener?.("voiceschanged", loadVoices);
  }, []);

  // Persist.
  useEffect(() => {
    if (loaded) localStorage.setItem(REMINDERS_KEY, JSON.stringify(reminders));
  }, [reminders, loaded]);
  useEffect(() => {
    if (loaded) localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [settings, loaded]);

  // The engine: every second, check what's due, speak + notify, and tick the clock.
  useEffect(() => {
    const tick = () => {
      const t = Date.now();
      const list = remindersRef.current;
      const due = list.filter((r) => isDue(r, t));
      if (due.length) {
        for (const r of due) {
          speak(`Hey ${settingsRef.current.name}, ${r.message}`, settingsRef.current);
          notify(`Hey ${settingsRef.current.name}`, r.message);
        }
        const updated = list.map((r) => (isDue(r, t) ? applyFired(r, t) : r));
        remindersRef.current = updated;
        setReminders(updated);
        setFlash(due.map((d) => d.message).join("  •  "));
        window.setTimeout(() => setFlash(null), 6000);
      }
      setNow(t);
    };
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  const addReminder = (r: Reminder) => {
    primeVoice();
    setReminders((prev) => [r, ...prev]);
  };
  const removeReminder = (id: string) =>
    setReminders((prev) => prev.filter((r) => r.id !== id));
  const toggleReminder = (id: string) =>
    setReminders((prev) =>
      prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)),
    );
  const testReminder = (msg: string) => {
    primeVoice();
    speak(`Hey ${settings.name}, ${msg}`, settings);
  };
  const enableNotifications = async () => {
    if (!notificationsSupported()) return;
    const p = await Notification.requestPermission();
    setNotifPerm(p);
  };

  const sorted = sortByNext(reminders, now || Date.now());
  const activeCount = reminders.filter((r) => r.enabled && !r.done).length;
  const speech = loaded ? speechSupported() : true;
  const resolvedVoice = resolveVoice(voices, settings);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-5 px-4 py-8 sm:py-12">
      <header className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Hey, {settings.name} <span className="inline-block">👋</span>
          </h1>
          <p className="mt-1 text-sm text-white/50">
            Voice reminders, spoken out loud.{" "}
            {activeCount > 0 && (
              <span className="text-violet-300/80">{activeCount} active</span>
            )}
          </p>
        </div>
        <button
          onClick={() => setShowSettings((s) => !s)}
          className="shrink-0 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70 transition hover:bg-white/10"
        >
          ⚙︎ Settings
        </button>
      </header>

      {/* Status / permissions */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {!speech ? (
          <StatusPill ok={false} okLabel="" badLabel="Voice not supported here" />
        ) : resolvedVoice ? (
          <span className="rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 text-emerald-200">
            🗣 {describeVoice(resolvedVoice)}
          </span>
        ) : (
          <StatusPill ok okLabel="Voice ready" badLabel="" />
        )}
        {notifPerm === "granted" ? (
          <StatusPill ok okLabel="Notifications on" badLabel="" />
        ) : notifPerm === "unsupported" ? null : (
          <button
            onClick={enableNotifications}
            className="rounded-full border border-violet-400/30 bg-violet-500/10 px-3 py-1 font-medium text-violet-200 transition hover:bg-violet-500/20"
          >
            Enable notifications
          </button>
        )}
      </div>

      {flash && (
        <div className="animate-pulse rounded-2xl border border-violet-400/40 bg-violet-500/15 px-4 py-3 text-sm text-violet-100">
          🔔 <span className="font-medium">Hey {settings.name},</span> {flash}
        </div>
      )}

      {showSettings && (
        <SettingsPanel
          settings={settings}
          voices={voices}
          resolvedVoice={resolvedVoice}
          onChange={setSettings}
          onTest={() => testReminder("this is what your reminders will sound like.")}
        />
      )}

      <ReminderForm onAdd={addReminder} />

      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-xs font-medium uppercase tracking-wider text-white/40">
          Your reminders
        </h2>
        {loaded && sorted.length === 0 && (
          <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-10 text-center text-sm text-white/40">
            Nothing scheduled yet. Add your first reminder above —
            <br /> it’ll greet you by name when the time comes.
          </div>
        )}
        {sorted.map((r) => (
          <ReminderCard
            key={r.id}
            reminder={r}
            now={now || Date.now()}
            onToggle={() => toggleReminder(r.id)}
            onDelete={() => removeReminder(r.id)}
            onTest={() => testReminder(r.message)}
          />
        ))}
      </section>

      <footer className="mt-2 px-1 text-center text-[11px] leading-relaxed text-white/30">
        Keep this tab open (or install it to your home screen) so reminders can
        speak. Closed-app delivery needs push notifications — the next upgrade.
      </footer>
    </main>
  );
}

/* ----------------------------- Status pill ----------------------------- */

function StatusPill({
  ok,
  okLabel,
  badLabel,
}: {
  ok: boolean;
  okLabel: string;
  badLabel: string;
}) {
  return (
    <span
      className={`rounded-full border px-3 py-1 ${
        ok
          ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
          : "border-amber-400/25 bg-amber-500/10 text-amber-200"
      }`}
    >
      {ok ? `✓ ${okLabel}` : `! ${badLabel}`}
    </span>
  );
}

/* ----------------------------- Add form ----------------------------- */

function toLocalInputValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

const TYPE_TABS: { key: ReminderType; label: string }[] = [
  { key: "once", label: "Once" },
  { key: "daily", label: "Daily" },
  { key: "weekly", label: "Weekly" },
  { key: "interval", label: "Repeat" },
];

function ReminderForm({ onAdd }: { onAdd: (r: Reminder) => void }) {
  const [message, setMessage] = useState("");
  const [type, setType] = useState<ReminderType>("once");
  const [onceMode, setOnceMode] = useState<"in" | "at">("in");
  const [inValue, setInValue] = useState(15);
  const [inUnit, setInUnit] = useState<"min" | "hour">("min");
  const [atValue, setAtValue] = useState("");
  const [time, setTime] = useState("09:00");
  const [days, setDays] = useState<number[]>([]);
  const [everyValue, setEveryValue] = useState(30);
  const [everyUnit, setEveryUnit] = useState<"min" | "hour">("min");
  const [limitHours, setLimitHours] = useState(false);
  const [winStart, setWinStart] = useState("09:00");
  const [winEnd, setWinEnd] = useState("17:00");
  const [winDays, setWinDays] = useState<number[]>([1, 2, 3, 4, 5]);

  // Default the date/time picker on the client to avoid hydration mismatch.
  useEffect(() => {
    setAtValue(toLocalInputValue(Date.now() + 15 * 60_000));
    setDays([new Date().getDay()]);
  }, []);

  const toggleDay = (d: number) =>
    setDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d],
    );
  const toggleWinDay = (d: number) =>
    setWinDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d],
    );

  const winInvalid = limitHours && toMinutes(winStart) >= toMinutes(winEnd);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const msg = message.trim();
    if (!msg) return;
    const id =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const createdAt = Date.now();
    let r: Reminder;

    if (type === "once") {
      let fireAt: number;
      if (onceMode === "in") {
        const mins = inUnit === "hour" ? inValue * 60 : inValue;
        if (mins <= 0) return;
        fireAt = Date.now() + mins * 60_000;
      } else {
        if (!atValue) return;
        fireAt = new Date(atValue).getTime();
        if (Number.isNaN(fireAt)) return;
      }
      r = { id, message: msg, type, fireAt, createdAt, enabled: true };
    } else if (type === "daily") {
      r = { id, message: msg, type, time, createdAt, enabled: true, lastFired: createdAt };
    } else if (type === "weekly") {
      if (!days.length) return;
      r = {
        id,
        message: msg,
        type,
        time,
        days: [...days].sort((a, b) => a - b),
        createdAt,
        enabled: true,
        lastFired: createdAt,
      };
    } else {
      const mins = everyUnit === "hour" ? everyValue * 60 : everyValue;
      if (mins <= 0) return;
      if (limitHours && (!winDays.length || winInvalid)) return;
      r = {
        id,
        message: msg,
        type,
        everyMinutes: mins,
        createdAt,
        enabled: true,
        lastFired: createdAt,
        ...(limitHours
          ? {
              windowStart: winStart,
              windowEnd: winEnd,
              days: [...winDays].sort((a, b) => a - b),
            }
          : {}),
      };
    }
    onAdd(r);
    setMessage("");
  };

  const fieldCls =
    "rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white outline-none transition focus:border-violet-400/60 focus:ring-2 focus:ring-violet-500/20";

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4 shadow-lg shadow-black/20 backdrop-blur"
    >
      <input
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="Remind me to…  (e.g. drink water, stand up, join standup)"
        className={`${fieldCls} text-base`}
        maxLength={140}
        autoComplete="off"
        spellCheck={false}
      />

      {/* Type tabs */}
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-black/30 p-1">
        {TYPE_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setType(t.key)}
            className={`rounded-lg py-2 text-sm font-medium transition ${
              type === t.key
                ? "bg-violet-500 text-white shadow"
                : "text-white/60 hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Type-specific controls */}
      {type === "once" && (
        <div className="flex flex-col gap-3">
          <div className="flex gap-1 text-sm">
            <button
              type="button"
              onClick={() => setOnceMode("in")}
              className={`rounded-lg px-3 py-1.5 ${
                onceMode === "in"
                  ? "bg-white/10 text-white"
                  : "text-white/50 hover:text-white"
              }`}
            >
              In…
            </button>
            <button
              type="button"
              onClick={() => setOnceMode("at")}
              className={`rounded-lg px-3 py-1.5 ${
                onceMode === "at"
                  ? "bg-white/10 text-white"
                  : "text-white/50 hover:text-white"
              }`}
            >
              At a time…
            </button>
          </div>
          {onceMode === "in" ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  value={inValue}
                  onChange={(e) => setInValue(Math.max(1, +e.target.value))}
                  className={`${fieldCls} w-20`}
                />
                <select
                  value={inUnit}
                  onChange={(e) => setInUnit(e.target.value as "min" | "hour")}
                  className={fieldCls}
                >
                  <option value="min">minutes</option>
                  <option value="hour">hours</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { l: "5m", v: 5, u: "min" as const },
                  { l: "15m", v: 15, u: "min" as const },
                  { l: "30m", v: 30, u: "min" as const },
                  { l: "1h", v: 1, u: "hour" as const },
                ].map((q) => (
                  <button
                    key={q.l}
                    type="button"
                    onClick={() => {
                      setInValue(q.v);
                      setInUnit(q.u);
                    }}
                    className="rounded-full border border-white/10 px-3 py-1 text-xs text-white/60 transition hover:border-violet-400/40 hover:text-white"
                  >
                    {q.l}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <input
              type="datetime-local"
              value={atValue}
              onChange={(e) => setAtValue(e.target.value)}
              className={`${fieldCls} [color-scheme:dark]`}
            />
          )}
        </div>
      )}

      {type === "daily" && (
        <label className="flex items-center gap-3 text-sm text-white/60">
          At
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className={`${fieldCls} [color-scheme:dark]`}
          />
          every day
        </label>
      )}

      {type === "weekly" && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days of week">
            {DOW.map((d, i) => (
              <button
                key={d}
                type="button"
                onClick={() => toggleDay(i)}
                aria-pressed={days.includes(i)}
                aria-label={DOW_LONG[i]}
                className={`h-9 w-11 rounded-lg text-xs font-medium transition ${
                  days.includes(i)
                    ? "bg-violet-500 text-white"
                    : "border border-white/10 text-white/50 hover:text-white"
                }`}
              >
                {d}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-3 text-sm text-white/60">
            At
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className={`${fieldCls} [color-scheme:dark]`}
              aria-label="Time"
            />
          </label>
        </div>
      )}

      {type === "interval" && (
        <div className="flex flex-col gap-3">
          <label className="flex items-center gap-2 text-sm text-white/60">
            Every
            <input
              type="number"
              min={1}
              value={everyValue}
              onChange={(e) => setEveryValue(Math.max(1, +e.target.value))}
              className={`${fieldCls} w-20`}
              aria-label="Interval amount"
            />
            <select
              value={everyUnit}
              onChange={(e) => setEveryUnit(e.target.value as "min" | "hour")}
              className={fieldCls}
              aria-label="Interval unit"
            >
              <option value="min">minutes</option>
              <option value="hour">hours</option>
            </select>
          </label>

          <label className="flex items-center gap-2 text-sm text-white/60">
            <input
              type="checkbox"
              checked={limitHours}
              onChange={(e) => setLimitHours(e.target.checked)}
              className="h-4 w-4 accent-violet-500"
            />
            Only during set hours &amp; days
          </label>

          {limitHours && (
            <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-black/20 p-3">
              <label className="flex flex-wrap items-center gap-2 text-sm text-white/60">
                Between
                <input
                  type="time"
                  value={winStart}
                  onChange={(e) => setWinStart(e.target.value)}
                  className={`${fieldCls} [color-scheme:dark]`}
                  aria-label="Window start time"
                />
                and
                <input
                  type="time"
                  value={winEnd}
                  onChange={(e) => setWinEnd(e.target.value)}
                  className={`${fieldCls} [color-scheme:dark]`}
                  aria-label="Window end time"
                />
              </label>
              {winInvalid && (
                <p className="text-xs text-red-300">
                  End time must be after start time.
                </p>
              )}
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days of week">
                {DOW.map((d, i) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleWinDay(i)}
                    aria-pressed={winDays.includes(i)}
                    aria-label={DOW_LONG[i]}
                    className={`h-9 w-11 rounded-lg text-xs font-medium transition ${
                      winDays.includes(i)
                        ? "bg-violet-500 text-white"
                        : "border border-white/10 text-white/50 hover:text-white"
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs" role="group" aria-label="Day presets">
                {[
                  { l: "Mon–Sat", v: [1, 2, 3, 4, 5, 6] },
                  { l: "Weekdays", v: [1, 2, 3, 4, 5] },
                  { l: "Every day", v: [0, 1, 2, 3, 4, 5, 6] },
                ].map((p) => (
                  <button
                    key={p.l}
                    type="button"
                    onClick={() => setWinDays(p.v)}
                    className="rounded-full border border-white/10 px-3 py-1 text-white/60 transition hover:border-violet-400/40 hover:text-white"
                  >
                    {p.l}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={
          !message.trim() ||
          (type === "weekly" && !days.length) ||
          (type === "interval" && limitHours && (!winDays.length || winInvalid))
        }
        className="rounded-xl bg-gradient-to-r from-violet-500 to-indigo-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-900/30 transition hover:from-violet-400 hover:to-indigo-400 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Add reminder
      </button>
    </form>
  );
}

/* ----------------------------- Reminder card ----------------------------- */

function ReminderCard({
  reminder,
  now,
  onToggle,
  onDelete,
  onTest,
}: {
  reminder: Reminder;
  now: number;
  onToggle: () => void;
  onDelete: () => void;
  onTest: () => void;
}) {
  const next = nextFire(reminder, now);
  const isOnceDone = reminder.type === "once" && reminder.done;
  const recurring = reminder.type !== "once";

  let timing: string;
  if (isOnceDone) timing = "Delivered";
  else if (!reminder.enabled) timing = "Paused";
  else if (next == null) timing = "—";
  else timing = `in ${formatCountdown(next - now)}`;

  return (
    <div
      className={`flex items-center gap-3 rounded-2xl border px-4 py-3 transition ${
        reminder.enabled && !isOnceDone
          ? "border-white/10 bg-white/[0.04]"
          : "border-white/5 bg-white/[0.02] opacity-60"
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-white">
          {reminder.message}
        </p>
        <p className="mt-0.5 flex items-center gap-2 text-xs text-white/45">
          <span>{describe(reminder)}</span>
          <span className="text-white/20">·</span>
          <span
            className={
              reminder.enabled && !isOnceDone
                ? next != null && next - now <= 0
                  ? "text-violet-300"
                  : "text-white/60"
                : ""
            }
          >
            {timing}
          </span>
        </p>
      </div>

      <button
        type="button"
        onClick={onTest}
        title="Hear it now"
        className="shrink-0 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-white/55 transition hover:bg-white/10 hover:text-white"
      >
        ▶︎
      </button>
      {recurring && (
        <button
          type="button"
          onClick={onToggle}
          title={reminder.enabled ? "Pause" : "Resume"}
          className="shrink-0 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-white/55 transition hover:bg-white/10 hover:text-white"
        >
          {reminder.enabled ? "❚❚" : "▶"}
        </button>
      )}
      <button
        type="button"
        onClick={onDelete}
        title="Delete"
        className="shrink-0 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-white/40 transition hover:border-red-400/30 hover:bg-red-500/10 hover:text-red-300"
      >
        ✕
      </button>
    </div>
  );
}

/* ----------------------------- Settings ----------------------------- */

function SettingsPanel({
  settings,
  voices,
  resolvedVoice,
  onChange,
  onTest,
}: {
  settings: VoiceSettings;
  voices: SpeechSynthesisVoice[];
  resolvedVoice: SpeechSynthesisVoice | null;
  onChange: (s: VoiceSettings) => void;
  onTest: () => void;
}) {
  const fieldCls =
    "rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white outline-none transition focus:border-violet-400/60";
  const set = (patch: Partial<VoiceSettings>) => onChange({ ...settings, ...patch });

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
      <label className="flex flex-col gap-1.5 text-xs text-white/50">
        Call me
        <input
          value={settings.name}
          onChange={(e) => set({ name: e.target.value || "there" })}
          className={fieldCls}
          maxLength={24}
          autoComplete="off"
          spellCheck={false}
        />
      </label>

      <div className="flex flex-col gap-1.5 text-xs text-white/50">
        <label className="flex flex-col gap-1.5">
          Voice
          <select
            value={settings.voiceMode === "explicit" ? settings.voiceURI ?? "" : "auto"}
            onChange={(e) =>
              e.target.value === "auto"
                ? set({ voiceMode: "indian-female", voiceURI: undefined })
                : set({ voiceMode: "explicit", voiceURI: e.target.value })
            }
            className={fieldCls}
          >
            <option value="auto">Auto — Indian girl voice 🇮🇳</option>
            {voices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
        </label>

        {settings.voiceMode === "indian-female" && (
          <p className="text-white/40">
            Using <span className="text-white/70">{describeVoice(resolvedVoice)}</span>
            {resolvedVoice &&
              !isEnglishIndia(resolvedVoice) &&
              " — closest Indian female available"}
          </p>
        )}

        {settings.voiceMode === "indian-female" &&
          resolvedVoice &&
          !isEnglishIndia(resolvedVoice) && (
            <details className="rounded-lg border border-white/10 bg-black/20 p-3 leading-relaxed text-white/45">
              <summary className="cursor-pointer text-white/60">
                Want a true English (India) girl voice?
              </summary>
              <p className="mt-2">
                No English (India) female voice is installed, so it’s using a Hindi
                female voice (an Indian accent). To add{" "}
                <span className="text-white/70">Veena</span>: System Settings →
                Accessibility → Spoken Content → System Voice →{" "}
                <span className="text-white/70">Manage Voices</span> → English (India) →
                download a female voice, then relaunch your browser. (On newer macOS
                this lives under VoiceOver Utility → Speech → Voices; some builds don’t
                offer it, in which case this Hindi voice is the best available.)
              </p>
            </details>
          )}
      </div>

      <label className="flex flex-col gap-1.5 text-xs text-white/50">
        Speed · {settings.rate.toFixed(2)}×
        <input
          type="range"
          min={0.5}
          max={1.5}
          step={0.05}
          value={settings.rate}
          onChange={(e) => set({ rate: +e.target.value })}
        />
      </label>

      <label className="flex flex-col gap-1.5 text-xs text-white/50">
        Volume · {Math.round(settings.volume * 100)}%
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={settings.volume}
          onChange={(e) => set({ volume: +e.target.value })}
        />
      </label>

      <button
        type="button"
        onClick={onTest}
        className="self-start rounded-lg border border-violet-400/30 bg-violet-500/10 px-4 py-2 text-sm font-medium text-violet-200 transition hover:bg-violet-500/20"
      >
        🔊 Test voice
      </button>
    </div>
  );
}
