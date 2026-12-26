import { useCallback, useEffect, useRef, useState } from 'react';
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
  };
  turns: VoiceCompanionTurn[];
  pastSessions?: Array<{ id: string; title: string; updatedAt: string; summary: string }>;
  onAppendTurns: (newTurns: VoiceCompanionTurn[]) => void;
  onExecuteToolCalls?: (
    calls: VoiceAgentToolCall[],
    focusBook: Book | null,
  ) => VoiceAgentToolReceipt[];
  onVoiceMinimize?: () => void;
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
 * - Streams live 16kHz WAV chunks to Sarvam Saaras v4 WS VAD (`/ws/sarvam-stt`) with automatic Adaptive VAD fallback
 * - Watches for instant voice barge-in while Mempa is speaking/thinking
 * - Calls `/api/sarvam/agent` (Sarvam 105B with full workspace context & 13 typed tools) and executes real app actions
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
}: UseMempaVoiceCompanionArgs) {
  const [voiceState, setVoiceState] = useState<CompanionVoiceState>('idle');
  const [alwaysOnActive, setAlwaysOnActive] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [vadSpeechActive, setVadSpeechActive] = useState(false);
  const [livePartialTranscript, setLivePartialTranscript] = useState('');
  const [sttTransport, setSttTransport] = useState<SttTransportMode>('sarvam-ws');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audioOutputEnabled, setAudioOutputEnabled] = useState(true);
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
  const audioElRef = useRef<HTMLAudioElement | null>(null);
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

  const activeLanguage: SupportedLanguageCode =
    languagePreferences?.preferredExplanationLanguage || 'en-IN';
  const ttsSpeaker = languagePreferences?.preferredTtsSpeaker || 'simran_en_customer';

  const stopPlayback = useCallback(() => {
    if (audioElRef.current) {
      try {
        audioElRef.current.muted = true;
        audioElRef.current.pause();
        audioElRef.current.currentTime = 0;
        audioElRef.current.src = '';
      } catch {
        // ignore
      }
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
      // Prevent duplicate concurrent WS opens for the same active run
      if (wsOpeningRunIdRef.current === myRunId && wsSessionRef.current) return;
      closeWsSession();
      wsOpeningRunIdRef.current = myRunId;
      latestPartialRef.current = '';
      try {
        const session = new SarvamStreamingSttSession();
        // Attach immediately so chunks captured during barge-in queue into session.pendingChunks
        wsSessionRef.current = session;
        await session.connect(activeLanguage, {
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
        setSttTransport('sarvam-ws');
      } catch {
        wsConnectedRef.current = false;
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
    [activeLanguage, closeWsSession, clearWsSpeechEndTimer],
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
      opts?: { sleepAfter?: boolean },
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
      if (monitorRef.current && alwaysOnRef.current) {
        monitorRef.current.setMode('barge_in_watch');
      }
      setVoiceState('speaking');

      // Match TTS language & voice cleanly to the actual script of Mempa's reply
      const hasDevanagari = /[\u0900-\u097F]/.test(text);
      const hasKannada = /[\u0C80-\u0CFF]/.test(text);
      const hasTamil = /[\u0B80-\u0BFF]/.test(text);
      const hasTelugu = /[\u0C00-\u0C7F]/.test(text);
      const hasBengali = /[\u0980-\u09FF]/.test(text);
      const resolvedLang: SupportedLanguageCode = hasDevanagari
        ? langCode === 'mr-IN' ? 'mr-IN' : 'hi-IN'
        : hasKannada
          ? 'kn-IN'
          : hasTamil
            ? 'ta-IN'
            : hasTelugu
              ? 'te-IN'
              : hasBengali
                ? 'bn-IN'
                : 'en-IN';
      const resolvedSpeaker =
        resolvedLang === 'hi-IN' || resolvedLang === 'mr-IN'
          ? 'kavya_hi_conversational'
          : ttsSpeaker;

      try {
        const tts = await synthesizeBulbulSpeech({
          text: text.slice(0, 480),
          languageCode: resolvedLang,
          speaker: resolvedSpeaker,
          pace: 1.0,
        });
        if (runIdRef.current !== myRunId) return;

        if (tts.audioBase64) {
          const audio = new Audio(`data:${tts.mimeType || 'audio/wav'};base64,${tts.audioBase64}`);
          audioElRef.current = audio;
          // Calibrate speaker-echo floor right as real audio starts playing (not during HTTP fetch!)
          monitorRef.current?.markPlaybackStarted();
          await new Promise<void>((resolve) => {
            const done = () => {
              if (playbackResolveRef.current === done) playbackResolveRef.current = null;
              resolve();
            };
            playbackResolveRef.current = done;
            audio.onended = done;
            audio.onerror = done;
            void audio.play().catch(done);
          });
        } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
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

  const sendTextTurn = useCallback(
    async (
      rawText: string,
      modality: 'voice' | 'text',
      context: VoiceTurnContext,
    ): Promise<string | null> => {
      const cleaned = rawText.trim();
      if (!cleaned) return null;

      stopPlayback();
      closeWsSession();
      runIdRef.current += 1;
      const myRunId = runIdRef.current;
      activeContextRef.current = context;
      setErrorMsg(null);
      setLastFailedAttempt(null);

      // Keep mic in barge_in_watch while thinking too, so user can interrupt even during thinking!
      if (monitorRef.current && alwaysOnRef.current) {
        monitorRef.current.setMode('barge_in_watch');
      }

      const effectiveSurface = context.surface || currentSurfaceRef.current;
      const effectiveFocusBook =
        context.focusBook !== undefined ? context.focusBook : currentActiveBookRef.current;

      const userTurn: VoiceCompanionTurn = {
        id: `vturn-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        text: cleaned,
        modality,
        languageCode: activeLanguage,
        surface: effectiveSurface,
        bookId: effectiveFocusBook?.id,
        bookTitle: effectiveFocusBook?.title,
        createdAt: new Date().toISOString(),
      };
      onAppendTurns([userTurn]);
      setVoiceState('thinking');

      try {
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
            todayIso: localDateIso(0),
          },
          responseLanguage: activeLanguage,
        });

        if (runIdRef.current !== myRunId) return null;

        const wantsSleep = (res.toolCalls || []).some(
          (tc) =>
            tc.tool === 'control_voice_agent' &&
            (tc.args?.action === 'sleep' || tc.args?.action === 'mute'),
        );

        const toolReceipts =
          res.toolCalls && res.toolCalls.length > 0 && onExecuteToolCalls
            ? onExecuteToolCalls(res.toolCalls, effectiveFocusBook || null)
            : [];

        const replyText =
          (res.reply || '').trim() || 'Done. Let me know what you’d like to do next.';
        const mempaTurn: VoiceCompanionTurn = {
          id: `vturn-m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'mempa',
          text: replyText,
          modality: 'voice',
          languageCode: activeLanguage,
          surface: effectiveSurface,
          bookId: effectiveFocusBook?.id,
          bookTitle: effectiveFocusBook?.title,
          citations: (res.citations || []).slice(0, 3),
          toolActions: toolReceipts.length > 0 ? toolReceipts : undefined,
          createdAt: new Date().toISOString(),
        };
        onAppendTurns([mempaTurn]);

        await speakWithBulbul(replyText, activeLanguage, myRunId, { sleepAfter: wantsSleep });
        return replyText;
      } catch (err) {
        if (runIdRef.current !== myRunId) return null;
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not reach Mempa right now. Check your connection or try again.';
        setErrorMsg(msg);
        setLastFailedAttempt({ text: cleaned, modality, context });
        if (alwaysOnRef.current && monitorRef.current) {
          await resumeAlwaysOnListening(myRunId);
        } else {
          setVoiceState('idle');
        }
        return null;
      }
    },
    [
      activeLanguage,
      agentPreferences,
      books,
      closeWsSession,
      collections,
      commitments,
      derivedInsights,
      hiddenSignals,
      livingThemeSyntheses,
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

      // Switch mic to barge_in_watch while transcribing & thinking
      if (monitorRef.current && alwaysOnRef.current) {
        monitorRef.current.setMode('barge_in_watch');
      }
      setVadSpeechActive(false);
      setVoiceState('thinking');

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
        if (!transcript && (!wasWsConnected || hadWsSpeech || recorded.durationSec >= 1.1) && recorded.durationSec >= 0.45) {
          const stt = await transcribeRecallWithSaaras({
            audioBase64: recorded.base64,
            mimeType: recorded.mimeType,
            languageCode: activeLanguage,
            mode: 'codemix',
            keyterms: context.focusBook?.keyterms || [],
            bookTitle: context.focusBook?.title || 'Mempa Reading Companion',
          });
          transcript = (stt.transcript || '').trim();
        }

        setLivePartialTranscript('');
        processingUtteranceRef.current = false;

        const cleanCore = transcript.replace(/[^\p{L}\p{N}\s]/gu, '').trim();
        // Ignore empty, 1-char clicks, or ultra-short ambient filler hallucinations (e.g. "हाँ", "और" from speaker/room clicks)
        const isTinyAmbientNoise =
          !cleanCore ||
          cleanCore.length < 2 ||
          (recorded.durationSec < 0.75 && cleanCore.length <= 3 && /^(हाँ|हा|और|हम्म|अ|uh|um|hm|ah)$/i.test(cleanCore));
        if (isTinyAmbientNoise) {
          if (alwaysOnRef.current && monitorRef.current) {
            await resumeAlwaysOnListening(runIdRef.current);
          } else {
            setVoiceState('idle');
          }
          return;
        }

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
        if (SLEEP_COMMAND_RE.test(cleanCore) || SLEEP_PHRASE_RE.test(transcript)) {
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
        if (alwaysOnRef.current && monitorRef.current) {
          await resumeAlwaysOnListening(runIdRef.current);
        } else {
          setVoiceState('idle');
        }
      }
    },
    [activeLanguage, resumeAlwaysOnListening, sendTextTurn],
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
              // User interrupted Mempa by speaking! Instantly stop playback, cancel stale turn, and listen!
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
            onChunk: (base64Wav) => {
              wsSessionRef.current?.sendWavChunk(base64Wav);
            },
          },
          { silenceMs: 1600, minSpeechMs: 280 },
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
          setErrorMsg('Microphone permission was blocked. Allow mic access or tap Unmute to start Always-On voice.');
        } else {
          setErrorMsg(`Microphone unavailable (${rawMsg}). You can type below anytime.`);
        }
      }
    },
    [closeWsSession, openWsForNextUtterance, resumeAlwaysOnListening, stopPlayback],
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

  const speakPrompt = useCallback(
    async (text: string, langCode: SupportedLanguageCode = activeLanguage) => {
      stopPlayback();
      runIdRef.current += 1;
      const myRunId = runIdRef.current;
      await speakWithBulbul(text, langCode, myRunId);
    },
    [activeLanguage, speakWithBulbul, stopPlayback],
  );

  /**
   * Proactively speaks a Mempa question aloud (stopping any Reader Listen-mode audio first),
   * logs it into the live voice conversation history so short spoken replies ("Yes", "Only 40%")
   * have full context, and automatically opens the mic to listen for the user's confirmation.
   */
  const askProactivelyAndListen = useCallback(
    async (text: string, context: VoiceTurnContext) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('mempa:audio-claim', { detail: { owner: 'voice-agent' } }));
      }
      activeContextRef.current = context;
      setErrorMsg(null);
      stopPlayback();
      runIdRef.current += 1;
      const myRunId = runIdRef.current;

      const mempaTurn: VoiceCompanionTurn = {
        id: `vturn-proactive-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'mempa',
        text: cleaned,
        modality: 'voice',
        languageCode: activeLanguage,
        surface: context.surface,
        bookId: context.focusBook?.id,
        bookTitle: context.focusBook?.title,
        createdAt: new Date().toISOString(),
      };
      onAppendTurns([mempaTurn]);

      await speakWithBulbul(cleaned, activeLanguage, myRunId);
      if (runIdRef.current !== myRunId) return;

      // If Always-On wasn't already running, open the mic now to capture the user's spoken confirmation
      if (!monitorRef.current?.isRunning() || micMuted) {
        await startAlwaysOn(context);
      }
    },
    [activeLanguage, micMuted, onAppendTurns, speakWithBulbul, startAlwaysOn, stopPlayback],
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
    canRetry: Boolean(lastFailedAttempt),
    startListening: startAlwaysOn,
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
    speakPrompt,
    askProactivelyAndListen,
    interrupt,
    retryLastTurn,
  };
}
