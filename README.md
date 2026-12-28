# Mempa

**Mempa calls. You read. The book gets finished.**

Live at **[www.mempa.online](https://www.mempa.online)** · Voice and language by [Sarvam AI](https://www.sarvam.ai)

Most of us have a book we keep meaning to finish. Mempa rings your phone at the time you chose, opens your page in the
browser, keeps you company while you read, and asks what you remember. It works in English, Hinglish and 10 Indian languages.

## How it works

1. **Pick a time.** Add a book, article or PDF, then choose when you want to read.
2. **Your phone rings.** Mempa names your book and page. Say yes, "call me in 20 minutes", or not today.
3. **Open Mempa in your browser.** Your page is ready. Mempa stays quiet unless you ask it something.
4. **Say what you remember.** Mempa checks your answer against the book and tells you kindly if it is wrong.
5. **It asks again later,** so the idea stays with you.

> Phone calls reach invited numbers only for now. Everyone else can use a daily calendar reminder with a link that opens
> their book.

## What it does

- **Calls you to read.** It rings once more, about 5 minutes later, if you miss the call, and skips days you have already read. You can stop the calls at any time.
- **Fits the session to you.** The first is 8 minutes. After that, Mempa makes them longer or shorter based on how your reading goes.
- **Suggests what to read.** It looks at your goals, plans, progress and the books you keep stopping. It always gives a reason, and you can say "not this one".
- **Plans your reading.** The Plan tab spreads everything on your shelf over the next 7 days and 4 weeks, using your goals, your usual minutes and any finish dates. Move a book to another day, set days off, or say "move this to Saturday". Today, the calls and the plan always agree. It says why each book is there, and if you keep putting one off, Mempa asks what is in the way and remembers the answer.
- **Makes adding simple.** Paste a link, choose a file, or type the name of a paper book. A Goodreads export brings in up to 300 books at once.
- **Works by voice.** Ask it to open a chapter, save a highlight, explain a line or change a plan.
- **Ignores background noise.** Speech is detected in your browser, so silence and a distant TV should not be sent anywhere.
- **Keeps you company on camera.** On by default once the browser allows it, and easy to turn off for one session or for good. It pauses the timer after about 5 seconds if you leave, pick up your phone, look away from the page or close your eyes. The video stays on your device and is never saved.
- **Remembers in your words.** See what you have said about each book, try to recall it, and edit or delete anything Mempa knows about you.

## Try it

Open [www.mempa.online](https://www.mempa.online) and tap **Try it in 3 minutes, no sign-up**. A first visit is walked through one real call in five steps: answer, read a short story, get distracted on purpose so Mempa catches it, ask a question, and say what you remember. The camera is on by default here too, once the browser allows it. The try can be skipped, and **How it works** in the account menu replays it. Guests get Swami Vivekananda's 1893 Chicago speech, and everything they do stays
in their browser. Sign in with Google to back up your library and set up daily calls. Anything you
added as a guest comes with you.

## Run it on your computer

You need Node.js 22 or later and a Sarvam API key.

```bash
git clone https://github.com/shwetkm/mempa.git
cd mempa
npm install
cp .env.example .env    # then add your SARVAM_API_KEY
npm run dev             # opens on http://localhost:5175
```

The `/api` functions run inside the dev server, so there is no separate backend to start.

### Settings

Only `SARVAM_API_KEY` is needed to start.

| Name | What it is for |
|---|---|
| `SARVAM_API_KEY` | Voice, answers and translation |
| `MEMPA_DAILY_RUPEES` | The most to spend on Sarvam in a day, in rupees. 100 if empty. Guests share 70% of it, and one internet connection can use up to 50%. Phone calls are billed separately |
| `DATABASE_URL` | Postgres (Neon), for cloud backup and daily calls on a live site |
| `AUTH_SESSION_SECRET` | A long random value that protects sign-in. **Always set this on a live site** |
| `GOOGLE_CLIENT_ID` | Google sign-in with your own Google project |
| `MEMPA_SITE_URL` | The live address, starting with `https` |
| `MEMPA_PUSH_PUBLIC_KEY`, `MEMPA_PUSH_PRIVATE_KEY` | "Your page is ready" notifications on a live site |
| `MEMPA_PHONE_CALLS`, `MEMPA_CALL_NUMBERS`, `SARVAM_CALLS_*` | Real phone calls. See [Phone calls](docs/PHONE_CALLS.md) |
| `MEMPA_GUEST_DEMO`, `MEMPA_LANDING_CALL` | Set to `off` to turn off guest visits or the homepage call |

Without the phone settings, calls run in practice mode: Mempa shows what it would say and no phone rings.

### Database

```bash
npm run db:migrate
```

This creates the tables in `DATABASE_URL` and is safe to run again. Run it before deploying a version with new migrations: phone calls need `0011_mempa_days_off`. Without `DATABASE_URL`, libraries stay in the browser,
and the dev server keeps phone calls in a small local database in `.data/`.

`npm run db:rollback` **deletes Mempa's tables and everything in them.**

## How it is built

React 19, TypeScript and Vite in the browser, Vercel Functions for the API, and Neon Postgres for storage.

| Sarvam service | What Mempa uses it for |
|---|---|
| `sarvam-105b` | Conversation, choosing actions, matching goals to books |
| `saaras:v4` | Speech to text |
| `bulbul:v4-flash` | Mempa's voice |
| `sarvam-prism` | Checking what you remember |
| `sarvam-vision` | Reading scanned pages |
| `mayura:v1`, `sarvam-translate:v1` | Translation |
| Voice Agents | Phone calls |

| Folder | What is inside |
|---|---|
| `src/` | The web app. Translations are in `src/data/i18n/` |
| `api/` | Server functions: `sarvam/` (voice and answers), `calls/` (phone calls), `auth/`, `landing/` (homepage call) |
| `db/` | Database migrations |
| `public/` | Icons, notifications, and the speech and camera models that run in the browser |
| `docs/` | [Phone calls](docs/PHONE_CALLS.md) and the [voice guide](docs/VOICE_GUIDE.md) |

After changing text in the app, run `npm run translate` to fill in the other languages, then have someone who speaks them
check the result.

## Deploy

```bash
npm run build
```

Set the settings above in Vercel, run the migrations, then deploy a preview before production. Each call is timed
by a delayed Vercel Queues message (`api/calls/ring.js`). A schedule also looks for missed ones every 15 minutes.

`www.mempa.online` is **not** deployed by pushing to this repository. It is built with `VITE_BASE_PATH=/readloop/` and
published from a separate folder with the Vercel CLI.

## Privacy

- Guest libraries stay in the browser. Signed-in libraries are backed up, and only their owner can open them.
- What you say, and the text needed to answer you, is sent to Sarvam.
- For phone calls, Mempa keeps your number, reading time, book, page and answer, but not what was said. Sarvam keeps its own record of each call.
- PDF files are stored only on the device where you added them. Scanned pages are sent to Sarvam to be read.
