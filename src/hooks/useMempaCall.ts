import type { FocusState } from '../lib/focusWatch';
import { cameraAnswer, cameraCommand, saveCameraAnswer, savedCameraState, type CameraAnswer } from '../lib/cameraChoice';
import { nextCallTime } from '../lib/callTimes';
import { isInCalendar } from '../lib/readingDate';
import { useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type {
  Book,
  GuidedSession,
  IntelligentQuestion,
  LanguagePreferences,
  RecallSession,
  ReviewEvent,
  UserMemory,
  VoiceCompanionTurn,
} from '../types/mempa';
import type { ConversationReply, VoiceConversation, VoiceTurnContext } from './useMempaVoiceCompanion';
import type { CompanionVoiceState } from '../components/MempaCompanionVisuals';
import { langOfText, toCode, voiceChoice, type Lang } from '../lib/languages';
import { buildGreeting, callLine, shortTitle, spokenTime, type MempaCall } from '../lib/mempaCall';
import { nudgeLine, tryNudgeLine } from '../lib/nudgeLines';
import { asksSomething, isAnotherQuestion, isLater, isMore, isNo, isReadingNow, isRepeat, isSkipQuestion, isStop, isYes } from '../lib/callWords';
import { minutesAsked } from '../lib/moreTime';
import {
  buildMemoryContextSummary,
  limitCodeOf,
  evaluateRecallWithPrismAndCompanion,
  generateIntelligentQuestions,
  readCallIntent,
} from '../lib/sarvamApi';
import { computePrismRecallXp, getBookActiveChapter } from '../lib/gamification';
import { computePrismSrsSchedule, isBookDueNow } from '../lib/srs';
import { gapAfterAnswer, hasTextToCheck, passageToCheck } from '../lib/revision';

export const SNOOZE_MINUTES = 30;
/** With this little read, asking for more minutes changes the plan instead of adding to it. */
const JUST_STARTED_SECONDS = 90;

type Deps = {
  call: MempaCall | null;
  setCall: Dispatch<SetStateAction<MempaCall | null>>;
  conversationRef: MutableRefObject<VoiceConversation | null>;
  hasSession: boolean;
  sessionSeconds: () => number;
  sessionTargetSeconds: () => number;
  books: Book[];
  recalls: RecallSession[];
  sessions: GuidedSession[];
  turns: VoiceCompanionTurn[];
  userMemories: UserMemory[];
  languagePreferences?: LanguagePreferences;
  /** The language of the screens, until the reader speaks another one */
  dailyCall: { enabled: boolean; times: string[] };
  extraStep: () => number;
  /** Saves the sitting; null when it was too short to count */
  endSession: () => GuidedSession | null;
  extendSession: (minutes: number) => void;
  setPlannedMinutes: (minutes: number) => void;
  /** Opens the book and starts the clock */
  beginSitting: (bookId: string, minutes: number | undefined, rang: boolean) => number;
  setDailyCall: (next: { enabled: boolean; times: string[] }) => void;
  scheduleCall: (inMinutes: number) => void;
  onSaveRecall: (session: RecallSession) => void;
  /** Nothing right was said, so this chapter comes back tomorrow */
  onMissedRecall: (miss: { bookId: string; chapterTitle: string; question: string; answer: string; isSpoken: boolean; missed?: string }) => void;
  /** The last answer about this chapter, if it was ever asked about */
  lastReview: (bookId: string, chapterTitle: string) => ReviewEvent | null;
  /** Shorter when an exam is near */
  fitGap: (days: number) => number;
  onSaveNote: (bookId: string, question: string, answer: string, chapterTitle: string) => void;
  onSaveQuestions: (bookId: string, questions: IntelligentQuestion[]) => void;
  voice: {
    voiceState: CompanionVoiceState;
    vadSpeechActive: boolean;
    stopAlwaysOn: () => Promise<void>;
    askProactivelyAndListen: (text: string, context: VoiceTurnContext, opts?: { isCall?: boolean }) => Promise<void>;
    speakPrompt: (text: string) => Promise<void>;
    addMempaTurn: (text: string, context: VoiceTurnContext) => void;
    talkLang: () => Lang;
    resetTalkLang: () => Lang;
  };
};

const nowTime = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Runs a call. It has no mic or voice of its own: everything goes through the one voice agent. */
export function useMempaCall(deps: Deps) {
  const ref = useRef(deps);
  ref.current = deps;
  // Grading takes seconds, so steps read the live call instead of the one they started with.
  const callRef = useRef(deps.call);
  callRef.current = deps.call;

  const setCall = (next: MempaCall | null) => {
    callRef.current = next;
    ref.current.setCall(next);
  };
  const update = (patch: Partial<MempaCall>) => {
    if (callRef.current) setCall({ ...callRef.current, ...patch });
  };
  const say = (en: string, hi: string) => callLine(en, hi, callRef.current ? ref.current.voice.talkLang() : 'en');

  const bookOf = (call: MempaCall): Book | null => {
    const book = ref.current.books.find((b) => b.id === call.bookId) || null;
    return book && call.chapterId ? { ...book, activeChapterId: call.chapterId } : book;
  };
  const contextOf = (call: MempaCall): VoiceTurnContext => ({ surface: 'reader', focusBook: bookOf(call) });

  /** Speaks and listens on a voice call; otherwise just shows the line. */
  const ask = (text: string) => {
    const call = callRef.current;
    if (!call) return;
    if (call.voice) void ref.current.voice.askProactivelyAndListen(text, contextOf(call), { isCall: true });
    else ref.current.voice.addMempaTurn(text, contextOf(call));
  };

  const open = (patch: Partial<MempaCall> & { bookId: string }): MempaCall => {
    const next: MempaCall = {
      id: `call-${Date.now()}`,
      openedAt: new Date().toISOString(),
      phase: 'reading',
      voice: false,
      rang: false,
      lang: patch.rang ? ref.current.voice.resetTalkLang() : ref.current.voice.talkLang(),
      tries: 0,
      maxTries: 3,
      camera: savedCameraState(),
      ...patch,
    };
    setCall(next);
    return next;
  };

  const answer = (bookId: string, tryMinutes?: number) => {
    const book = ref.current.books.find((b) => b.id === bookId);
    if (!book) return;
    const minutes = ref.current.beginSitting(bookId, tryMinutes, true);
    if (tryMinutes) {
      open({ bookId, phase: 'opening', voice: true, rang: true, isTry: true });
      ask(say('Hello! This is Mempa. I have a very short story for you. Shall we read it together?', 'नमस्ते! मैं Mempa हूँ। आपके लिए एक बहुत छोटी कहानी है। साथ में पढ़ें?'));
      return;
    }
    const call = open({ bookId, phase: 'opening', voice: true, rang: true });
    ask(buildGreeting({ book, minutes, recalls: ref.current.recalls, sessions: ref.current.sessions, lang: call.lang }));
  };

  /** The Ask Mempa button. A call already going on stays as it is. */
  const chat = (bookId = '', voice = false) => {
    const current = callRef.current;
    if (current && current.phase !== 'done') {
      if (voice && !current.voice) update({ voice: true });
      return;
    }
    open({ bookId, phase: 'chat', voice });
  };

  /** The reader started it, by tapping or by asking. Same call, without the ring. */
  const start = (bookId: string, minutes?: number, voice = false) => {
    const current = callRef.current;
    const planned = ref.current.beginSitting(bookId, minutes, Boolean(current?.rang));
    if (current && current.phase !== 'done') update({ bookId, phase: 'reading', chapterId: undefined, question: undefined, outcome: undefined, record: undefined });
    else open({ bookId, voice });
    return planned;
  };

  /** From the agent: starts a book, corrects the length, or adds time. */
  const startOrExtend = (bookId: string, minutes: number | undefined, voice: boolean) => {
    const call = callRef.current;
    const d = ref.current;
    if (!call || !d.hasSession || call.bookId !== bookId) return { minutes: start(bookId, minutes, voice), extended: false };
    update({ phase: 'reading' });
    if (d.sessionSeconds() < JUST_STARTED_SECONDS) {
      if (minutes) d.setPlannedMinutes(minutes);
      return { minutes: minutes ?? Math.round(d.sessionTargetSeconds() / 60), extended: false };
    }
    const extra = minutes ?? d.extraStep();
    d.extendSession(extra);
    return { minutes: extra, extended: true };
  };

  const previousRecall = (bookId: string, chapterTitle: string) =>
    ref.current.recalls.find((r) => r.bookId === bookId && r.chapterTitle === chapterTitle) || null;

  /** "Tell me what you remember", inside the same conversation. */
  const beginRecall = (bookId: string, opts: { chapterId?: string; voice?: boolean; intro?: string } = {}) => {
    const source = ref.current.books.find((b) => b.id === bookId);
    if (!source) return;
    if (callRef.current?.bookId !== bookId) {
      if (ref.current.hasSession) ref.current.endSession();
      open({ bookId, voice: Boolean(opts.voice) });
    }
    const chapterId = opts.chapterId || source.activeChapterId || undefined;
    const part = getBookActiveChapter(chapterId ? { ...source, activeChapterId: chapterId } : source);
    const partTitle = part.title || source.title;
    const question =
      previousRecall(bookId, part.title)?.followUpQuestion ||
      say(
        `What is one thing you will remember from “${partTitle}”?`,
        `“${partTitle}” से एक बात बताइए जो आपको याद रहेगी?`,
      );
    const afterSitting = Boolean(callRef.current?.record);
    update({
      phase: 'recall',
      // Fixed now, so opening another chapter does not change what the answer is checked against.
      chapterId: part.id,
      question,
      tries: 0,
      maxTries: afterSitting ? 2 : 3,
      outcome: undefined,
      voice: opts.voice || callRef.current?.voice || false,
    });
    const line = opts.intro ? `${opts.intro} ${question}` : question;
    // A fresh mic picks up the longer pause that remembering needs.
    if (callRef.current?.voice) void ref.current.voice.stopAlwaysOn().then(() => ask(line));
    else ask(line);
  };

  /** Mempa cannot ring once its tab is closed, so the calendar does the reminding. */
  const addToCalendar = () =>
    say('Add it to your calendar below, so it reminds you.', 'नीचे से इसे calendar में डाल दीजिए, वह याद दिलाएगा।');

  /** The last line: what was done, and when they read next. */
  const wrapUp = (): string => {
    const call = callRef.current;
    if (!call) return '';
    if (ref.current.hasSession && call.record === undefined) {
      // A question in the middle of reading, for example after finishing a chapter.
      update({ phase: 'reading' });
      return say('Carry on reading. I am here.', 'आप पढ़ते रहिए, मैं यहीं हूँ।');
    }
    if (call.isTry) {
      update({ phase: 'done' });
      return say('That is how we will read together.', 'हम ऐसे ही साथ पढ़ेंगे।');
    }
    const { dailyCall } = ref.current;
    const read = call.record;
    const minutes = Math.max(1, Math.round(read?.readMinutes || 0));
    const didRead = read
      ? say(`You read for ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} today.`, `आज आपने ${minutes} मिनट पढ़ा।`)
      : '';
    let next = say('Talk soon.', 'फिर बात करते हैं।');
    let offeredTime: string | undefined;
    if (read && dailyCall.enabled) {
      const { time, isTomorrow } = nextCallTime(dailyCall.times, [read]);
      next = isTomorrow
        ? say(`See you tomorrow at ${spokenTime(time, ref.current.voice.talkLang())}.`, `कल ${spokenTime(time, 'hi')} मिलते हैं।`)
        : say(`See you again at ${spokenTime(time, ref.current.voice.talkLang())}.`, `फिर ${spokenTime(time, 'hi')} मिलते हैं।`);
      if (!isInCalendar(dailyCall.times)) next += ` ${addToCalendar()}`;
    } else if (read) {
      offeredTime = nowTime();
      next = say('Shall we read at this time every day?', 'रोज़ इसी समय पढ़ें?');
    }
    update({ phase: 'done', offeredTime });
    return [didRead, next].filter(Boolean).join(' ');
  };

  /** Ends the reading. Asks the one question unless there is nothing worth asking. */
  const finishReading = (opts: { always?: boolean; intro?: string } = {}): string | null => {
    const call = callRef.current;
    if (!call) return null;
    const book = bookOf(call);
    const record = ref.current.endSession();
    update({ record: call.isTry ? null : record });
    const isWorthAsking = opts.always || call.isTry || ((record?.readMinutes || 0) >= 2 && (book?.readingMode || 'remember') !== 'leisure');
    if (book && isWorthAsking) {
      beginRecall(book.id, { intro: opts.intro });
      return null;
    }
    return wrapUp();
  };

  const hangUp = () => {
    void ref.current.voice.stopAlwaysOn();
    if (ref.current.hasSession) ref.current.endSession();
    setCall(null);
  };

  /** The first visit, cut short because Mempa cannot answer any more today. */
  const endTry = () => {
    void ref.current.voice.stopAlwaysOn();
    if (ref.current.hasSession) ref.current.endSession();
    update({ record: null, phase: 'done' });
  };

  const askAnother = async (): Promise<ConversationReply> => {
    const call = callRef.current;
    const book = call && bookOf(call);
    if (!call || !book) return { text: '' };
    const part = getBookActiveChapter(book);
    let question = (book.intelligentQuestions || []).find((q) => q.question !== call.question)?.question;
    if (!question) {
      const res = await generateIntelligentQuestions({
        book,
        chapterTitle: part.title,
        excerpt: passageToCheck(part.blocks, book.chapters.length > 1 ? part.title : '').trim() || book.coverQuote,
        readingMode: book.readingMode || 'remember',
        excludeQuestions: [call.question || ''],
      }).catch(() => null);
      if (res?.questions?.length) {
        ref.current.onSaveQuestions(book.id, res.questions);
        question = res.questions[0].question;
      }
    }
    if (!question) return { text: say('I have no other question right now. Shall we stay with this one?', 'अभी दूसरा सवाल नहीं है। इसी पर बताइए?'), listen: true };
    update({ question });
    return { text: question, listen: true };
  };

  const checkAnswer = async (text: string, isSpoken: boolean): Promise<ConversationReply> => {
    const call = callRef.current;
    const book = call && bookOf(call);
    if (!call || !book) return { text: '' };
    const part = getBookActiveChapter(book);
    const question = call.question || '';
    if (!hasTextToCheck(book, part)) {
      // Without the book's own words, calling an answer right or wrong would be a guess.
      ref.current.onSaveNote(book.id, question, text, part.title);
      const line = say(
        'I do not have the text of this part, so I cannot check it. I kept your words in the notes. Add a photo of the page and I can check next time.',
        'मेरे पास इस हिस्से का text नहीं है, इसलिए जाँच नहीं सकता। आपके शब्द notes में रख लिए हैं। Page की photo जोड़ दें, तो अगली बार जाँच हो जाएगी।',
      );
      return { text: `${line} ${wrapUp()}` };
    }
    const lang = toCode(ref.current.voice.talkLang());
    let isLimitReached = false;
    const grade = () => evaluateRecallWithPrismAndCompanion({
      bookTitle: book.title,
      chapterTitle: part.title,
      sourcePassage: passageToCheck(part.blocks, `${question} ${text}`),
      highlights: book.highlights,
      question,
      userRecall: text,
      preferredLanguage: lang,
      audioLanguage: lang,
      memoryContext: buildMemoryContextSummary(ref.current.userMemories),
      speakReply: false,
      speaker: voiceChoice(ref.current.languagePreferences?.preferredTtsSpeaker),
    }).catch((err) => {
      isLimitReached = err instanceof Error && Boolean(limitCodeOf(err.message));
      return null;
    });
    let res = await grade();
    // The checker is occasionally busy; one more try is cheaper than losing a good answer.
    if (!isLimitReached && (!res || res.verdict === 'unsure')) res = await grade();
    // Hung up, or moved on, while the answer was being checked.
    if (callRef.current?.id !== call.id || callRef.current.phase !== 'recall') return { text: '' };

    if (!res || res.verdict === 'unsure') {
      ref.current.onSaveNote(book.id, question, text, part.title);
      const line = isLimitReached
        ? say('I have reached my limit, so I kept your words in the notes.', 'मेरी limit पूरी हो गई है। आपके शब्द notes में रख लिए हैं।')
        : say('I could not check that right now, so I kept your words in the notes.', 'अभी check नहीं हो पाया। आपके शब्द notes में रख लिए हैं।');
      return { text: `${line} ${wrapUp()}` };
    }

    const tries = callRef.current.tries + 1;
    const canTryAgain = tries < call.maxTries;
    update({ tries });
    const miss = (missed?: string) => ref.current.onMissedRecall({ bookId: book.id, chapterTitle: part.title, question, answer: text, isSpoken, missed });
    if (res.verdict === 'no_answer') {
      if (!canTryAgain) miss();
      return canTryAgain
        ? {
            text: say('I did not hear an idea from the book yet. What did it say?', 'इसमें किताब की कोई बात नहीं मिली। किताब में क्या कहा गया था?'),
            listen: true,
          }
        : { text: `${say('No problem, we will come back to it.', 'कोई बात नहीं, इस पर फिर लौटेंगे।')} ${wrapUp()}` };
    }

    const { companion, prism, verdict } = res;
    const last = ref.current.lastReview(book.id, part.title);
    const schedule = computePrismSrsSchedule(prism.answers, last?.intervalAfterDays || 1);
    // The first explanation always comes back the next day; after that, spacing grows.
    const nextReviewDays = verdict === 'incorrect' ? 1 : ref.current.fitGap(gapAfterAnswer(last, schedule.nextReviewDays));
    update({
      outcome: { verdict, nextReviewDays },
    });

    if (verdict === 'incorrect') {
      // A wrong answer is never kept as something the reader remembers. It only brings the chapter back tomorrow.
      miss(companion.missedNuance);
      return canTryAgain
        ? { text: `${companion.reply} ${say('Want to say it once more, in your own words?', 'एक बार फिर, अपने शब्दों में बताइए?')}`, listen: true }
        : { text: `${companion.reply} ${wrapUp()}` };
    }

    ref.current.onSaveRecall({
      id: `rec-${Date.now()}`,
      bookId: book.id,
      bookTitle: book.title,
      chapterTitle: part.title,
      chapterOrSection: part.title,
      pageNumber: book.currentPage || book.lastPdfPage || undefined,
      promptQuestion: question,
      transcript: text,
      detectedLanguage: 'auto',
      inputModality: isSpoken ? 'voice' : 'text',
      prismLatencyMs: prism.latencyMs,
      prismAnswers: prism.answers,
      retentionPct: schedule.retentionPct,
      nextReviewDays,
      nextReviewLabel: nextReviewDays === 1 ? 'Tomorrow' : `In ${nextReviewDays} days`,
      understood: companion.understood,
      missedNuance: companion.missedNuance,
      companionReply: companion.reply,
      followUpQuestion: companion.followUpQuestion,
      memoryCrystal: companion.memoryCrystal,
      xpEarned: computePrismRecallXp(schedule.masteryScore, 1, isBookDueNow(book) || book.retentionPct === null).xp,
      createdAt: new Date().toISOString(),
      mode: res.mode,
    });
    return { text: `${companion.reply} ${wrapUp()}` };
  };

  const isTimeUp = () => ref.current.hasSession && ref.current.sessionSeconds() >= ref.current.sessionTargetSeconds();

  const lastMempaLine = () => [...ref.current.turns].reverse().find((t) => t.role === 'mempa')?.text || '';

  /** Yes means "start this book", unless Mempa has just asked about something else. */
  const isYesForThisBook = (call: MempaCall) => {
    const last = lastMempaLine();
    const book = bookOf(call);
    return !asksSomething(last) || Boolean(book && last.includes(shortTitle(book.title)));
  };

  /** What the last short reply meant, when no word list knew it */
  const meaningRef = useRef<{ text: string; intent: string; minutes?: number }>({ text: '', intent: 'other' });
  const means = (text: string, intent: string, known: (text: string) => boolean) =>
    known(text) || (meaningRef.current.text === text && meaningRef.current.intent === intent);
  const saysYes = (x: string) => means(x, 'yes', isYes);
  const saysStart = (x: string) => saysYes(x) || isReadingNow(x);
  const saysNo = (x: string) => means(x, 'no', isNo);
  const saysMore = (x: string) => means(x, 'more', isMore);
  const saysLater = (x: string) => means(x, 'later', isLater);
  const saysStop = (x: string) => means(x, 'stop', isStop);
  const saysSkip = (x: string) => means(x, 'skip', isSkipQuestion);
  const saysRepeat = (x: string) => means(x, 'repeat', isRepeat);
  const saysAnother = (x: string) => means(x, 'another', isAnotherQuestion);

  /** A number of minutes, in whichever language they said it */
  const minutesIn = (x: string) => minutesAsked(x) ?? (meaningRef.current.text === x ? meaningRef.current.minutes : undefined);

  /** A reply to "shall we start?" or "a little more?" that no word list knows. Guessing wrong here opens the wrong thing. */
  const isUnclearAnswer = (text: string, call: MempaCall) =>
    (call.phase === 'opening' || isTimeUp()) &&
    ![isYes, isReadingNow, isNo, isMore, isLater, isStop].some((known) => known(text)) &&
    !minutesAsked(text);

  /** The word lists cover common Hindi, Hinglish and English replies. Sarvam reads the rest, and the other languages. */
  const readMeaning = async (text: string, call: MempaCall) => {
    const spoken = langOfText(text, call.lang) || call.lang;
    if (call.phase === 'recall' && (spoken === 'hi' || spoken === 'en')) {
      // The word lists know every short reply here, except "open chapter 3" in place of an answer.
      const { intent } = await readCallIntent(text, call.question || '');
      meaningRef.current = { text, intent: intent === 'command' || intent === 'question' ? intent : 'other' };
      return;
    }
    if ((spoken === 'hi' || spoken === 'en') && !isUnclearAnswer(text, call)) return;
    if (call.phase !== 'recall' && text.trim().split(/\s+/).length > 8) return;
    const line = [...ref.current.turns].reverse().find((t) => t.role === 'mempa')?.text || '';
    meaningRef.current = { text, ...(await readCallIntent(text, line)) };
  };

  /** What this call answers itself. Everything else goes to the agent, which knows it is on a call. */
  // ---- The camera: on by default, off the moment someone asks ----
  const cameraQuestion = () =>
    say(
      'Your video is never recorded or saved, and it stays on this device. Are you sure you want the camera off? Only for this session, or every session until you turn it on again?',
      'आपका video न record होता है, न save होता है, और इसी device पर रहता है। क्या camera सच में बंद रखना है? सिर्फ इस session के लिए, या हर session में, जब तक आप खुद चालू न करें?',
    );
  const applyCamera = (answer: CameraAnswer): string => {
    saveCameraAnswer(answer);
    update({ camera: answer === 'keep' ? 'on' : 'off' });
    return answer === 'keep'
      ? say('Okay, the camera is on.', 'ठीक है, camera चालू है।')
      : answer === 'session'
        ? say('Okay. The camera is off for this session.', 'ठीक है, इस session में camera बंद रहेगा।')
        : say('Okay. The camera stays off until you turn it on.', 'ठीक है, जब तक आप चालू न करें, camera बंद रहेगा।');
  };
  const cameraReply = (text: string) => {
    const call = callRef.current;
    if (!call) return null;
    const command = cameraCommand(text);
    if (call.camera === 'asking') return command === 'on' ? 'keep' : cameraAnswer(text);
    if (call.phase !== 'reading') return null;
    return command === 'on' ? 'keep' : command === 'off' && call.camera === 'on' ? 'ask' : null;
  };
  const askAboutCamera = () => {
    update({ camera: 'asking' });
    // Always aloud, even for someone reading silently. The mic opens only if they were already talking.
    if (callRef.current?.voice) ask(cameraQuestion());
    else void ref.current.voice.speakPrompt(cameraQuestion());
  };
  /** From a button. Said aloud only if Mempa was asking. */
  const chooseCamera = (answer: CameraAnswer) => {
    const call = callRef.current;
    if (!call) return;
    const wasAsking = call.camera === 'asking';
    const line = applyCamera(answer);
    // Speaking the answer also cuts the question short.
    if (wasAsking) void ref.current.voice.speakPrompt(line);
  };
  /** Once, before the browser asks for permission, so nobody is surprised by a camera light. */
  const introduceCamera = () => {
    if (!callRef.current) return;
    const line = say(
      'I will turn the camera on, so I can wait for you if you drift off. Nothing is recorded or saved. You can turn it off any time.',
      'मैं camera चालू कर रही हूँ, ताकि ध्यान भटके तो मैं रुक सकूँ। कुछ भी record या save नहीं होता। आप इसे कभी भी बंद कर सकते हैं।',
    );
    void ref.current.voice.speakPrompt(line);
  };

  /** The first visit's own test. Afterwards the camera goes back to what they had chosen before, which is on by default. */
  const testCamera = (isOn: boolean) => {
    if (!callRef.current) return;
    update({ isTesting: isOn, camera: isOn ? 'on' : savedCameraState() });
    if (isOn)
      void ref.current.voice.stopAlwaysOn().then(() =>
        ref.current.voice.speakPrompt(tryNudgeLine(say)),
      );
  };

  const claims = async (text: string): Promise<boolean> => {
    if (!callRef.current || callRef.current.phase === 'chat') return false;
    if (cameraReply(text)) return true;
    await readMeaning(text, callRef.current);
    const call = callRef.current;
    if (!call) return false;
    if (call.phase === 'recall') {
      // The agent does it or explains it, then asks the question again.
      const isKnown = isStop(text) || isSkipQuestion(text) || isRepeat(text) || isAnotherQuestion(text);
      return isKnown || !(means(text, 'command', () => false) || means(text, 'question', () => false));
    }
    if (call.phase === 'done') return saysStop(text) || saysNo(text) || (Boolean(call.offeredTime) && saysYes(text));
    if (saysStop(text)) return true;
    if (call.phase === 'opening') return saysLater(text) || saysNo(text) || isReadingNow(text) || (saysYes(text) && (call.isTry || isYesForThisBook(call)));
    return isTimeUp() && (Boolean(minutesIn(text)) || saysYes(text) || saysMore(text) || saysNo(text));
  };

  const startLine = () => say('Lovely. You read, I am right here.', 'बढ़िया। आप पढ़िए, मैं यहीं हूँ।');
  /** The "Yes, start" button. It always starts, whatever was being talked about. */
  const begin = () => {
    if (callRef.current?.phase !== 'opening') return;
    update({ phase: 'reading' });
    ask(startLine());
  };

  const respond = async (text: string, modality: 'voice' | 'text'): Promise<ConversationReply> => {
    const call = callRef.current;
    if (!call) return { text: '' };
    const lang = ref.current.voice.talkLang();
    if (lang !== call.lang) update({ lang });
    if (modality === 'voice') update({ voice: true });
    const d = ref.current;
    const camera = cameraReply(text);
    if (camera === 'ask') {
      update({ camera: 'asking' });
      return { text: cameraQuestion(), listen: true };
    }
    if (camera) return { text: applyCamera(camera) };

    if (call.phase === 'recall') {
      if (saysStop(text) || saysSkip(text)) {
        return { text: `${say('That is fine.', 'कोई बात नहीं।')} ${wrapUp()}` };
      }
      if (saysRepeat(text)) return { text: call.question || '', listen: true };
      if (saysAnother(text)) return askAnother();
      return checkAnswer(text, modality === 'voice');
    }

    if (call.phase === 'done') {
      if (call.offeredTime && saysYes(text)) {
        d.setDailyCall({ enabled: true, times: [call.offeredTime] });
        const at = call.offeredTime;
        update({ offeredTime: undefined });
        return {
          text: `${say(`Good. Every day at ${spokenTime(at, ref.current.voice.talkLang())}.`, `पक्का। रोज़ ${spokenTime(at, 'hi')}।`)} ${addToCalendar()}`,
        };
      }
      return { text: say('Okay. Bye!', 'ठीक है। फिर मिलते हैं!'), after: hangUp };
    }

    if (call.phase === 'opening' && !saysStop(text)) {
      if (saysStart(text)) {
        update({ phase: 'reading' });
        return { text: startLine() };
      }
      if (call.isTry) return { text: say('That is fine. Have a look around first.', 'कोई बात नहीं, पहले आराम से देख लीजिए।'), after: hangUp };
      if (saysLater(text)) {
        d.scheduleCall(SNOOZE_MINUTES);
        return {
          text: say(`Okay, I will call in ${SNOOZE_MINUTES} minutes.`, `ठीक है, ${SNOOZE_MINUTES} मिनट बाद call करूँगी।`),
          after: hangUp,
        };
      }
      return {
        text: say('No problem. Shall I call later, or would you like another book?', 'कोई बात नहीं। बाद में call करूँ, या दूसरी किताब पढ़ेंगे?'),
        listen: true,
      };
    }

    const asked = isTimeUp() ? minutesIn(text) : undefined;
    if (asked || (!saysStop(text) && !saysNo(text))) {
      const extra = asked || d.extraStep();
      d.extendSession(extra);
      update({ phase: 'reading' });
      return { text: say(extra === 1 && lang === 'en' ? '1 more minute. Enjoy.' : `${extra} more minutes. Enjoy.`, `ठीक है, ${extra} मिनट और।`) };
    }
    if (call.phase === 'opening' || (d.sessionSeconds() < 60 && !call.isTry)) {
      return { text: say('Okay. Bye!', 'ठीक है। फिर मिलते हैं!'), after: hangUp };
    }
    // Asking the question takes over from here, so there is nothing more to say in this turn.
    return { text: finishReading({ intro: say('Nice work.', 'बहुत बढ़िया।') }) || '' , handedOver: callRef.current?.phase === 'recall' };
  };

  const handle = async (text: string, modality: 'voice' | 'text'): Promise<ConversationReply> => {
    // Someone reading silently and typing should not be answered out loud.
    const isSilent = modality === 'text' && !callRef.current?.voice;
    return { ...(await respond(text, modality)), silent: isSilent };
  };

  /** The question still waiting for an answer, after the agent has helped with something else */
  const pendingQuestion = () => (callRef.current?.phase === 'recall' ? callRef.current.question || '' : '');

  deps.conversationRef.current = { claims, handle, pendingQuestion };

  /** Said once when the camera sees they have drifted off. No question, so nothing is owed. */
  const nudge = (focus: FocusState) => {
    void ref.current.voice.speakPrompt(nudgeLine(focus, say));
  };

  const timeUp = (readMinutes: number) => {
    // The steps on screen already say what comes next.
    if (callRef.current?.isTry) return;
    const line = say(
      `That is ${readMinutes} minutes. A little more, or done for today?`,
      `${readMinutes} मिनट हो गए। थोड़ा और पढ़ेंगे, या आज के लिए बस?`,
    );
    // Always aloud: someone reading is looking at the page. The mic opens only if they were already talking.
    if (callRef.current?.voice) ask(line);
    else void ref.current.voice.speakPrompt(line);
  };

  /** The Done and Skip buttons. */
  const next = () => {
    const call = callRef.current;
    if (!call) return;
    void ref.current.voice.stopAlwaysOn().then(() => {
      if (callRef.current?.phase === 'recall') {
        ask(wrapUp());
        return;
      }
      if (ref.current.sessionSeconds() < 60 && !call.isTry) {
        hangUp();
        return;
      }
      const line = finishReading();
      if (line) ask(line);
    });
  };

  const addTime = (minutes: number) => {
    void ref.current.voice.stopAlwaysOn();
    ref.current.extendSession(minutes);
  };

  /** Set aside mid-call: move straight to the next book, so "yes" means the new one. */
  const switchBook = (bookId: string) => {
    const call = callRef.current;
    if (!call) return;
    ref.current.beginSitting(bookId, undefined, call.rang);
    update({ bookId, phase: 'opening', chapterId: undefined });
  };

  // No answer to the greeting means they have started reading.
  const phase = deps.call?.phase;
  const { voiceState, vadSpeechActive } = deps.voice;
  useEffect(() => {
    // On a call the mic stays open, so waiting looks like "listening", not "idle".
    if (phase !== 'opening' || vadSpeechActive || (voiceState !== 'idle' && voiceState !== 'listening')) return;
    const isStillAsking = asksSomething(lastMempaLine());
    // Someone new gets as long as they like to say yes.
    if (isStillAsking && callRef.current?.isTry) return;
    const timer = window.setTimeout(() => update({ phase: 'reading' }), isStillAsking && voiceState === 'listening' ? 8000 : 4000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, voiceState, vadSpeechActive]);

  return { answer, begin, chat, start, startOrExtend, beginRecall, finishReading, hangUp, next, nudge, addTime, timeUp, switchBook, askAnother, ask, askAboutCamera, chooseCamera, introduceCamera, testCamera, endTry };
}
