# Reminder Tool

A personal **voice-reminder PWA** that speaks your reminders out loud — e.g. _"Hey Daddy, time to build"_ — built with Next.js. Add a reminder and at the right time the browser says it aloud (Web Speech API) and fires a system notification.

## Features

- 🔊 **Speaks reminders aloud** in a voice of your choice, with an auto-picked **Indian female voice** default that degrades gracefully across devices (and a configurable name).
- ⏰ **Reminder types:** one-off (in N minutes / at a specific time), daily, weekly (pick weekdays), and **repeat-every-N** — with an optional **daily time-window + weekdays** (e.g. _every 2h, 11:00–17:00, Mon–Sat_).
- 🔁 **Robust engine:** level-triggered with a catch-up grace, so a throttled/background tab still delivers the occurrence instead of silently dropping it.
- 📲 **Installable PWA** (manifest + service worker) — works on desktop and mobile.
- 💾 Reminders persist in `localStorage`; no backend required.

## Run locally

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

## Tech

Next.js 16 (App Router) · React 19 · Tailwind CSS v4 · TypeScript.

## Notes

- Speech fires while the tab/PWA is open. Delivering reminders when the app is **fully closed** would require server-side Web Push — the service worker already includes `push`/`notificationclick` handlers as a foundation.
- For crisp English in an Indian accent, install a true English-India voice (e.g. _Veena_) via your OS voice settings; the app auto-upgrades to it.
