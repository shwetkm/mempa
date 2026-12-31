import { withOpenPdf } from '../lib/readerLook';
import { americanSpeech, prepareAmericanVoice, speaksAmerican } from '../lib/americanVoice';
import { asksSomething } from '../lib/callWords';
import { langOfText, toCode, toLang, voiceChoice } from '../lib/languages';
import { recordedSpeech } from '../lib/recordedSpeech';
import { hearLanguage, startTalk, type TalkLanguage } from '../lib/talkLanguage';
import { loadTranslations } from '../lib/translate';
import { SpeechPlayer } from '../lib/speechPlayer';
import { isLater, isMore, isNo, isSkipQuestion, isStop, isYes } from '../lib/callWords';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import type {
  AccountabilityCheckInRecord,
  AppTheme,
  Book,
  Collection,
  CommitmentCadence,
  DerivedInsight,
  HiddenAgentSignals,
  LanguagePreferences,
  LivingThemeSynthesis,
  ReadingCommitment,
  ReadingSessionRecord,
  RecallSession,
  StructuredMemoryItem,
  SupportedLanguageCode,
  UserMemory,
  VoiceAgentToolCall,
  VoiceAgentToolReceipt,
  VoiceCompanionSurface,
  VoiceCompanionTurn,
} from '../types/mempa';
import type { CompanionVoiceState } from '../components/MempaCompanionVisuals';
import { AlwaysOnVoiceMonitor, type RecordedAudio } from '../lib/audioRecorder';
import {
  SarvamStreamingSttSession,
  type SttTransportMode,
} from '../lib/sarvamStreamStt';
import {
  runVoiceAgentTurn,
  synthesizeBulbulSpeech,
  limitCodeOf,
  transcribeRecallWithSaaras,
} from '../lib/sarvamApi';
import { localDateIso } from '../lib/commitments';

export type VoiceTurnContext = {
  surface: VoiceCompanionSurface;
  focusBook?: Book | null;
  selectedPassage?: string;
  extraSystemContext?: string;
  onTranscriptResolved?: (transcript: string, reply: string | null) => void;
};

export type ParsedAccountabilityPatch = {
  targetMinutesPerSession?: number;
  cadence?: CommitmentCadence;
  targetDate?: string | null;
  obstacle?: string;
  preferredTimeWindow?: string;
};

export function parseAccountabilityVoiceIntent(text: string): ParsedAccountabilityPatch {
  const lower = text.toLowerCase();
  const patch: ParsedAccountabilityPatch = {};

  const minMatch = lower.match(/\b(5|10|15|20|25|30|45|60)\s*(?:min|mins|minute|minutes|m)\b/);
  if (minMatch) {
    const mins = Number(minMatch[1]);
    if (mins >= 5 && mins <= 60) {
      patch.targetMinutesPerSession = mins <= 12 ? 10 : mins <= 17 ? 15 : mins <= 25 ? 20 : mins <= 37 ? 30 : 45;
    }
  }

  if (/\b(every\s*day|daily)\b/.test(lower)) patch.cadence = 'daily';
  else if (/\b(weekday|weekdays|mon.*fri|workday)\b/.test(lower)) patch.cadence = 'weekdays';
  else if (/\b(weekend|weekends|sat.*sun|saturday|sunday)\b/.test(lower)) patch.cadence = 'weekends';
  else if (/\b(3\s*times|three\s*times|thrice)\b/.test(lower)) patch.cadence = 'three_per_week';

  if (/\b(no\s*deadline|no\s*fixed\s*date|gentle\s*pace|whenever)\b/.test(lower)) {
    patch.targetDate = null;
  } else if (/\b(next\s*week|in\s*a\s*week|in\s*1\s*week|7\s*days)\b/.test(lower)) {
    patch.targetDate = localDateIso(7);
  } else if (/\b(two\s*weeks|2\s*weeks|fortnight)\b/.test(lower)) {
    patch.targetDate = localDateIso(14);
  } else if (/\b(this\s*sunday|by\s*sunday)\b/.test(lower)) {
    const now = new Date();
    const delta = now.getDay() === 0 ? 7 : 7 - now.getDay();
    patch.targetDate = localDateIso(delta);
  }

  if (/\b(morning|breakfast|commute)\b/.test(lower)) patch.preferredTimeWindow = 'Morning (8:00 AM)';
  else if (/\b(afternoon|lunch)\b/.test(lower)) patch.preferredTimeWindow = 'Afternoon';
  else if (/\b(before\s*bed|bedtime|night)\b/.test(lower)) patch.preferredTimeWindow = 'Before bed';
  else if (/\b(evening|after\s*work|dinner)\b/.test(lower)) patch.preferredTimeWindow = 'Evening (8:30 PM)';

  if (/\b(late\s*work|busy\s*work|work\s*evenings|office)\b/.test(lower)) patch.obstacle = 'Late work evenings';
  else if (/\b(tabs|distract|phone|social\s*media)\b/.test(lower)) patch.obstacle = 'Too many tabs open';
  else if (/\b(dense|hard|technical|heavy)\b/.test(lower)) patch.obstacle = 'Dense technical sections';
  else if (/\b(tired|exhausted|sleepy|low\s*energy)\b/.test(lower)) patch.obstacle = 'Low energy at night';

  return patch;
}

type UseMempaVoiceCompanionArgs = {
  books: Book[];
  collections?: Collection[];
  recalls: RecallSession[];
  commitments: ReadingCommitment[];
  readingSessions?: ReadingSessionRecord[];
  checkIns?: AccountabilityCheckInRecord[];
  structuredMemories?: StructuredMemoryItem[];
  personalizationProfile?: {
    priorities: string[];
    patterns: string[];
    workingStyles: string[];
  };
  /** Hidden internal behavioral telemetry (never rendered in UI) */
  hiddenSignals?: HiddenAgentSignals;
  derivedInsights?: DerivedInsight[];
  livingThemeSyntheses?: Record<string, LivingThemeSynthesis>;
  userMemories: UserMemory[];
  personalizationEnabled: boolean;
  languagePreferences?: LanguagePreferences;
  currentSurface?: VoiceCompanionSurface;
  currentActiveBook?: Book | null;
  agentPreferences?: {
    dailyGoalMinutes: number;
    minutesToday: number;
    daysReadThisWeek: number;
    skippedToday: boolean;
    appTheme: AppTheme;
    nextSession?: string;
    todayPick?: string;
    nextPick?: string;
    weekPlan?: string;
    sessionInProgress?: boolean;
    /** Read when a message is sent, so the minutes are current */
    getCallContext?: () => string;
    /** How the page looks now, so "bigger" is known to be possible */
    pageLook?: string;
    /** Said in place of a reply that promises something not possible right now */
    replyInstead?: (tools: string[]) => string | undefined;
  };
  turns: VoiceCompanionTurn[];
  pastSessions?: Array<{ id: string; title: string; updatedAt: string; summary: string }>;
  onAppendTurns: (newTurns: VoiceCompanionTurn[]) => void;
  onExecuteToolCalls?: (
    calls: VoiceAgentToolCall[],
    focusBook: Book | null,
    recentUserText: string,
    modality?: 'voice' | 'text',
  ) => VoiceAgentToolReceipt[];
  onVoiceMinimize?: () => void;
  /** Runs once the agent has finished saying its reply */
  onReplySpoken?: () => void;
  conversationRef?: MutableRefObject<VoiceConversation | null>;
  /** How long a pause ends the reader's turn. Remembering out loud needs longer. */
  answerPauseMs?: number;
  /** How long an unanswered mic stays open */
  listenTimeoutMs?: number;
  /** On a call the mic stays open between turns. Silence is never sent anywhere. */
  keepMicOpen?: boolean;
};

export type ConversationReply = {
  text: string;
  /** Keep the mic open for an answer */
  listen?: boolean;
  after?: () => void;
  /** The conversation has already asked its next question, so this turn adds nothing */
  handedOver?: boolean;
  silent?: boolean;
};

/** A call in progress. It gets the first chance to answer; the agent handles whatever it does not claim. */
export type VoiceConversation = {
  claims: (text: string) => Promise<boolean>;
  handle: (text: string, modality: 'voice' | 'text') => Promise<ConversationReply>;
  pendingQuestion: () => string;
};

const SLEEP_COMMAND_RE =
  /^(stop|stop listening|go to sleep|sleep|sleep now|mute|mute mic|mute yourself|be quiet|quiet|shut up|hush|pause listening|never mind|bye|goodbye|bye mempa|goodnight|stand by|चुप|चुप हो जाओ|चुप रहो|ए चुप|अरे चुप|सो जाओ|म्यूट|म्यूट करो|बंद करो|रुक जाओ|बस करो|मत सुनो|chup|chup ho jao|chup raho|so jao|mute karo|band karo|mat suno|bas karo)$/i;

const SLEEP_PHRASE_RE =
  /\b(go to sleep|stop listening|put yourself to sleep|mute yourself|stop eavesdropping|don't listen)\b|(बातें मत सुन|मत सुनिए|जासूस मत बन|चुप हो जाओ|चुप रहो|सो जाओ|म्यूट कर)/i;

const MINIMIZE_COMMAND_RE =
  /^(minimize|minimize yourself|hide|hide yourself|minimize हो जाओ|मिनिमाइज|मिनिमाइज हो जाओ|छुप जाओ|नीचे जाओ)$/i;

/**
 * Always-On, Full-Duplex Tool-Calling Voice Agent Engine:
 * - Keeps microphone continuously active with AEC (`AlwaysOnVoiceMonitor`)
 * - Streams live 16kHz WAV chunks to Sarvam Saaras v4 WS VAD (`/ws/stt`) with automatic Adaptive VAD fallback
 * - Watches for instant voice barge-in while Mempa is speaking/thinking
 * - Calls `/api/ai/agent` (Sarvam 105B with full workspace context & typed tools) and executes real app actions
 * - Supports instant multilingual Sleep / Mute / Minimize voice commands and single-audio coordination with Reader Listen Mode
 */
export function useMempaVoiceCompanion({
  books,
  collections = [],
  recalls,
  commitments,
  structuredMemories = [],
  personalizationProfile,
  hiddenSignals,
  derivedInsights = [],
  livingThemeSyntheses = {},
  languagePreferences,
  currentSurface = 'today',
  currentActiveBook = null,
  agentPreferences,
  turns,
  pastSessions = [],
  onAppendTurns,
  onExecuteToolCalls,
  onVoiceMinimize,
  onReplySpoken,
  conversationRef,
  answerPauseMs = 1600,
  listenTimeoutMs = 25_000,
  keepMicOpen = false,
}: UseMempaVoiceCompanionArgs) {
  const [voiceState, setVoiceState] = useState<CompanionVoiceState>('idle');
  const [alwaysOnActive, setAlwaysOnActive] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [vadSpeechActive, setVadSpeechActive] = useState(false);
  const [livePartialTranscript, setLivePartialTranscript] = useState('');
  const [sttTransport, setSttTransport] = useState<SttTransportMode>('live-ws');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audioOutputEnabled, setAudioOutputEnabled] = useState(true);
  /**
   * Off (default): the mic rests after Mempa answers, unless Mempa just asked a question.
   * On: the mic stays open for a longer back-and-forth.
   */
  const [handsFree, setHandsFree] = useState(false);
  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree || keepMicOpen;
  const [lastFailedAttempt, setLastFailedAttempt] = useState<{
    text: string;
    modality: 'voice' | 'text';
    context: VoiceTurnContext;
  } | null>(null);

  const monitorRef = useRef<AlwaysOnVoiceMonitor | null>(null);
  const wsSessionRef = useRef<SarvamStreamingSttSession | null>(null);
  const wsSpeechEndTimerRef = useRef<number | null>(null);
  const latestPartialRef = useRef<string>('');
  const activeContextRef = useRef<VoiceTurnContext>({ surface: 'talk' });
  const processingUtteranceRef = useRef(false);
  const audioElRef = useRef<SpeechPlayer | null>(null);
  const playbackResolveRef = useRef<(() => void) | null>(null);
  const runIdRef = useRef(0);
  const alwaysOnRef = useRef(false);
  alwaysOnRef.current = alwaysOnActive && !micMuted;
  const turnsRef = useRef(turns);
  turnsRef.current = turns;
  const pastSessionsRef = useRef(pastSessions);
  pastSessionsRef.current = pastSessions;
  const currentSurfaceRef = useRef<VoiceCompanionSurface>(currentSurface);
  currentSurfaceRef.current = currentSurface;
  const currentActiveBookRef = useRef<Book | null>(currentActiveBook);
  currentActiveBookRef.current = currentActiveBook;
  const onVoiceMinimizeRef = useRef(onVoiceMinimize);
  onVoiceMinimizeRef.current = onVoiceMinimize;

  const shortSoundRef = useRef(false);
  const pausedAudioRef = useRef<SpeechPlayer | null>(null);
  const keepMicOpenRef = useRef(keepMicOpen);
  keepMicOpenRef.current = keepMicOpen;
  const onReplySpokenRef = useRef(onReplySpoken);
  onReplySpokenRef.current = onReplySpoken;
  const answerPauseRef = useRef(answerPauseMs);
  answerPauseRef.current = answerPauseMs;

  const preferredLang = toLang(languagePreferences?.preferredExplanationLanguage);
  const ttsSpeaker = voiceChoice(languagePreferences?.preferredTtsSpeaker);
  // One language for the whole conversation. The call, the agent, the checker and the voice all follow it.
  const talkRef = useRef<TalkLanguage>(startTalk(preferredLang));
  const talkCode = () => toCode(talkRef.current.lang);
  useEffect(() => {
    talkRef.current = startTalk(preferredLang);
    void loadTranslations(preferredLang);
  }, [preferredLang]);

  /**
   * Told "Hindi", Sarvam turns Tamil speech into Hindi, so a full sentence is left for it to recognise.
   * A single word is too short for that, so it is heard in the language the talk is already in.
   */
  const speechLanguageFor = (seconds: number): string => {
    const current = talkRef.current.lang;
    return (current === 'en' || current === 'hi') && seconds >= 1.2 ? 'auto' : talkCode();
  };
  const speechLanguageRef = useRef(speechLanguageFor);
  speechLanguageRef.current = speechLanguageFor;

  /** Goes up each time Mempa is told to stop, so a line in several pieces does not carry on with the next one. */
  const stopsRef = useRef(0);
  const stopPlayback = useCallback(() => {
    stopsRef.current += 1;
    if (audioElRef.current) {
      audioElRef.current.stop();
      audioElRef.current = null;
    }
    if (playbackResolveRef.current) {
      const resolve = playbackResolveRef.current;
      playbackResolveRef.current = null;
      resolve();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, []);

  const clearWsSpeechEndTimer = useCallback(() => {
    if (wsSpeechEndTimerRef.current !== null) {
      window.clearTimeout(wsSpeechEndTimerRef.current);
      wsSpeechEndTimerRef.current = null;
    }
  }, []);

  const wsConnectedRef = useRef(false);
  const wsEverHeardSpeechRef = useRef(false);
  const wsOpeningRunIdRef = useRef<number | null>(null);
  const wsUnsupportedRef = useRef(false);

  const closeWsSession = useCallback(() => {
    clearWsSpeechEndTimer();
    wsConnectedRef.current = false;
    wsEverHeardSpeechRef.current = false;
    wsOpeningRunIdRef.current = null;
    if (wsSessionRef.current) {
      wsSessionRef.current.close();
      wsSessionRef.current = null;
    }
  }, [clearWsSpeechEndTimer]);

  const openWsForNextUtterance = useCallback(
    async (myRunId: number) => {
      // No live audio to stream: opening a socket would only add a wait and drop short answers like "haan".
      if (monitorRef.current && !monitorRef.current.streamsLiveAudio()) {
        setSttTransport('adaptive-vad-rest');
        return;
      }
      // Skip retrying /ws/stt after first 404/refusal (e.g. serverless production)
      if (wsUnsupportedRef.current) {
        setSttTransport('adaptive-vad-rest');
        return;
      }
      // Prevent duplicate concurrent WS opens for the same active run
      if (wsOpeningRunIdRef.current === myRunId && wsSessionRef.current) return;
      closeWsSession();
      wsOpeningRunIdRef.current = myRunId;
      latestPartialRef.current = '';
      try {
        const session = new SarvamStreamingSttSession();
        // Attach immediately so chunks captured during barge-in queue into session.pendingChunks
        wsSessionRef.current = session;
        await session.connect(talkCode(), {
          onSpeechStart: () => {
            if (runIdRef.current !== myRunId) return;
            wsEverHeardSpeechRef.current = true;
            clearWsSpeechEndTimer();
            setVadSpeechActive(true);
          },
          onSpeechEnd: () => {
            if (runIdRef.current !== myRunId) return;
            clearWsSpeechEndTimer();
            // Give a natural human pause window before ending the turn so thinking pauses ("...but", "...ये") aren't cut off!
            const tail = latestPartialRef.current.trim();
            const endsWithConnector =
              /(?:\b(but|and|so|or|because|that|if|then|to|with|like|um|uh)|(?:लेकिन|पर|और|तो|कि|ये|यह|मतलब|क्योंकि))[.,\s]*$/i.test(
                tail,
              );
            const graceMs = endsWithConnector ? 1450 : 680;
            wsSpeechEndTimerRef.current = window.setTimeout(() => {
              wsSpeechEndTimerRef.current = null;
              if (runIdRef.current !== myRunId) return;
              setVadSpeechActive(false);
              if (
                monitorRef.current &&
                monitorRef.current.getMode() === 'listening' &&
                !processingUtteranceRef.current
              ) {
                const recorded = monitorRef.current.flushCurrentUtterance();
                void handleUtteranceCompleteRef.current?.(recorded);
              }
            }, graceMs);
          },
          onPartialTranscript: (partial) => {
            if (runIdRef.current !== myRunId) return;
            if (partial.trim()) wsEverHeardSpeechRef.current = true;
            latestPartialRef.current = partial;
            setLivePartialTranscript(partial);
          },
          onFinalTranscript: (finalText) => {
            if (runIdRef.current !== myRunId) return;
            if (finalText.trim()) wsEverHeardSpeechRef.current = true;
            latestPartialRef.current = finalText;
            setLivePartialTranscript(finalText);
          },
        });
        if (runIdRef.current !== myRunId) {
          session.close();
          if (wsSessionRef.current === session) wsSessionRef.current = null;
          return;
        }
        wsConnectedRef.current = true;
        setSttTransport('live-ws');
      } catch {
        wsConnectedRef.current = false;
        wsUnsupportedRef.current = true;
        if (wsSessionRef.current) {
          wsSessionRef.current.close();
          wsSessionRef.current = null;
        }
        setSttTransport('adaptive-vad-rest');
      } finally {
        if (wsOpeningRunIdRef.current === myRunId) {
          wsOpeningRunIdRef.current = null;
        }
      }
    },
    [closeWsSession, clearWsSpeechEndTimer],
  );

  const resumeAlwaysOnListening = useCallback(
    async (myRunId: number) => {
      if (!monitorRef.current || !alwaysOnRef.current || runIdRef.current !== myRunId) return;
      monitorRef.current.setMode('listening');
      setVoiceState('listening');
      setVadSpeechActive(false);
      setLivePartialTranscript('');
      await openWsForNextUtterance(myRunId);
    },
    [openWsForNextUtterance],
  );

  const speakWithBulbul = useCallback(
    async (
      text: string,
      langCode: SupportedLanguageCode,
      myRunId: number,
      opts?: { sleepAfter?: boolean; listenAfter?: boolean },
    ) => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('mempa:audio-claim', { detail: { owner: 'voice-agent' } }));
      }
      if (!audioOutputEnabled || !text.trim()) {
        if (runIdRef.current === myRunId) {
          if (opts?.sleepAfter) {
            await stopAlwaysOnRef.current?.();
          } else if (alwaysOnRef.current && monitorRef.current) {
            await resumeAlwaysOnListening(myRunId);
          } else {
            setVoiceState('idle');
          }
        }
        return;
      }

      // Keep mic open in barge_in_watch mode while Mempa speaks so interrupting by voice works instantaneously!
      setVoiceState('speaking');

      // Match TTS language & voice cleanly to the actual script of Mempa's reply
      const resolvedLang = toCode(langOfText(text, toLang(langCode)) || 'en');
      const stops = stopsRef.current;
      const isStopped = () => runIdRef.current !== myRunId || stopsRef.current !== stops;
      const american = resolvedLang === 'en-IN' && toLang(langCode) === 'en' && (await speaksAmerican());
      if (runIdRef.current !== myRunId) return;
      const recorded = american ? null : await recordedSpeech({ text, languageCode: resolvedLang, voiceLanguage: langCode, speaker: ttsSpeaker });
      if (runIdRef.current !== myRunId) return;
      const speak = () =>
        synthesizeBulbulSpeech({ text: text.slice(0, 900), languageCode: resolvedLang, voiceLanguage: langCode, speaker: ttsSpeaker, pace: 1.0, talk: true });

      const play = async (sound: string | ArrayBuffer) => {
        const audio = new SpeechPlayer(sound);
        audioElRef.current = audio;
        // Engage Silero barge-in watch & calibrate speaker-echo floor right as real audio starts playing!
        if (monitorRef.current && alwaysOnRef.current) {
          monitorRef.current.setMode('barge_in_watch');
          monitorRef.current.markPlaybackStarted();
        }
        await new Promise<void>((resolve) => {
          // Some devices accept audio and never play it. Do not leave the call hanging on that.
          let lastTime = -1;
          const watchdog = window.setInterval(() => {
            if (audio.paused && pausedAudioRef.current === audio) return;
            if (audio.currentTime === lastTime) done();
            lastTime = audio.currentTime;
          }, 4000);
          const done = () => {
            window.clearInterval(watchdog);
            if (playbackResolveRef.current === done) playbackResolveRef.current = null;
            resolve();
          };
          playbackResolveRef.current = done;
          audio.onended = done;
          void audio.play().catch(done);
        });
      };

      try {
        if (american) {
          let heard = false;
          try {
            for await (const sound of americanSpeech(text.slice(0, 900))) {
              if (isStopped()) return;
              heard = true;
              await play(sound);
              if (isStopped()) return;
            }
          } catch {
            // Said in the usual voice below, unless part of it was already heard.
          }
          if (heard || isStopped()) return;
        }
        // One more try keeps a brief hiccup from leaving a silent line in the middle of a talk.
        const tts: Partial<Awaited<ReturnType<typeof speak>>> | null = recorded ? { audioBase64: recorded } : await speak().catch(() => (runIdRef.current === myRunId ? speak() : null));
        if (runIdRef.current !== myRunId || !tts) return;
        if (tts.limitMessage) setErrorMsg(tts.limitMessage);

        if (tts.audioBase64) {
          await play(tts.audioBase64);
        } else if (tts.awaitingKey && 'speechSynthesis' in window) {
          // Only when running without a Sarvam key.
          monitorRef.current?.markPlaybackStarted();
          await new Promise<void>((resolve) => {
            const done = () => {
              if (playbackResolveRef.current === done) playbackResolveRef.current = null;
              resolve();
            };
            playbackResolveRef.current = done;
            const utter = new SpeechSynthesisUtterance(text.slice(0, 360));
            utter.lang = resolvedLang;
            utter.onend = done;
            utter.onerror = done;
            window.speechSynthesis.speak(utter);
          });
        }
      } catch {
        // Silent fallback — transcript is always visible
      } finally {
        if (runIdRef.current === myRunId) {
          if (opts?.sleepAfter) {
            await stopAlwaysOnRef.current?.();
          } else if (alwaysOnRef.current && monitorRef.current) {
            // Brief 260ms room-reverb cooldown before reopening mic so speaker tail never triggers a phantom turn
            await new Promise((r) => window.setTimeout(r, 260));
            const mempaAskedSomething = /[?？]\s*["”’)]*\s*$/.test(text.trim());
            if (runIdRef.current === myRunId && !handsFreeRef.current && !mempaAskedSomething && !opts?.listenAfter) {
              await stopAlwaysOnRef.current?.();
              return;
            }
            if (runIdRef.current === myRunId && alwaysOnRef.current && monitorRef.current) {
              await resumeAlwaysOnListening(myRunId);
            }
          } else {
            setVoiceState('idle');
          }
        }
      }
    },
    [audioOutputEnabled, resumeAlwaysOnListening, ttsSpeaker],
  );

  const makeMempaTurn = useCallback(
    (text: string, context: VoiceTurnContext): VoiceCompanionTurn => ({
      id: `vturn-m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'mempa',
      text,
      modality: 'voice',
      languageCode: talkCode(),
      surface: context.surface,
      bookId: context.focusBook?.id,
      bookTitle: context.focusBook?.title,
      createdAt: new Date().toISOString(),
    }),
    [],
  );

  const sendTextTurn = useCallback(
    async (
      rawText: string,
      modality: 'voice' | 'text',
      context: VoiceTurnContext,
    ): Promise<string | null> => {
      const cleaned = rawText.trim();
      if (!cleaned) return null;
      const heardIn = talkRef.current.lang;
      talkRef.current = hearLanguage(talkRef.current, cleaned);
      if (talkRef.current.lang !== heardIn) await loadTranslations(talkRef.current.lang);

      stopPlayback();
      closeWsSession();
      runIdRef.current += 1;
      const myRunId = runIdRef.current;
      activeContextRef.current = context;
      setErrorMsg(null);
      setLastFailedAttempt(null);

      // Mute mic briefly during fast ~350ms LLM thinking so ambient noise cannot abort TTS before it starts;
      // barge_in_watch re-engages right when TTS playback starts via `speakWithBulbul`.
      if (monitorRef.current && alwaysOnRef.current) {
        monitorRef.current.setMode('muted');
      }

      const effectiveSurface = context.surface || currentSurfaceRef.current;
      const effectiveFocusBook =
        context.focusBook !== undefined ? context.focusBook : currentActiveBookRef.current;

      const userTurn: VoiceCompanionTurn = {
        id: `vturn-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        text: cleaned,
        modality,
        languageCode: talkCode(),
        surface: effectiveSurface,
        bookId: effectiveFocusBook?.id,
        bookTitle: effectiveFocusBook?.title,
        createdAt: new Date().toISOString(),
      };
      onAppendTurns([userTurn]);
      setVoiceState('thinking');

      try {
        const conversation = conversationRef?.current;
        if (conversation && (await conversation.claims(cleaned))) {
          if (runIdRef.current !== myRunId) return null;
          const reply = await conversation.handle(cleaned, modality);
          if (runIdRef.current !== myRunId) return null;
          if (reply.handedOver) {
            setVoiceState('idle');
            return null;
          }
          if (reply.text) {
            onAppendTurns([makeMempaTurn(reply.text, { surface: effectiveSurface, focusBook: effectiveFocusBook })]);
          }
          if (reply.silent) setVoiceState('idle');
          else await speakWithBulbul(reply.text, talkCode(), myRunId, { listenAfter: reply.listen });
          reply.after?.();
          return reply.text;
        }
        const res = await runVoiceAgentTurn({
          message: context.extraSystemContext
            ? `${cleaned}\n[Context hint: ${context.extraSystemContext}]`
            : cleaned,
          history: turnsRef.current
            .filter((t) => !/^\s*[\[{]/.test(t.text))
            .slice(-8)
            .map((t) => {
              const actionsTag =
                t.role === 'mempa' && t.toolActions && t.toolActions.length > 0
                  ? ` [Completed actions: ${t.toolActions.map((a) => `${a.label}${a.detail ? ` (${a.detail})` : ''}`).join('; ')}]`
                  : '';
              return {
                role: t.role,
                text: `${t.text}${actionsTag}`,
              };
            }),
          surface: effectiveSurface,
          activeBook: effectiveFocusBook || null,
          selectedPassage: context.selectedPassage,
          books,
          collections,
          commitments,
          memories: structuredMemories,
          personalizationProfile,
          hiddenSignals,
          derivedInsights,
          livingThemeSyntheses,
          recalls,
          pastSessions: pastSessionsRef.current,
          preferences: {
            dailyGoalMinutes: agentPreferences?.dailyGoalMinutes ?? 15,
            minutesToday: agentPreferences?.minutesToday ?? 0,
            daysReadThisWeek: agentPreferences?.daysReadThisWeek ?? 0,
            skippedToday: agentPreferences?.skippedToday ?? false,
            appTheme: agentPreferences?.appTheme ?? 'daylight',
            nextSession: agentPreferences?.nextSession,
            todayPick: agentPreferences?.todayPick,
            nextPick: agentPreferences?.nextPick,
            weekPlan: agentPreferences?.weekPlan,
            sessionInProgress: agentPreferences?.sessionInProgress ?? false,
            callContext: agentPreferences?.getCallContext?.(),
            pageLook: withOpenPdf(agentPreferences?.pageLook),
            todayIso: localDateIso(0),
          },
          responseLanguage: talkCode(),
        });

        if (runIdRef.current !== myRunId) return null;

        const wantsSleep = (res.toolCalls || []).some(
          (tc) =>
            tc.tool === 'control_voice_agent' &&
            (tc.args?.action === 'sleep' || tc.args?.action === 'mute'),
        );

        const toolReceipts =
          res.toolCalls && res.toolCalls.length > 0 && onExecuteToolCalls
            ? onExecuteToolCalls(
                res.toolCalls,
                effectiveFocusBook || null,
                [...turnsRef.current.filter((t) => t.role === 'user').slice(-4).map((t) => t.text), cleaned].join('\n'),
                modality,
              )
            : [];

        // The recall question is asked next, in this same conversation. A second one here would confuse the reader.
        if (toolReceipts.some((r) => r.tool === 'start_recall')) {
          setVoiceState('idle');
          return null;
        }
        const answered = agentPreferences?.replyInstead?.((res.toolCalls || []).map((c) => c.tool)) || (res.reply || '').trim() || 'Done. Let me know what you’d like to do next.';
        const pending = conversationRef?.current?.pendingQuestion() || '';
        const replyText = pending && !asksSomething(answered) ? `${answered} ${pending}` : answered;
        const mempaTurn: VoiceCompanionTurn = {
          id: `vturn-m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'mempa',
          text: replyText,
          modality: 'voice',
          languageCode: talkCode(),
          surface: effectiveSurface,
          bookId: effectiveFocusBook?.id,
          bookTitle: effectiveFocusBook?.title,
          citations: (res.citations || []).slice(0, 3),
          toolActions: toolReceipts.length > 0 ? toolReceipts : undefined,
          createdAt: new Date().toISOString(),
        };
        onAppendTurns([mempaTurn]);
        await speakWithBulbul(replyText, talkCode(), myRunId, { sleepAfter: wantsSleep });
        onReplySpokenRef.current?.();
        return replyText;
      } catch (err) {
        if (runIdRef.current !== myRunId) return null;
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not reach Mempa right now. Check your connection or try again.';
        setErrorMsg(msg);
        setLastFailedAttempt({ text: cleaned, modality, context });
        if (limitCodeOf(msg)) {
          await stopAlwaysOnRef.current?.();
          setVoiceState('idle');
        } else if (alwaysOnRef.current && monitorRef.current) {
          await resumeAlwaysOnListening(myRunId);
        } else {
          setVoiceState('idle');
        }
        return null;
      }
    },
    [
      agentPreferences,
      books,
      closeWsSession,
      collections,
      commitments,
      derivedInsights,
      hiddenSignals,
      livingThemeSyntheses,
      conversationRef,
      makeMempaTurn,
      onAppendTurns,
      onExecuteToolCalls,
      personalizationProfile,
      recalls,
      resumeAlwaysOnListening,
      speakWithBulbul,
      stopPlayback,
      structuredMemories,
    ],
  );

  const isAwaitingAnswer = () => {
    const last = [...turnsRef.current].reverse().find((t) => t.role === 'mempa')?.text || '';
    return asksSomething(last);
  };

  /** Mempa paused for a sound that turned out to be nothing, so it carries on where it left off. */
  const carryOnSpeaking = useCallback((): boolean => {
    const audio = pausedAudioRef.current;
    pausedAudioRef.current = null;
    if (!audio || audioElRef.current !== audio || !playbackResolveRef.current) return false;
    monitorRef.current?.setMode('barge_in_watch');
    monitorRef.current?.markPlaybackStarted();
    setVadSpeechActive(false);
    setVoiceState('speaking');
    void audio.play().catch(() => playbackResolveRef.current?.());
    return true;
  }, []);

  const handleUtteranceComplete = useCallback(
    async (recorded: RecordedAudio) => {
      if (processingUtteranceRef.current) return;
      processingUtteranceRef.current = true;
      // Always sync live surface & open book right before processing a spoken utterance
      const liveContext: VoiceTurnContext = {
        ...activeContextRef.current,
        surface:
          activeContextRef.current.surface === 'commitment_onboarding'
            ? 'commitment_onboarding'
            : currentSurfaceRef.current,
        focusBook:
          activeContextRef.current.surface === 'commitment_onboarding'
            ? activeContextRef.current.focusBook
            : currentActiveBookRef.current,
      };
      const context = liveContext;

      // Mute mic briefly during transcription + thinking so ambient clicks don't cause silent-TTS aborts
      if (monitorRef.current && alwaysOnRef.current) {
        monitorRef.current.setMode('muted');
      }
      setVadSpeechActive(false);
      // While someone reads, wait for real words before showing anything.
      if (!keepMicOpenRef.current || isAwaitingAnswer()) setVoiceState('thinking');

      const wasShortSound = shortSoundRef.current;
      shortSoundRef.current = false;
      try {
        let transcript = '';
        const cachedWsTranscript = latestPartialRef.current.trim();
        const wasWsConnected = wsConnectedRef.current;
        const hadWsSpeech = wsEverHeardSpeechRef.current;
        if (wsSessionRef.current) {
          const ws = wsSessionRef.current;
          wsSessionRef.current = null;
          wsConnectedRef.current = false;
          wsEverHeardSpeechRef.current = false;
          // If WS already delivered a final/non-empty transcript during the pause window, avoid waiting/re-transcribing!
          const finalized = (await ws.flushAndFinalize(cachedWsTranscript ? 250 : 1200)).trim();
          transcript = finalized || cachedWsTranscript;
        } else if (cachedWsTranscript) {
          transcript = cachedWsTranscript;
        }
        // Only fall back to REST STT if WS wasn't connected, OR WS heard speech without emitting text, OR audio is substantial (>= 1.1s)
        if (!transcript && (!wasWsConnected || hadWsSpeech || recorded.durationSec >= 1.1) && recorded.durationSec >= 0.3) {
          const stt = await transcribeRecallWithSaaras({
            audioBase64: recorded.base64,
            mimeType: recorded.mimeType,
            languageCode: speechLanguageRef.current(recorded.durationSec),
            mode: 'codemix',
            keyterms: context.focusBook?.keyterms || [],
            bookTitle: context.focusBook?.title || 'Mempa Reading Companion',
          });
          transcript = (stt.transcript || '').trim();
        }

        setLivePartialTranscript('');
        processingUtteranceRef.current = false;

        const cleanCore = transcript.replace(/[^\p{L}\p{M}\p{N}\s]/gu, '').trim();
        // Ignore empty, 1-char clicks, or ultra-short ambient filler hallucinations (e.g. "हाँ", "और" from speaker/room clicks)
        // A short "haan" is noise in the middle of nothing, but an answer right after a question.
        const lastMempaText = [...turnsRef.current].reverse().find((t) => t.role === 'mempa')?.text || '';
        const mempaIsWaiting = /[?？]\s*$/.test(lastMempaText.trim());
        // A sound caught by volume alone counts only if it turned out to be a plain answer.
        const isUnclearSound =
          wasShortSound && ![isYes, isNo, isMore, isLater, isStop, isSkipQuestion].some((is) => is(transcript));
        const isTinyAmbientNoise =
          isUnclearSound ||
          !cleanCore ||
          cleanCore.length < 2 ||
          (!mempaIsWaiting &&
            recorded.durationSec < 0.75 && cleanCore.length <= 3 && /^(हाँ|हा|और|हम्म|अ|uh|um|hm|ah)$/i.test(cleanCore));
        if (isTinyAmbientNoise) {
          if (!wasShortSound) monitorRef.current?.rejectSound();
          if (carryOnSpeaking()) return;
          if (alwaysOnRef.current && monitorRef.current) {
            await resumeAlwaysOnListening(runIdRef.current);
          } else {
            setVoiceState('idle');
          }
          return;
        }

        monitorRef.current?.confirmVoice(recorded.level);
        pausedAudioRef.current = null;

        // Instant multilingual voice Sleep / Mute / Minimize commands (releases mic completely so red dot turns off!)
        if (MINIMIZE_COMMAND_RE.test(cleanCore)) {
          onVoiceMinimizeRef.current?.();
          if (alwaysOnRef.current && monitorRef.current) {
            await resumeAlwaysOnListening(runIdRef.current);
          } else {
            setVoiceState('idle');
          }
          return;
        }
        // On a call, "bas" or "bye" means done reading, not just mic off.
        const isForCall = conversationRef?.current?.claims(transcript);
        if (!isForCall && (SLEEP_COMMAND_RE.test(cleanCore) || SLEEP_PHRASE_RE.test(transcript))) {
          await stopAlwaysOnRef.current?.();
          onVoiceMinimizeRef.current?.();
          return;
        }

        const reply = await sendTextTurn(transcript, 'voice', context);
        context.onTranscriptResolved?.(transcript, reply);
      } catch (err) {
        processingUtteranceRef.current = false;
        setLivePartialTranscript('');
        const msg =
          err instanceof Error
            ? err.message
            : 'Voice transcription failed. Try again or type below.';
        setErrorMsg(msg);
        if (limitCodeOf(msg)) {
          await stopAlwaysOnRef.current?.();
          setVoiceState('idle');
          return;
        }
        if (carryOnSpeaking()) return;
        if (alwaysOnRef.current && monitorRef.current) {
          await resumeAlwaysOnListening(runIdRef.current);
        } else {
          setVoiceState('idle');
        }
      }
    },
    [carryOnSpeaking, conversationRef, resumeAlwaysOnListening, sendTextTurn],
  );

  const handleUtteranceCompleteRef = useRef(handleUtteranceComplete);
  handleUtteranceCompleteRef.current = handleUtteranceComplete;

  /**
   * Starts (or updates context for) the Always-On full-duplex voice session.
   * Once running, stays live continuously with instant voice barge-in until muted or destroyed.
   */
  const startAlwaysOn = useCallback(
    async (context?: VoiceTurnContext) => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('mempa:audio-claim', { detail: { owner: 'voice-agent' } }));
      }
      if (context) activeContextRef.current = context;
      setErrorMsg(null);
      setMicMuted(false);
      if (talkRef.current.lang === 'en') void prepareAmericanVoice();

      if (monitorRef.current?.isRunning()) {
        alwaysOnRef.current = true;
        setAlwaysOnActive(true);
        stopPlayback();
        runIdRef.current += 1;
        await resumeAlwaysOnListening(runIdRef.current);
        return;
      }

      stopPlayback();
      closeWsSession();
      runIdRef.current += 1;
      const myRunId = runIdRef.current;

      try {
        const monitor = new AlwaysOnVoiceMonitor();
        await monitor.start(
          {
            onLevel: (lvl) => setMicLevel(lvl),
            onSpeechStart: () => {
              clearWsSpeechEndTimer();
              setVadSpeechActive(true);
              setVoiceState('listening');
            },
            onBargeIn: () => {
              // Pause first. Only real words end what Mempa was saying.
              const audio = audioElRef.current;
              if (audio && !audio.paused && !audio.ended) {
                audio.pause();
                pausedAudioRef.current = audio;
                setLivePartialTranscript('');
                return;
              }
              stopPlayback();
              processingUtteranceRef.current = false;
              runIdRef.current += 1;
              const bargeRunId = runIdRef.current;
              setVadSpeechActive(true);
              setLivePartialTranscript('');
              setVoiceState('listening');
              void openWsForNextUtterance(bargeRunId);
            },
            onSpeechEnd: (recorded) => {
              void handleUtteranceCompleteRef.current(recorded);
            },
            isAwaitingAnswer,
            onSoundIgnored: () => {
              setVadSpeechActive(false);
              carryOnSpeaking();
            },
            onShortSound: (recorded) => {
              if (!isAwaitingAnswer() || processingUtteranceRef.current) return;
              shortSoundRef.current = true;
              void handleUtteranceCompleteRef.current(recorded);
            },
            onChunk: (base64Wav) => {
              wsSessionRef.current?.sendWavChunk(base64Wav);
            },
          },
          { silenceMs: answerPauseRef.current, minSpeechMs: 180 },
        );

        if (runIdRef.current !== myRunId) {
          await monitor.destroy();
          return;
        }

        monitorRef.current = monitor;
        alwaysOnRef.current = true;
        setAlwaysOnActive(true);
        setVoiceState('listening');
        await openWsForNextUtterance(myRunId);
      } catch (err) {
        setAlwaysOnActive(false);
        setVoiceState('idle');
        const rawMsg = err instanceof Error ? err.message : String(err);
        if (/denied|notallowed|permission/i.test(rawMsg)) {
          setErrorMsg('Your browser blocked the mic. Allow it in the address bar, or just type instead.');
        } else {
          setErrorMsg(`Microphone unavailable (${rawMsg}). You can type below anytime.`);
        }
      }
    },
    [carryOnSpeaking, closeWsSession, openWsForNextUtterance, resumeAlwaysOnListening, stopPlayback],
  );

  /** The reader tapped the mic, so make sure a softer voice gets through. */
  const startListening = useCallback(
    async (context?: VoiceTurnContext) => {
      await startAlwaysOn(context);
      monitorRef.current?.relaxGate();
    },
    [startAlwaysOn],
  );

  const toggleMute = useCallback(async (context?: VoiceTurnContext) => {
    if (!monitorRef.current?.isRunning()) {
      await startAlwaysOn(context);
      return;
    }
    if (micMuted) {
      setMicMuted(false);
      alwaysOnRef.current = true;
      stopPlayback();
      runIdRef.current += 1;
      await resumeAlwaysOnListening(runIdRef.current);
    } else {
      setMicMuted(true);
      alwaysOnRef.current = false;
      stopPlayback();
      closeWsSession();
      monitorRef.current.setMode('muted');
      setVadSpeechActive(false);
      setLivePartialTranscript('');
      setVoiceState('idle');
    }
  }, [closeWsSession, micMuted, resumeAlwaysOnListening, startAlwaysOn, stopPlayback]);

  const stopAlwaysOn = useCallback(async () => {
    runIdRef.current += 1;
    alwaysOnRef.current = false;
    stopPlayback();
    closeWsSession();
    if (monitorRef.current) {
      await monitorRef.current.destroy();
      monitorRef.current = null;
    }
    processingUtteranceRef.current = false;
    setAlwaysOnActive(false);
    setMicMuted(false);
    setMicLevel(0);
    setVadSpeechActive(false);
    setLivePartialTranscript('');
    setVoiceState('idle');
  }, [closeWsSession, stopPlayback]);

  const stopAlwaysOnRef = useRef(stopAlwaysOn);
  stopAlwaysOnRef.current = stopAlwaysOn;

  // Never leave a hot mic behind: rest after 25 quiet seconds unless hands-free is on.
  useEffect(() => {
    if (!alwaysOnActive || micMuted || handsFree || keepMicOpen || voiceState !== 'listening' || vadSpeechActive) return;
    const timer = window.setTimeout(() => void stopAlwaysOnRef.current(), listenTimeoutMs);
    return () => window.clearTimeout(timer);
  }, [alwaysOnActive, micMuted, handsFree, keepMicOpen, voiceState, vadSpeechActive, listenTimeoutMs]);

  // Single-audio coordination: if Reader's Listen Mode claims audio, put Voice Agent to sleep so two voices never overlap!
  useEffect(() => {
    const onAudioClaim = (ev: Event) => {
      const owner = (ev as CustomEvent<{ owner?: string }>).detail?.owner;
      if (owner && owner !== 'voice-agent') {
        void stopAlwaysOnRef.current();
      }
    };
    window.addEventListener('mempa:audio-claim', onAudioClaim);
    return () => window.removeEventListener('mempa:audio-claim', onAudioClaim);
  }, []);

  const interrupt = useCallback(async () => {
    // Interrupt stops Mempa speaking immediately and switches right back to listening if Always-On is active!
    runIdRef.current += 1;
    const myRunId = runIdRef.current;
    stopPlayback();
    processingUtteranceRef.current = false;
    if (alwaysOnRef.current && monitorRef.current?.isRunning()) {
      await resumeAlwaysOnListening(myRunId);
    } else {
      closeWsSession();
      setVoiceState('idle');
    }
  }, [closeWsSession, resumeAlwaysOnListening, stopPlayback]);

  // Instant 0ms keyboard interrupt (Escape) whenever Mempa is speaking or thinking
  useEffect(() => {
    if (voiceState !== 'speaking' && voiceState !== 'thinking') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      void interrupt();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [interrupt, voiceState]);

  /** Says something once, without waiting for an answer. It joins the conversation, so "what did you say?" works. */
  const speakPrompt = useCallback(
    async (text: string) => {
      stopPlayback();
      runIdRef.current += 1;
      onAppendTurns([makeMempaTurn(text, { surface: currentSurfaceRef.current, focusBook: currentActiveBookRef.current })]);
      await speakWithBulbul(text, talkCode(), runIdRef.current);
    },
    [makeMempaTurn, onAppendTurns, speakWithBulbul, stopPlayback],
  );

  /**
   * Proactively speaks a Mempa question aloud (stopping any Reader Listen-mode audio first),
   * logs it into the live voice conversation history so short spoken replies ("Yes", "Only 40%")
   * have full context, and automatically opens the mic to listen for the user's confirmation.
   */
  const askProactivelyAndListen = useCallback(
    async (text: string, context: VoiceTurnContext, opts: { isCall?: boolean } = {}) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('mempa:audio-claim', { detail: { owner: 'voice-agent' } }));
      }
      activeContextRef.current = context;
      setErrorMsg(null);
      stopPlayback();
      onAppendTurns([makeMempaTurn(cleaned, context)]);

      // On a call the mic opens first, so the reader can talk over the greeting.
      // If the browser would still have to ask for permission, greet first and ask after.
      // If the reader answers or taps on meanwhile, this line is out of date and stays unsaid.
      runIdRef.current += 1;
      if (opts.isCall && !monitorRef.current?.isRunning()) {
        const askedRunId = runIdRef.current;
        const permission = await navigator.permissions
          ?.query({ name: 'microphone' as PermissionName })
          .catch(() => null);
        if (runIdRef.current !== askedRunId) return;
        if (permission?.state === 'granted') {
          const opening = startAlwaysOn(context);
          const openingRunId = runIdRef.current;
          await opening;
          if (runIdRef.current !== openingRunId) return;
        }
        monitorRef.current?.setMode('muted');
      }
      runIdRef.current += 1;
      const myRunId = runIdRef.current;

      await speakWithBulbul(cleaned, talkCode(), myRunId);
      if (runIdRef.current !== myRunId) return;

      // If Always-On wasn't already running, open the mic now to capture the user's spoken confirmation
      if (!monitorRef.current?.isRunning() || micMuted) {
        await startAlwaysOn(context);
      }
    },
    [makeMempaTurn, micMuted, onAppendTurns, speakWithBulbul, startAlwaysOn, stopPlayback],
  );

  const retryLastTurn = useCallback(async () => {
    if (!lastFailedAttempt) return;
    await sendTextTurn(lastFailedAttempt.text, lastFailedAttempt.modality, lastFailedAttempt.context);
  }, [lastFailedAttempt, sendTextTurn]);

  useEffect(() => {
    return () => {
      stopPlayback();
      closeWsSession();
      if (monitorRef.current) {
        void monitorRef.current.destroy();
        monitorRef.current = null;
      }
    };
  }, [closeWsSession, stopPlayback]);

  return {
    voiceState,
    alwaysOnActive,
    micMuted,
    micLevel,
    vadSpeechActive,
    livePartialTranscript,
    sttTransport,
    errorMsg,
    clearError: () => setErrorMsg(null),
    audioOutputEnabled,
    setAudioOutputEnabled,
    handsFree,
    setHandsFree,
    canRetry: Boolean(lastFailedAttempt),
    startListening,
    resumeListening: startAlwaysOn,
    stopListeningAndSend: async (ctx?: VoiceTurnContext) => {
      if (ctx) activeContextRef.current = ctx;
      if (monitorRef.current?.isRunning() && monitorRef.current.getMode() === 'listening') {
        const rec = monitorRef.current.flushCurrentUtterance();
        await handleUtteranceComplete(rec);
      }
      return { transcript: null, reply: null };
    },
    toggleMute,
    stopAlwaysOn,
    sendTextTurn,
    addMempaTurn: (text: string, context: VoiceTurnContext) => onAppendTurns([makeMempaTurn(text, context)]),
    speakPrompt,
    askProactivelyAndListen,
    talkLang: () => talkRef.current.lang,
    /** A new call starts in the reader's own language, whatever the last one drifted to. */
    resetTalkLang: () => {
      talkRef.current = startTalk(preferredLang);
      return preferredLang;
    },
    interrupt,
    retryLastTurn,
  };
}
