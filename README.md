# Mempa — Voice-First AI Reading Agent

> **Powered end-to-end by Sarvam AI** · Live at [https://www.mempa.online/readloop](https://www.mempa.online/readloop)

**Mempa** (*Memory Personal Assistant*) is a voice-first AI reading agent designed to change reading habits: **less collecting, more finishing, real memory.**

Instead of summarizing articles you never read or burying you in passive bookmarks and note graphs, Mempa operates your reading desk by voice, catches procrastination early, breaks long books into reachable checkpoints, and learns how you actually finish what you start.

---

## What Makes Mempa Different

- **Voice-First AI Agent (16 Live Workspace Tools):** Not a sidebar chatbot. Mempa stays live across **Today**, **Library**, **Reader**, and **Memory** with <100ms natural **barge-in** (interrupt mid-sentence anytime). Ask it by voice to open a book, highlight an exact sentence verbatim, create checkpoints, reschedule a target, navigate pages, or start a fresh chat session.
- **Hidden Procrastination Detector & Non-Destructive Checkpoints:** Silently tracks repeated deadline slips (`gentle → firm → strict`) and pushes back kindly when you stall—offering to split long books into **non-destructive Checkpoints** (`CP 1..N`) without altering or overwriting your original chapters.
- **Proactive Honest Completion (100% Check-In):** Reaching the last page never fakes "finished." Mempa speaks aloud via Bulbul TTS to ask whether you truly read the book (clearing it from *Continue Reading*) or logs honest partial progress.
- **3-Pillar Personalization Memory:** Replaces confusing knowledge graphs with a transparent, user-editable profile:
  1. **Current Priorities & Goals** — ranks matching reads #1 on Today.
  2. **When You Finish vs. Drop Off** — learns your empirical session patterns and offers checkpoints before you stall.
  3. **Ways of Working & Preferences** — adapts language, tone, check-in timing, and accountability style.
- **Priority-Ranked Backlog Reset & Nested Collections:** Triage overdue books, PDFs, papers, and web links with `Priority match` / `High drop-off risk` signals (*Read Now*, *Commit to Later*, *Keep in Background*, *Archive & Let Go*), while organizing your library into nested collections and subcollections.
- **Built for English, Hinglish & 7 Indian Languages:** Speak naturally and code-mix across English, Hindi, Kannada, Tamil, Telugu, Bengali, and Malayalam.

---

## Sarvam AI Stack Used in Mempa

Mempa orchestrates **6 native Sarvam AI APIs** in production (`bom1` region):

| Sarvam Model / API | Role in Mempa | Backend Route |
|---|---|---|
| **`sarvam-105b`** *(+ `sarvam-105b-conversations`)* | Voice agent reasoning, 16-tool orchestration, Personalization Memory synthesis, and conversational recall | `/api/sarvam/agent`, `/api/sarvam/personalize-memory`, `/api/sarvam/recall` |
| **`saaras:v4`** | Live multilingual speech-to-text, Hinglish code-mixing, and real-time barge-in (WebSocket VAD + REST fallback) | `/api/sarvam/stt`, `/ws/sarvam-stt` |
| **`bulbul:v4-flash`** *(+ `bulbul:v3`)* | Low-latency conversational voice synthesis across English and Indian languages | `/api/sarvam/tts` |
| **`sarvam-prism`** | Structured recall grading and reading-state classification (`output_tokens: 0`) | `/api/sarvam/prism`, `/api/sarvam/recall` |
| **`sarvam-vision`** | Document AI for PDF & scanned page extraction with layout/figure preservation | `/api/sarvam/vision` |
| **`mayura:v1`** *(+ `sarvam-translate:v1`)* | Multilingual & Indic reading translation | `/api/sarvam/translate` |

---

## Architecture

```text
Browser (React 19 + TypeScript + Vite + Web Audio 16kHz VAD)
   │
   ├── Auth: Google OAuth (/api/auth/google) + Demo Account (/api/auth/demo)
   ├── Voice Streaming: WebSocket STT Relay (/ws/sarvam-stt) ──► Saaras v4
   └── API Layer (/api/*)
         ├── /api/sarvam/agent              ──► sarvam-105b (16 live tools)
         ├── /api/sarvam/stt                ──► saaras:v4
         ├── /api/sarvam/tts                ──► bulbul:v4-flash / v3
         ├── /api/sarvam/personalize-memory ──► sarvam-105b (3-pillar profile)
         ├── /api/sarvam/prism              ──► sarvam-prism
         ├── /api/sarvam/recall             ──► sarvam-prism + sarvam-105b + bulbul
         ├── /api/sarvam/vision             ──► sarvam-vision (Document AI)
         ├── /api/sarvam/translate          ──► mayura:v1 / sarvam-translate:v1
         ├── /api/readloop-sync             ──► Neon PostgreSQL persistence
         └── /api/readloop-fetch-page       ──► Web article & URL importer
```

---

## Local Setup & Installation

### Prerequisites
- **Node.js 20+** (tested on Node 22)
- **Sarvam AI API Key** (`SARVAM_API_KEY`)
- *(Optional)* **Neon PostgreSQL** database (`DATABASE_URL`) for cross-device cloud sync
- *(Optional)* **Google OAuth Client ID** (`GOOGLE_CLIENT_ID`) for Google Sign-In

### 1. Clone & Install
```bash
git clone https://github.com/shwetkm/mempa.git
cd mempa
npm install
```

### 2. Configure Environment Variables
```bash
cp .env.example .env
```

Edit `.env` and add your keys:
```env
# Required for live Sarvam AI voice, agent, PDF, and translation features
SARVAM_API_KEY=your_sarvam_api_key

# Optional overrides
SARVAM_TTS_MODEL=bulbul:v4-flash
SARVAM_API_BASE=https://api.sarvam.ai

# Optional: Neon PostgreSQL for persistent user library, commitments & memory
DATABASE_URL=postgresql://user:pass@host/db?sslmode=require

# Optional: Google OAuth for sign-in
GOOGLE_CLIENT_ID=your_google_oauth_client_id
```

### 3. Run Database Migrations *(only if using `DATABASE_URL`)*
```bash
npm run db:migrate
```
*(Incremental, reversible migrations live in `db/migrations/`. Roll back with `npm run db:rollback`.)*

### 4. Start the Local Dev Server
```bash
npm run dev
```
Open **`http://localhost:3000/`**. Vite automatically mounts all `/api/*` serverless handlers locally—no separate backend server is required.

*(Optional)* For live streaming WebSocket STT locally, run the relay in a second terminal:
```bash
npm run ws-relay
```

---

## Trying the Demo Account

On the homepage (locally or at [https://www.mempa.online/readloop](https://www.mempa.online/readloop)):
1. Click **`Have Username/Password?`**
2. Sign in with username **`sarvam`** and password **`ai4india`**
3. To reset the demo workspace back to its clean initial state at any time, click the **`S`** avatar in the top-right corner → **`Reset Sarvam demo`**.

---

## Production Build & Deployment

```bash
# Type-check and build for /readloop/
VITE_BASE_PATH=/readloop/ npm run build
```

When deploying on Vercel Hobby (12-function limit), all `/api/sarvam/*` and `/api/auth/*` handlers can be routed through dynamic catch-all functions (`api/sarvam/[route].js` and `api/auth/[route].js`) with `SARVAM_API_KEY`, `DATABASE_URL`, and `GOOGLE_CLIENT_ID` configured in Vercel Environment Variables.
