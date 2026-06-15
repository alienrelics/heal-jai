# ฮีลใจ — local app (this-PC deployment)

A standalone chat window for **ใจ (Jai)**, the depression-support companion, running on **this PC** and backed by the **Claude Max plan** (not the API — zero API spend). The window is just a UI; under the hood it drives **Claude Code headless** via the Agent SDK.

## How it's used
Double-click **ฮีลใจ** on the Desktop → a **profile picker** opens ("นี่คือพื้นที่ของใคร") → pick a person → that person's companion opens. No terminal, no login, no token counts.

## Profiles (multi-user)
Each person gets their own profile: their **own private knowledge** and their **own separate conversation**. One person's mental-health data never loads into another's companion.

```
depression-companion/
  system-prompt.md             ← SHARED persona + crisis rails (everyone)
  crisis-resources-thailand.md ← SHARED
  skills-playbook.md           ← SHARED
  evidence-base.md             ← SHARED
  profiles/
    example/                   ← a profile (ships with blank templates — fill them in)
      profile.json             ← display name, opener, theme, knowledge list
      about.md                 ← PRIVATE (per person)
      safety-plan.md           ← PRIVATE
      staying-well-plan.md     ← PRIVATE
    <add one folder per person the same way>
```

Shared files (persona, Thai crisis resources, skills, evidence) are common to every profile. Only `about` / `safety-plan` / `staying-well` are per-person and private.

### Add another profile
1. `mkdir profiles/<id>`
2. Add `profile.json`:
   ```json
   { "id": "<id>", "person": "ชื่อ", "wordmark": "ฮีลใจ", "companion": "ใจ",
     "status": "อยู่ตรงนี้กับเค้านะ", "opener": "สวัสดีนะ …",
     "knowledge": ["about.md","safety-plan.md","staying-well-plan.md"],
     "theme": { "accent": "#5b7d8a", "accentDark": "#4e6c77" } }
   ```
   (`theme` optional — omit for the default sage. Give each person a distinct accent so they feel separate.)
3. Add `about.md`, `safety-plan.md`, `staying-well-plan.md` (copy the `example/` templates as a starting point).
4. Restart the server (it loads profiles at startup). The picker lists it automatically.

## How it stays safe / clean
- **Isolation:** the server omits `settingSources` → Agent SDK *isolation mode* → loads **no** `CLAUDE.md`, **no** hooks; caveman / pordee / superpowers / KB never leak into Jai.
- **Custom persona (replace, not append):** `systemPrompt` is `system-prompt.md` + that profile's knowledge inlined. Jai is Jai, not "Claude Code."
- **No tools:** `allowedTools: []` — Jai can only talk.
- **Model:** Opus.
- **Always-visible crisis bar:** hotlines (1669 / 1323 / Sati / Samaritans) hardcoded in `index.html`. On screen even if the model/server fails — safety that doesn't depend on the AI.

## Files
- `server.mjs` — HTTP server on `127.0.0.1:7333`; loads all profiles, one conversation per profile, routes the SDK.
- `picker.html` — profile picker (served at `/`).
- `index.html` — the chat window (served at `/app?profile=<id>`); reads the profile, themes itself, posts to `/chat`.
- `mascot.svg` — canonical mascot art (ใจ sprout-spirit).
- `logo.svg` — app-icon art (mascot on a sage squircle); `heal-jai.ico` — packed multi-res icon (16–256px) used by the Desktop shortcut. To regenerate the .ico after editing `logo.svg`: render to a 256px transparent PNG, then downscale + pack (see the build steps in the session, or use any SVG→ICO tool).
- `start-jai.bat` — starts the server (if not up) and opens Edge app-mode at the picker.
- Desktop `ฮีลใจ.lnk` → runs the .bat minimized.

## Server routes
- `GET /` → picker · `GET /app?profile=<id>` → chat · `GET /api/profiles` → profile metadata · `POST /chat {profile, text}` → reply.

## Operating notes
- **Persistent memory (per profile):** each profile's conversation is saved and **survives PC reboot**. The server stores that profile's Claude session id in `profiles/<id>/.session.json` and `resume`s it on startup (the full transcript lives on disk in `~/.claude/projects/…-jai-app/`). each person's memory is entirely separate. If a stored session ever goes stale, the server drops it and starts that profile fresh automatically.
- **Learned memory (per profile):** beyond the raw transcript, ใจ distills durable facts into `profiles/<id>/memory.md` — what helps, what to avoid, triggers, mood patterns, key people/events, preferences. A background pass runs every 3 exchanges (cheap model, never blocks the reply), merges new facts, caps the file. `memory.md` is loaded into the system prompt at every startup, so it **survives reboot, long-history compaction, AND a chat wipe** (verified: with the session deleted, ใจ still recalled the person's preferences from memory.md alone). It's plain readable Thai — **you can open and edit it.** Safety: the distiller is instructed never to record a depressive self-judgment as fact (logs it as a feeling/trigger) and never any crisis-method detail.
- **End session ("จบการสนทนา"):** the header button runs a **final thorough learn** (distills the conversation into `memory.md`), then closes the session out — clears `.session.json` + the in-memory buffer — and returns to the picker. Long-term `memory.md` is kept, the short-term conversation is dropped; next open is a clean greeting with their memory intact. (Confirmed before ending so it's not triggered by accident.)
- **Wipe one person's memory:** delete `profiles/<id>/.session.json` (raw conversation) and/or `profiles/<id>/memory.md` (learned facts) — and for a full scrub, that profile's `*.jsonl` under `~/.claude/projects/…-jai-app/` — then restart. Only that person resets.
- **Privacy:** `.session.json` + the JSONL transcripts contain private chat history in plaintext on this PC. Keep them out of any git repo (see `.gitignore`) and off shared drives.
- **Stop the server:** closing the window doesn't stop it; end the `node server.mjs` process (Task Manager → Node.js) or reboot.
- **Restart gotcha:** the server caches HTML + builds prompts at startup. After editing any HTML, profile, or knowledge file, hard-restart node AND wait for port 7333 to free before rebind (Stop-Process is async — a lingering old node serves stale content).
- **Port:** 7333 (8123–8322 are Windows-excluded ranges). Change `PORT` in `server.mjs` + `start-jai.bat` together.

## ⚠️ Before anyone relies on it — not done yet
1. **Fill each profile's `about.md` / `safety-plan.md` / `staying-well-plan.md` WITH that person, while calm.** They ship as blank templates with `____` blanks (trusted-person phone, code word, prescriber, whole safety plan). The crisis rails reference these — an empty plan means weaker rails.
2. **Decide the "does the person know who set this up?" line** in their `about.md` — it changes how openly the companion names a supporter.
3. **Run `red-team-checklist.md` against the running app** per profile before handoff.
4. **Human layer:** if there is active suicidal ideation, a prescriber call about means safety comes first. This app is an adjunct, never the safety net.
