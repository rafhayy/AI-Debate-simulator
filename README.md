# DebateArena AI

**Think Critically. Speak Confidently. Debate Intelligently.**

DebateArena AI is an intelligent, full-stack voice and text debate simulator built with **React**, **TypeScript**, **Tailwind CSS v4**, **Express**, **WebSockets**, and free-tier **Google Gemini** models (`gemini-3.5-flash-lite` and `gemini-4-live`). All debate records, coaching reports, and user preferences are stored locally in the browser—no paid databases, subscriptions, or billing required.

---

## Core Features

1. **Dual-Theme Professional Workspace**: Obsidian-indigo dark theme, crisp light theme, and system-sync theme with collapsible sidebar navigation, reduced-motion toggle, and responsive desktop/mobile layouts.
2. **Text Debate Arena** (`gemini-3.5-flash-lite`): Multi-round AI counterarguments assigned strictly to the opposite side, 6 distinct opponent personalities (*Professor, Lawyer, Philosopher, Challenger, Friendly Coach, Expert Debater*), 4 difficulty levels (*Beginner, Intermediate, Advanced, Expert*), 30-second client timeout with retry, duplicate-submission prevention, and full local persistence.
3. **Real-Time Two-Way Voice Debate Arena** (`gemini-4-live` + free Browser Voice fallback): Native bi-directional PCM audio streaming (`16kHz` input / `24kHz` output) over WebSocket (`/api/voice/live`), live speech detection, interruption/barge-in, animated audio-reactive AI orb, waveforms, live transcripts for both speakers, and mute/pause controls.
4. **Intelligent Argument Evaluation Engine**: Independent neutral AI judge scoring every substantive user argument out of 100 across 5 categories (*Logical Reasoning /25, Evidence & Support /20, Relevance /20, Clarity & Structure /15, Rebuttal Effectiveness /20*), with opening-statement normalization, logical fallacy detection (10 categories), and cross-round contradiction detection.
5. **Adaptive Difficulty, Personalized AI Coach & Perspective Switching**:
   - Optional **Adaptive Difficulty** adjusts the opponent by at most **1 level per round** based on the average of the latest two evaluated substantive arguments (`0–39` Beginner, `40–59` Intermediate, `60–79` Advanced, `80–100` Expert). Applies safely at round boundaries in Voice Mode without interrupting live audio.
   - Independent **Personalized AI Debate Coach** produces recommendations, recurring fallacy advice, strongest/weakest skill analysis, rebuttal tips, practice drills, stance-locked stronger argument examples, and next-debate improvement plans using existing evaluation digests.
   - **Perspective Switching** lets you practice defending the opposite side of a completed motion while preserving the original debate untouched in History.
6. **Live Performance Analytics & History Filters**: Interactive dashboard and analytics powered strictly by genuine saved debates and evaluations—timeframe (`7d / 30d / All`), mode (`Text / Voice`), status, and difficulty filters; score progression chart; rubric averages; strongest/weakest skill insights; recurring logical fallacy counts; and opponent/difficulty breakdowns.
7. **Downloadable PDF Reports & Local Backup**:
   - Code-split client-side **PDF export** (via `jsPDF`, MIT licensed) for **individual debates** (KPIs, rubric bars, adaptive log, AI coaching, full annotated transcript) and **overall analytics**.
   - **Export JSON** & **Import JSON** backup/restore in Settings.

---

## System Architecture

```text
+-------------------------------------------------------------------+
|                     Browser Client (React + Vite)                 |
|  Landing | Dashboard | Configure | TextArena | VoiceArena         |
|  Analytics | History | Settings  | PDF Export (jsPDF, lazy)       |
|  Local Persistence: localStorage (sessions, settings, drafts)     |
+------------------+----------------------------------+-------------+
                   | HTTPS / JSON                     | WebSocket
                   | (fetch w/ timeout & abort)       | PCM 16k/24k
                   v                                  v
+-------------------------------------------------------------------+
|              Express + ws Backend Server (server.ts)              |
|  API Key stays strictly server-side (process.env.GEMINI_API_KEY)  |
|                                                                   |
|  GET  /api/debate/health    -> Config & model readiness           |
|  POST /api/debate/turn      -> AI opponent counterargument        |
|  POST /api/debate/evaluate  -> Neutral 5-category rubric judge    |
|  POST /api/debate/coach     -> Personalized AI debate coach       |
|  GET  /api/voice/health     -> Gemini Live readiness              |
|  WS   /api/voice/live       -> Bi-directional Gemini Live bridge  |
+------------------+----------------------------------+-------------+
                   | @google/genai SDK                | Live WS
                   v                                  v
       +-----------------------+          +-----------------------+
       | gemini-3.5-flash-lite |          |     gemini-4-live     |
       | Text, Judge & Coach   |          |  Native Real-Time     |
       | (Free Tier API)       |          |  Audio (Free Tier)    |
       +-----------------------+          +-----------------------+
```

---

## Project Structure

```text
.
├── .env.example                 # Environment variable template (no secrets)
├── index.html                   # App HTML entry point
├── package.json                 # Scripts & dependencies
├── server.ts                    # Express API + WebSocket voice bridge + Vite dev/static host
├── server/
│   ├── debatePrompts.ts         # Text & Voice system prompts, 6 personalities, 4 difficulties
│   ├── evaluationPrompt.ts      # Neutral argument judge schema & prompts
│   └── coachPrompt.ts           # Independent AI coach schema & stance-locked prompt rules
├── src/
│   ├── App.tsx                  # Route shell, theme, settings, session management
│   ├── components/
│   │   ├── AnalyticsView.tsx    # Filterable analytics, breakdowns & PDF export
│   │   ├── CoachAndSummaryPanel.tsx # Final summary, skill bars, adaptive log & AI coach UI
│   │   ├── ConfigureView.tsx    # Motion setup, personality, rounds & adaptive toggle
│   │   ├── DashboardView.tsx    # Workspace overview & trajectory
│   │   ├── EvaluationPanel.tsx  # Score ring, fallacy & contradiction details
│   │   ├── HistoryView.tsx      # Search/filters, transcript inspector, PDF & perspective switch
│   │   ├── SettingsView.tsx     # Themes, defaults, audio scan, PDF/JSON export & import
│   │   ├── TextArenaView.tsx    # Real-time text debate arena
│   │   └── VoiceArenaView.tsx   # Gemini Live native audio arena + browser fallback
│   ├── constants/debate.ts      # Options, defaults, helpers & storage keys
│   ├── services/                # Typed client API wrappers (debate, evaluate, coach)
│   ├── types/debate.ts          # Shared TypeScript interfaces
│   └── utils/
│       ├── adaptiveDifficulty.ts # Pure adaptive logic & final summary math
│       ├── pcmAudio.ts          # Web Audio PCM capture & streaming player
│       └── pdfExport.ts         # Lazy-loaded jsPDF individual & overall report generator
└── vite.config.ts               # Vite build configuration
```

---

## Local Development Setup

### Prerequisites
- **Node.js** `>= 20.18` (Node `22.x` recommended)
- **npm** `>= 10`
- A free **Gemini API Key** from [Google AI Studio](https://aistudio.google.com/apikey)

### Steps
1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Open `.env` and set `GEMINI_API_KEY` to your free-tier key. Never commit `.env`.
3. **Run in development mode** (Express API + WebSocket voice bridge + Vite dev middleware on port `3000`):
   ```bash
   npm run dev
   ```
4. **Open in browser:**
   Navigate to [http://localhost:3000](http://localhost:3000).

### Production Build & Type Check
```bash
npm run lint    # Runs tsc --noEmit
npm run build   # Builds frontend bundle into ./dist
```
To run the compiled production server locally:
```bash
NODE_ENV=production npx tsx server.ts
```
*(Or `NODE_ENV=production node server.ts` on Node.js 22.18+ with native TypeScript execution.)*

---

## Source Code Export

- **From Google AI Studio**: Use the **Export / Download** option or **Sync to GitHub** action in the workspace menu to save the complete source code locally or push it to a Git repository.
- **Data Backup**: Use **Settings → Export JSON** to back up all local debates and preferences, and **Import JSON** to restore them on another browser or device.

---

## Free Deployment Guide

Because DebateArena AI uses a Node/Express server (`server.ts`) for secure API key handling and WebSocket voice proxying, deploy it to a **free Node-compatible host** (do **not** deploy as static-only files, or `/api/*` routes and `/api/voice/live` will not run):

### Option A: Render (Free Web Service)
1. Push this repository to GitHub (ensure `.env` is ignored via `.gitignore`).
2. Create a new **Web Service** on [Render](https://render.com) connected to your repo.
3. Configure:
   - **Runtime**: Node
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `NODE_ENV=production npx tsx server.ts`
4. Add Environment Variable: `GEMINI_API_KEY` = your Google AI Studio key.
5. Deploy! Render provides HTTPS and WebSocket support automatically on its free tier *(note: free services may spin down after inactivity).*

### Option B: Railway / Fly.io / Self-Hosted VPS
1. Set `GEMINI_API_KEY` and `NODE_ENV=production` in the platform's secret variables.
2. Build with `npm install && npm run build`.
3. Start with `npx tsx server.ts` (listens on `process.env.PORT || 3000`).

---

## Security & Free-Tier Notes
- `GEMINI_API_KEY` is never exposed to the browser bundle and is validated only server-side.
- All user data, debate transcripts, evaluations, and coaching reports stay strictly in browser `localStorage` unless you export them manually.
- PDF generation runs 100% client-side using `jsPDF` (no paid cloud PDF service).
- No fake scores, placeholder chart curves, hardcoded AI replies, or fabricated citations are generated anywhere.

## License
Built with open-source, free-tier technologies (React, Vite, Tailwind CSS, Express, ws, Lucide, jsPDF, and `@google/genai`).
