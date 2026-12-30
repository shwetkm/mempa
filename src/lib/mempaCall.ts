import { localeOf } from './region';
import type { CameraState } from './cameraChoice';
import type { Lang } from './languages';
import { translate } from './translate';
import type { Book, GuidedSession, RecallSession } from '../types/mempa';

/**
 * One conversation with Mempa, from the ring to the goodbye. There is never a second one:
 * the timer, the question at the end and the summary are all parts of it.
 */
/** 'chat' is Mempa opened with the button: no book, no timer, and it becomes a sitting when one starts. */
export type CallPhase = 'chat' | 'opening' | 'reading' | 'recall' | 'done';

export type RecallOutcome = {
  verdict: 'correct' | 'partly' | 'incorrect';
  nextReviewDays: number;
};

export type MempaCall = {
  id: string;
  /** Turns from this moment on belong to this call */
  openedAt: string;
  bookId: string;
  phase: CallPhase;
  /** Mempa speaks first. Off when the reader just tapped "Read": then it stays silent until spoken to. */
  voice: boolean;
  /** Mempa rang, rather than the reader starting it */
  rang: boolean;
  lang: Lang;
  question?: string;
  chapterId?: string;
  tries: number;
  maxTries: number;
  outcome?: RecallOutcome;
  record?: GuidedSession | null;
  /** Mempa has just asked whether to call at the same time tomorrow */
  offeredTime?: string;
  /** A first visit being walked through its steps */
  isTry?: boolean;
  /** They are getting distracted on purpose, so every catch is said aloud */
  isTesting?: boolean;
  /** 'asking': it is already off, and Mempa is asking for how long */
  camera: CameraState;
};

/** Hindi is written by hand, English is the source, and the rest come from src/data/i18n. */
export const callLine = (en: string, hi: string, lang: Lang) =>
  lang === 'hi' ? hi : lang === 'en' ? en : translate(en, lang);

export const shortTitle = (title: string) => title.split(/[:(·|]/)[0].trim() || title;

const daysAgo = (iso: string, now: Date) => (now.getTime() - Date.parse(iso)) / 86_400_000;

/** Picks up where the last conversation ended, using only what really happened. */
export function buildGreeting(params: {
  book: Book;
  minutes: number;
  recalls: RecallSession[];
  sessions: GuidedSession[];
  lang: Lang;
  now?: Date;
}): string {
  const { book, minutes, recalls, sessions, lang } = params;
  const now = params.now || new Date();
  const say = (en: string, hi: string) => callLine(en, hi, lang);
  const lastRecall = [...recalls]
    .filter((r) => r.bookId === book.id && r.transcript && daysAgo(r.createdAt, now) <= 30)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  const lastSitting = [...sessions].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0];
  const words = lastRecall?.transcript.trim().replace(/[।.!?]+$/, '') || '';

  let link: string;
  if (words && words.length <= 110) {
    link = say(`Last time you said: “${words}”.`, `पिछली बार आपने कहा था: “${words}”।`);
  } else if (lastSitting && daysAgo(lastSitting.startedAt, now) <= 7) {
    const m = Math.max(1, Math.round(lastSitting.readMinutes));
    link = say(`Last time you read for ${m} ${m === 1 ? 'minute' : 'minutes'}.`, `पिछली बार आपने ${m} मिनट पढ़ा था।`);
  } else {
    link = say('This is Mempa.', 'मैं Mempa हूँ।');
  }
  const page = book.pdfStorageKey ? book.lastPdfPage : book.currentPage;
  const title = shortTitle(book.title);
  const today = page
    ? say(`Today it is ${title}, page ${page}, just ${minutes} minutes.`, `आज ${title}, page ${page}, बस ${minutes} मिनट।`)
    : say(`Today it is ${title}, just ${minutes} minutes.`, `आज ${title}, बस ${minutes} मिनट।`);
  return [say('Hello!', 'नमस्ते!'), link, today, say('Shall we start?', 'शुरू करें?')].join(' ');
}

/** "8 AM, 1 PM and 9 PM" */
export const spokenTimes = (times: string[], lang: Lang) =>
  new Intl.ListFormat(localeOf(lang), { type: 'conjunction' }).format(times.map((x) => spokenTime(x, lang)));

export function spokenTime(time: string, lang: Lang): string {
  const [h, m] = time.split(':').map(Number);
  const hour = h % 12 || 12;
  const mins = m ? `:${String(m).padStart(2, '0')}` : '';
  if (lang === 'en') return `${hour}${mins} ${h < 12 ? 'AM' : 'PM'}`;
  if (lang !== 'hi') {
    // Each language has its own words for morning and night. Digits stay 0-9, which the voice reads best.
    return new Intl.DateTimeFormat(`${lang === 'od' ? 'or' : lang}-IN-u-nu-latn`, {
      hour: 'numeric',
      ...(m ? { minute: '2-digit' as const } : {}),
      hour12: true,
    }).format(new Date(2026, 0, 1, h, m));
  }
  const part = h < 4 ? 'रात' : h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : h < 20 ? 'शाम' : 'रात';
  return `${part} ${hour}${mins} बजे`;
}
