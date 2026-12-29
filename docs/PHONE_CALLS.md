# Phone calls from Mempa

Mempa can ring someone's phone at their reading time, using Sarvam Voice Agents. Until the steps below are done, the
app is in practice mode: it shows what Mempa would say and no phone rings. On the live site the option says "Coming soon".

## 1. In the Sarvam dashboard

1. **Create the agent.** Paste the description below into "What should your agent do?". Start in Hindi with a warm female voice.
2. **Variables tab, Input variables:** `book` (default: your book), `page` (default: empty), `minutes` (default: 8).
3. **Variables tab, Output variables:** Sarvam fills these in after the call.
   - `reply`, Enum: `yes`, `later`, `no`. Prompt: "yes if they agreed to read now, later if they asked for a call later, no if they refused or gave no clear answer."
   - `later_minutes`, String. Prompt: "Only if they asked for a call later: how many minutes from now, as digits only. 30 if they gave no time. Otherwise empty."
4. In the instructions, type `@` to insert `book`, `page` and `minutes` where the text names them.
5. **Settings:** Max call length 2 minutes. Turn on "Switch language during call" and allow every language Mempa offers. Turn voicemail off.
6. Test it in the browser, then commit a version. Mempa calls a committed version, not the draft.
7. **Phone Numbers:** rent one from Sarvam, which includes an identity check (KYC), or connect your own provider.
8. You do not need a campaign. Mempa places each call itself.

### Agent description

> You are Mempa, a warm female reading companion. You are calling someone at the reading time they chose. Your only job is
> to get them to open their book now, in under one minute. The opening line has already told them the book, page and number
> of minutes, and asked if they want to read. Do not repeat it.
>
> Speak the language they speak. Use one or two short, friendly sentences at a time. In Hindi and other languages with
> gendered verbs, always use the feminine form for yourself and never guess the other person's gender.
>
> If they agree, say: "Great. Now open Mempa in your browser, your page is ready. I will be there with you while you read." Then end the call.
> If they are busy, ask how many minutes later you should call, confirm it, say goodbye and end the call.
> If they say no, say that is completely fine, without guilt, and end the call.
> If they ask you to stop calling, tell them to tap "Stop these calls" in Mempa, then end the call.
> If they ask about the book, say you can talk about it inside Mempa, then ask if they are ready to read.
> Never discuss other topics, and never ask for money, passwords or personal details.

## 2. Settings (in `.env`, or on Vercel)

| Name | What it is |
|---|---|
| `MEMPA_PHONE_CALLS` | `on` to place real calls |
| `MEMPA_CALL_NUMBERS` | The only numbers Mempa may ring, separated by commas |
| `SARVAM_CALLS_API_KEY` | Workspace API key for Voice Agents |
| `SARVAM_CALLS_ORG`, `SARVAM_CALLS_WORKSPACE` | IDs from the dashboard |
| `SARVAM_CALLS_AGENT`, `SARVAM_CALLS_AGENT_VERSION` | The agent and its version number |
| `SARVAM_CALLS_CONNECTION`, `SARVAM_CALLS_FROM` | Phone connection ID and the number it calls from |
| `MEMPA_SITE_URL` | The live address, starting with https. Needed for "call me later" |
| `AUTH_SESSION_SECRET` | A long random value |

## 3. How it runs on your computer

Without `DATABASE_URL`, Mempa keeps calls in a small Postgres database inside the app (`.data/`, not in git). The dev
server checks every 30 seconds who is due a call, so daily calls and "call me later" work while it is running. Only one
copy of the app can use that database at a time.

After a call, Mempa asks Sarvam how it went:
- **yes** opens the book if Mempa is open. If it is closed, a notification sent while the phone rang opens it in one tap
- **later** books another call
- **no** leaves it until the next day
- **no answer or busy** rings once more after 5 minutes, then stops

## 4. On the live site

1. Create a Neon Postgres database and set `DATABASE_URL`.
2. Run `node db/migrate.mjs`. It applies every migration, and each is safe to repeat.
3. Add the settings above on Vercel, including `MEMPA_SITE_URL`, then deploy a preview first.

Each person's next call is a delayed Vercel Queues message, sent to `api/calls/ring.js` at the minute it is due. The
schedule in `vercel.json` also looks for due calls every 15 minutes, in case a message is lost. Visitors on the shared demo account can never save a number.

## The way back to the book

While the phone rings, Mempa sends "Your page is ready" to every browser where the reader tapped **Keep my page ready**.
Tapping it starts reading, even if Mempa was closed. On a phone this needs the live (https) site, and on iPhone Mempa
must first be added to the Home Screen. On the live site, create the keys once with `npx web-push generate-vapid-keys` and set
`MEMPA_PUSH_PUBLIC_KEY` and `MEMPA_PUSH_PRIVATE_KEY`. PDFs stay on the device they were added on, so turn this on there.

## Limits

People can choose up to three reading times a day, at least an hour apart. Reading counts for the nearest time, so that
call is skipped and the others still come. Mempa does not call outside 8 AM to 9:30 PM for daily calls, or more than six times
a day per number (counted by each server on its own). It keeps the number, reading time, book, page and answer, never what was said. A number given
for a single call is forgotten after a day.
