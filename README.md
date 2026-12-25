# Mempa × Sarvam AI

> **Sarvam AI Year-End Hackathon — Resolution 01: Read More Books**  
> *"Build something that helps people read more and remember it."*

**Mempa** is an AI-native reading habit & personal memory app: physical/digital books, PDFs and web articles in one library; spoken recall in Indian languages; an auto-learning Personal Memory; "Ask My Memory"; tags, color highlights, and a cosmic Star Map of your ideas. (Live demo path: `/readloop`.)

*Originally prototyped as "Mempa Read" — an editorial reading companion* that closes the entire **Read More → Understand Deeper → Remember Forever** loop using **6 native Sarvam AI APIs** — built for how India actually reads (physical paperbacks with penciled margin notes, bilingual Hindi/English classics, commute audio, and natural Hinglish spoken recall).

---

## Why Mempa Read?

People don't fail their "Read More Books" resolution from lack of summaries — they fail because:
1. **Paper books stay trapped offline** (underlines and handwritten margin notes never enter digital memory).
2. **Dense English or busy schedules create friction** (stopping daily reading streaks by February).
3. **Passive reading creates an illusion of competence** (you nod along while reading, then forget 90% a week later).

Mempa Read solves all three by combining Mempa's calm Editorial Reader with Sarvam AI's full sovereign stack:

| Feature in Mempa Read | Sarvam AI Model & Endpoint | Why It Matters |
|---|---|---|
| **Physical Book & Margin Note Scanner** | **`sarvam-vision`** (`POST /doc-ai/v1/job/parse`, `content_type: "mixed"`) | Snap a paperback page or PDF in 23 Indian languages + English; converts printed text into Editorial Reader blocks and automatically attaches handwritten margin notes as inline Discuss annotations. |
| **Follow-Along Audio Reader & 2-Voice Book Club Recap** | **`bulbul:v4-flash`** *(+ `bulbul:v4-pro` switcher)* (`POST /text-to-speech`) + **Pronunciation Dictionary** (`POST /text-to-speech/pronunciation-dictionary`) | Live paragraph-synced narration with Indian personas + auto-generated book glossary (`dict_id`) so author names & Sanskrit/technical terms are pronounced cleanly, plus a lively 2-host audio recap. |
| **Bilingual & Hinglish Comprehension Lens** | **`mayura:v1`** (colloquial / `code-mixed`) & **`sarvam-translate:v1`** (formal literary) (`POST /translate`) | Tap any dense paragraph to unfold an instant Hinglish, easy Hindi, Tamil, Bengali, Marathi, or plain English explanation right underneath. |
| **30-Second Spoken Feynman Recall** | **`saaras:v4`** (`POST /speech-to-text`, `mode: "codemix"`, dynamic book `keyterms`) + **`sarvam-105b-conversations`** | Explain what you just read aloud in English, Hindi, or Hinglish; Saaras biases up to 50 book concepts so nothing gets mangled, and your Reading Companion replies with one sharp Socratic probe. |
| **44ms Calibrated Memory Forgetting Curve & Mood Router** | **`sarvam-prism`** (`POST /v2/systemone`, `output_tokens: 0`) | Our signature technical centerpiece: calibrated `noul` + `score` + `choice` probabilities directly compute your adaptive Spaced Repetition (FSRS/SM-2) review interval and match the right book to your current reading window. |
| **Curiosity Pull Reminders & Cross-Book Synthesis** | **`sarvam-105b`** (`POST /v2/chat/completions`) | Replaces guilt-inducing streaks with spoiler-free Curiosity Hooks and connects contrasting ideas across books into a lasting mental lattice. |

---

## Architecture

```
Browser (React 19 + Vite + Native <dialog> + Web Audio 16kHz WAV Encoder)
   │
   ▼
Vercel Serverless Gateway (/api/sarvam/*, Mumbai bom1 region)
   ├── /api/sarvam/vision        ──► POST /doc-ai/v1/job/parse (sarvam-vision)
   ├── /api/sarvam/tts           ──► POST /text-to-speech (bulbul:v4-flash / v4-pro)
   ├── /api/sarvam/pronunciation ──► POST /text-to-speech/pronunciation-dictionary
   ├── /api/sarvam/translate     ──► POST /translate (mayura:v1 / sarvam-translate:v1)
   ├── /api/sarvam/stt           ──► POST /speech-to-text (saaras:v4, codemix + keyterms)
   ├── /api/sarvam/prism         ──► POST /v2/systemone (sarvam-prism, ~44ms, 0 output tokens)
   ├── /api/sarvam/recall        ──► Parallel sarvam-prism + sarvam-105b-conversations + bulbul
   ├── /api/sarvam/synthesize    ──► POST /v2/chat/completions (sarvam-105b)
   └── /api/sarvam/podcast       ──► sarvam-105b 2-host script + dual bulbul:v4 voices
```

Open the floating **Sarvam Stack Telemetry Inspector** in the bottom-right corner of the app at any time to see live endpoints, model IDs, latencies, and `sarvam-prism` `output_tokens: 0` calibration logs.

---

## Quick Start (Local Development)

```bash
git clone <your-public-repo-url>
cd mempa-read-sarvam
npm install
cp .env.example .env
# Add your SARVAM_API_KEY inside .env (or paste it in the in-app Telemetry Inspector)
npm run dev
```

Vite automatically mounts every route in `api/sarvam/*.js` on `/api/sarvam/*` locally — no separate backend server required!

## Deploy to Vercel

1. Import this repository into Vercel (or run `vercel --prod`).
2. Add `SARVAM_API_KEY` in **Project Settings → Environment Variables**.
3. Optional: set `SARVAM_TTS_MODEL=bulbul:v4-pro` if you have Beta Tester access.

---

## Functional Highlights & Gamified Reading Loop

- **Multi-Source Ingestion:** Scan physical paperback pages or PDFs (`sarvam-vision`), import any live web essay/article URL (`/api/fetch-page`), paste or upload `.txt`/`.md` chapters, and append multiple chapters to any book.
- **Prism-Driven Gamification:** Earn Reading XP, level up from *Page Turner* to *Polymath Sage*, complete 3 Daily Reading Quests to claim the `+75 XP` Daily Chest, maintain your streak (with Streak Freeze tokens), unlock 8 achievement badges, and get up to a **×2.0 XP Mastery Multiplier** from `sarvam-prism` on Teachable recalls.
- **44ms Sarvam Prism Recall Blitz:** Rapid-fire combo recall arena across your bookshelf — speak (`saaras:v4`) or type quick answers graded in milliseconds (`output_tokens: 0`) to build combo multipliers while strengthening your forgetting curves.
- **Live Reading Timer, Browser Curiosity Alerts & JSON Backup:** Real active timer in the Reader logs minutes toward your customizable yearly/daily reading goals, fires browser Curiosity Pull notifications, and exports/restores your full library as portable JSON.
