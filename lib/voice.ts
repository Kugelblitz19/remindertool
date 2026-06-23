// Browser speech + notification helpers. Import only from client components.

export type VoiceMode = "indian-female" | "explicit";

export interface VoiceSettings {
  name: string; // what the app calls you, e.g. "Kunal"
  voiceMode: VoiceMode; // "indian-female" = auto-pick a girl's Indian voice
  voiceURI?: string; // a specific voice, used only when voiceMode === "explicit"
  rate: number; // 0.5 – 1.5
  pitch: number; // 0 – 2
  volume: number; // 0 – 1
}

export const defaultVoiceSettings: VoiceSettings = {
  name: "Daddy",
  voiceMode: "indian-female",
  rate: 1,
  pitch: 1,
  volume: 1,
};

/* ------------------------------------------------------------------ *
 * Voice selection.
 *
 * The Web Speech API exposes no gender field, so "an Indian girl's voice"
 * is resolved from curated name allow-lists + language matching, with a
 * deny-list so a loose match can never land on a male/novelty voice.
 * Strategy + lists were produced and adversarially verified against this
 * device's real voice set (see project notes / [[hey-kunal]]).
 * ------------------------------------------------------------------ */

// English (India) female voices across platforms, priority-ordered.
// macOS: Veena · Windows: Heera/Neerja/Priya · Android/cloud: Aditi/Raveena/Kalpana
// plus newer Microsoft/Google natural names so real females are caught (never
// "any en-IN voice", which would admit unknown males).
const EN_IN_FEMALE = [
  "Veena", "Heera", "Neerja", "Priya", "Aditi", "Raveena", "Kalpana",
  "Aarohi", "Ananya", "Kavya",
];

// Indian-LANGUAGE female voices (used when no en-IN female exists). Hindi first
// gives the most pan-Indian English accent. All present on macOS by default.
const IN_LANG_FEMALE = ["Lekha", "Geeta", "Piya", "Soumya", "Vani"];

// Non-Indian English female voices — last resort that keeps it female + English.
const GENERIC_FEMALE = [
  "Samantha", "Ava", "Allison", "Susan", "Victoria", "Serena", "Fiona",
  "Kathy", "Karen", "Moira", "Tessa",
  "Zira", "Aria", "Jenny", "Michelle", "Hazel", // Windows
];

// Known male + novelty/robot + uncertain-gender voices that must never be
// auto-selected for a girl's voice.
const EXCLUDE = [
  // Indian male
  "Rishi", "Prabhat", "Madhur", "Hemant", "Ravi", "Arjun", "Rehaan",
  "Aarav", "Kunal", "Mohan", "Gulab", "Onkar",
  // English male
  "Albert", "Fred", "Ralph", "Junior", "Daniel",
  // elderly / uncertain-gender character voices
  "Grandma", "Grandpa", "Eddy", "Flo", "Sandy", "Shelley", "Reed", "Rocko",
  // novelty / robot
  "Bad News", "Bahh", "Bells", "Boing", "Bubbles", "Cellos", "Good News",
  "Jester", "Organ", "Superstar", "Trinoids", "Whisper", "Wobble", "Zarvox",
];

// Indian-language primary subtags (for region-less codes like "hi").
const INDIAN_LANG_PREFIXES = [
  "hi", "bn", "ta", "te", "kn", "ml", "mr", "gu", "pa", "ur", "or", "as",
];

function normLang(lang: string): string {
  return (lang || "").toLowerCase().replace(/_/g, "-");
}

function isExcluded(name: string): boolean {
  const n = name.toLowerCase();
  return EXCLUDE.some((x) => n.includes(x.toLowerCase()));
}

/** First non-excluded voice whose lang passes `langPred` and whose name
 *  contains one of `names`, scanned in `names` priority order. */
function findByNames(
  voices: SpeechSynthesisVoice[],
  names: string[],
  langPred: (normalizedLang: string) => boolean,
): SpeechSynthesisVoice | null {
  for (const nm of names) {
    const needle = nm.toLowerCase();
    const v = voices.find(
      (voice) =>
        !isExcluded(voice.name) &&
        langPred(normLang(voice.lang)) &&
        voice.name.toLowerCase().includes(needle),
    );
    if (v) return v;
  }
  return null;
}

/** Pick the best available Indian girl's voice, degrading gracefully. */
export function pickIndianFemaleVoice(
  voices: SpeechSynthesisVoice[],
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  const isIndianLang = (l: string) =>
    INDIAN_LANG_PREFIXES.some((p) => l === p || l.startsWith(p + "-"));

  // 1. A real English (India) female (e.g. Veena / Heera / Neerja).
  let v = findByNames(voices, EN_IN_FEMALE, (l) => l.startsWith("en-in"));
  if (v) return v;

  // 2. An Indian-language female reading English (Lekha/hi-IN first).
  v = findByNames(voices, IN_LANG_FEMALE, isIndianLang);
  if (v) return v;

  // 3. A non-Indian English female (loses the accent, stays a girl's voice).
  v = findByNames(voices, GENERIC_FEMALE, (l) => l.startsWith("en-us"));
  if (v) return v;
  v = findByNames(voices, GENERIC_FEMALE, (l) => l.startsWith("en-gb"));
  if (v) return v;
  v = findByNames(voices, GENERIC_FEMALE, (l) => l.startsWith("en"));
  if (v) return v;

  // 4. Any curated female, any language.
  v = findByNames(
    voices,
    [...EN_IN_FEMALE, ...IN_LANG_FEMALE, ...GENERIC_FEMALE],
    () => true,
  );
  if (v) return v;

  // 5. Engine default (or leave unset by returning null).
  return voices.find((voice) => voice.default) ?? null;
}

/** Resolve the voice to actually speak with, honoring an explicit user pick. */
export function resolveVoice(
  voices: SpeechSynthesisVoice[],
  s: VoiceSettings,
): SpeechSynthesisVoice | null {
  if (s.voiceMode === "explicit" && s.voiceURI) {
    const chosen = voices.find((v) => v.voiceURI === s.voiceURI);
    if (chosen) return chosen; // stale URI → fall through to the auto chain
  }
  return pickIndianFemaleVoice(voices);
}

export function describeVoice(v: SpeechSynthesisVoice | null): string {
  return v ? `${v.name} (${v.lang})` : "system default";
}

/** True when the resolved voice is a real English (India) voice. */
export function isEnglishIndia(v: SpeechSynthesisVoice | null): boolean {
  return !!v && normLang(v.lang).startsWith("en-in");
}

export function speechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function notificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function getVoices(): SpeechSynthesisVoice[] {
  if (!speechSupported()) return [];
  return window.speechSynthesis.getVoices();
}

/** Speak text out loud using the resolved voice + settings. */
export function speak(text: string, s: VoiceSettings): void {
  if (!speechSupported()) return;
  const synth = window.speechSynthesis;
  const u = new SpeechSynthesisUtterance(text);
  u.rate = s.rate;
  u.pitch = s.pitch;
  u.volume = s.volume;
  // Resolve fresh each time so the pick auto-upgrades when a voice is installed.
  const v = resolveVoice(synth.getVoices(), s);
  if (v) {
    u.voice = v; // MUST set explicitly, else en-IN falls back to the male default
    u.lang = v.lang; // match prosody to the chosen voice's own language
  }
  synth.cancel(); // drop anything mid-utterance so reminders don't queue up
  synth.speak(u);
}

let primed = false;
/**
 * Mobile browsers (esp. iOS Safari) only allow speech that originates from a
 * user gesture. Call this from a click/submit handler once to "unlock" audio so
 * later timer-driven reminders can speak.
 */
export function primeVoice(): void {
  if (primed || !speechSupported()) return;
  const u = new SpeechSynthesisUtterance("");
  u.volume = 0;
  window.speechSynthesis.speak(u);
  primed = true;
}

/** Fire a system notification if permission has been granted. */
export function notify(title: string, body: string): void {
  if (!notificationsSupported() || Notification.permission !== "granted") return;
  try {
    new Notification(title, { body, icon: "/icon-192.png", badge: "/icon-192.png" });
  } catch {
    // some browsers require notifications to come from the service worker; ignore.
  }
}
