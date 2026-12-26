import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Highlighter,
  Layers,
  Play,
  Square,
  Volume2,
} from 'lucide-react';
import {
  isLocalhostOrigin,
  loadGoogleIdentityScript,
  signInWithDemoCredentials,
  verifyGoogleCredential,
  type AuthUser,
} from '../lib/googleAuth';
import { synthesizeBulbulSpeech } from '../lib/sarvamApi';
import {
  MempaBookmarkLogo,
  MempaPresenceRibbon,
  type CompanionVoiceState,
} from './MempaCompanionVisuals';

type LandingPageViewProps = {
  googleClientId: string | null;
  configured: boolean;
  onSignedIn: (user: AuthUser) => void;
  onEnterLocalPreview: () => void;
};

type TriageItem = {
  meta: string;
  title: string;
  sub: string;
  signalLabel: string;
  signalKind: 'match' | 'risk';
  mempaHint: string;
};

const TRIAGE_ITEMS: TriageItem[] = [
  {
    meta: 'PAPER · SAVED 2 WEEKS AGO',
    title: 'Building Reliable Voice-First AI Agents',
    sub: 'Systems Engineering · 18 min read · AI Systems',
    signalLabel: 'PRIORITY MATCH',
    signalKind: 'match',
    mempaHint: 'Matches your active Q2 goal on voice AI latency — fits a 15-min evening slot.',
  },
  {
    meta: 'PDF · SAVED 5 MONTHS AGO',
    title: 'Designing Data-Intensive Applications (Ch. 1–12)',
    sub: '420 pages · Pushed 3× at 8% · Engineering',
    signalLabel: 'HIGH DROP-OFF RISK',
    signalKind: 'risk',
    mempaHint: 'Long books without checkpoints stall for you. Split into 4 checkpoints or park it.',
  },
  {
    meta: 'ESSAY · SAVED 4 MONTHS AGO',
    title: 'Why Slow Thinking Beats Fast Summaries',
    sub: 'Aeon Essays · 14 min read · Psychology',
    signalLabel: 'PRIORITY MATCH',
    signalKind: 'match',
    mempaHint: 'Short, focused read — you finish 86% of essays under 20 minutes.',
  },
  {
    meta: 'SAVED LINK · 6 MONTHS AGO',
    title: '42 Growth Hacks You Should Try This Quarter',
    sub: 'Bookmark dump · 0% opened · Uncategorised',
    signalLabel: 'SAFE TO LET GO',
    signalKind: 'risk',
    mempaHint: 'Off-priority and unopened for 6 months. Archiving frees mental clutter cleanly.',
  },
];

type PersonalizationPillarKey = 'priorities' | 'patterns' | 'working';

const PERSONALIZATION_PILLARS: Record<
  PersonalizationPillarKey,
  {
    tabLabel: string;
    eyebrow: string;
    updated: string;
    insight: string;
    usedFor: string;
    sourceA: string;
    sourceB: string;
  }
> = {
  priorities: {
    tabLabel: 'Priorities & Goals',
    eyebrow: 'PILLAR 01 · CURRENT PRIORITIES',
    updated: 'SHAPES TODAY & BACKLOG',
    insight:
      '“Right now I care most about shipping low-latency voice agents and building calm daily reading momentum — everything else can wait.”',
    usedFor:
      'Mempa promotes matching papers to #1 on Today and flags off-goal tabs as Safe to Let Go in Backlog Reset.',
    sourceA: 'Spoken Goal · Monday',
    sourceB: 'Active Today Hero',
  },
  patterns: {
    tabLabel: 'Finish vs. Drop Off',
    eyebrow: 'PILLAR 02 · EMPIRICAL HABIT PATTERNS',
    updated: 'LEARNED FROM SESSIONS',
    insight:
      '“You finish 86% of 15–20 min evening reads, but stall around Chapter 2 on 40+ page PDFs unless they’re split into checkpoints.”',
    usedFor:
      'Before a long book stalls, Mempa proactively offers non-destructive Checkpoints — without altering original chapters.',
    sourceA: '14 Logged Sessions',
    sourceB: 'Auto-Checkpoint Offer',
  },
  working: {
    tabLabel: 'Ways of Working',
    eyebrow: 'PILLAR 03 · VOICE & ACCOUNTABILITY STYLE',
    updated: 'USER-EDITABLE MEMORY',
    insight:
      '“Prefers Hinglish voice check-ins at 8:30 PM, wants direct honest pushback after 2 missed targets, and never wants fake completion badges.”',
    usedFor:
      'Mempa adapts tone, language, check-in timing, and procrastination strictness automatically — and lets you edit or delete any memory.',
    sourceA: 'Voice Preference',
    sourceB: 'Strictness Escalation',
  },
};

const PILLAR_ORDER: PersonalizationPillarKey[] = ['priorities', 'patterns', 'working'];

type SiteLangKey = 'en' | 'hi' | 'kn' | 'ta' | 'te' | 'bn' | 'ml';

const SITE_LANG_CHIPS: Array<{ key: SiteLangKey; label: string }> = [
  { key: 'en', label: 'English' },
  { key: 'hi', label: 'हिन्दी' },
  { key: 'kn', label: 'ಕನ್ನಡ' },
  { key: 'ta', label: 'தமிழ்' },
  { key: 'te', label: 'తెలుగు' },
  { key: 'bn', label: 'বাংলা' },
  { key: 'ml', label: 'മലയാളം' },
];

const SITE_LANG_QUOTES: Record<SiteLangKey, { badge: string; bcp47: string; action: string; text: string }> = {
  en: {
    badge: 'ENGLISH',
    bcp47: 'en-IN',
    action: 'TOOL · split_into_checkpoints',
    text: '“You pushed this book twice at 8%. Shall I split Chapters 1 to 12 into 4 checkpoints and open Checkpoint 1 for 15 minutes right now?”',
  },
  hi: {
    badge: 'हिन्दी · HINGLISH',
    bcp47: 'hi-IN',
    action: 'TOOL · split_into_checkpoints',
    text: '“आपने इस किताब का target दो बार आगे बढ़ाया है — क्या मैं इसे 4 छोटे checkpoints में बाँट दूँ और अभी 15 मिनट से शुरू करें?”',
  },
  kn: {
    badge: 'ಕನ್ನಡ · ENGLISH',
    bcp47: 'kn-IN',
    action: 'TOOL · split_into_checkpoints',
    text: '“ಈ ಪುಸ್ತಕದ target ಎರಡು ಸಲ ಮುಂದೂಡಿದ್ದೀರಿ — 4 ಚಿಕ್ಕ checkpoints ಮಾಡಿ ಈಗ 15 ನಿಮಿಷ ಓದೋಣವಾ?”',
  },
  ta: {
    badge: 'தமிழ் · ENGLISH',
    bcp47: 'ta-IN',
    action: 'TOOL · split_into_checkpoints',
    text: '“இந்த புத்தகத்தின் target இரண்டு முறை தள்ளிப்போனது — 4 சிறிய checkpoints ஆக பிரித்து இப்போது 15 நிமிடம் தொடங்கலாமா?”',
  },
  te: {
    badge: 'తెలుగు · ENGLISH',
    bcp47: 'te-IN',
    action: 'TOOL · split_into_checkpoints',
    text: '“ఈ పుస్తకం target రెండుసార్లు వాయిదా పడింది — 4 చిన్న checkpoints గా విభజించి ఇప్పుడే 15 నిమిషాలు మొదలుపెడదామా?”',
  },
  bn: {
    badge: 'বাংলা · ENGLISH',
    bcp47: 'bn-IN',
    action: 'TOOL · split_into_checkpoints',
    text: '“এই বইটার target দু’বার পিছিয়েছেন — ৪টি ছোট checkpoint বানিয়ে এখনই ১৫ মিনিট শুরু করবেন?”',
  },
  ml: {
    badge: 'മലയാളം · ENGLISH',
    bcp47: 'ml-IN',
    action: 'TOOL · split_into_checkpoints',
    text: '“ഈ പുസ്തകത്തിന്റെ target രണ്ടുതവണ മാറ്റിവെച്ചു — 4 ചെറിയ checkpoints ആക്കി ഇപ്പോൾ 15 മിനിറ്റ് തുടങ്ങാമോ?”',
  },
};

type ReaderAgentMode = 'highlight' | 'checkpoints' | 'lastpage';

function GoogleLogoSvg() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.22 7.22 0 0 1 4.9 12c0-.8.14-1.57.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.94 1.19 15.23 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

/**
 * Signed-out Mempa homepage focused on the Voice-First AI Reading Agent,
 * measurable impact on reading behavior, and architectural novelty —
 * styled with the approved Stitch parchment / forest / coral design tokens.
 */
export function LandingPageView({
  googleClientId,
  configured,
  onSignedIn,
  onEnterLocalPreview,
}: LandingPageViewProps) {
  const heroGsiRef = useRef<HTMLDivElement>(null);
  const closingGsiRef = useRef<HTMLDivElement>(null);
  const demoUserId = useId();
  const demoPassId = useId();
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [gsiReady, setGsiReady] = useState(false);
  const [signInHighlight, setSignInHighlight] = useState(false);
  const [signInPromptHint, setSignInPromptHint] = useState<string | null>(null);

  // 1. Hero Voice Agent Simulation State
  const [heroState, setHeroState] = useState<CompanionVoiceState>('listening');
  const [heroTag, setHeroTag] = useState('MEMPA · STRICT CHECK-IN (3RD PUSH)');
  const [heroToolBadge, setHeroToolBadge] = useState('16 LIVE TOOLS · OPEN · HIGHLIGHT · CHECKPOINTS');
  const [heroQuote, setHeroQuote] = useState(
    '“You’ve pushed Designing Data-Intensive Applications three times at 8%. Want me to split it into 4 checkpoints and open Checkpoint 1 for 15 minutes right now?”',
  );
  const [heroMins, setHeroMins] = useState(8);
  const [heroRulerLabel, setHeroRulerLabel] = useState('DATA-INTENSIVE APPLICATIONS · CH. 1');
  const [heroRulerRight, setHeroRulerRight] = useState('8% READ · PUSHED 3×');
  const [simRunning, setSimRunning] = useState(false);
  const [langAudioPlaying, setLangAudioPlaying] = useState(false);
  const simTimersRef = useRef<number[]>([]);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsCacheRef = useRef<Map<string, { audioBase64: string; mimeType: string }>>(new Map());
  const simRunIdRef = useRef(0);

  // 2. Story 01 — Interactive Backlog Reset Deck
  const [triageIdx, setTriageIdx] = useState(0);
  const [savedTotal, setSavedTotal] = useState(47);
  const [triageExiting, setTriageExiting] = useState(false);
  const [triageFeedback, setTriageFeedback] = useState(
    'Tap any choice above — Mempa ranks each item using your Personalization Profile.',
  );

  // 3. Story 02 — Interactive Voice-Operated Quiet Reader
  const [readerMode, setReaderMode] = useState<ReaderAgentMode>('checkpoints');
  const [completionReply, setCompletionReply] = useState<'pending' | 'read' | 'partial'>('pending');
  const [libExpanded, setLibExpanded] = useState(true);

  // 4. Story 03 — Interactive 3-Pillar Personalization Memory
  const [memPillar, setMemPillar] = useState<PersonalizationPillarKey>('priorities');

  // 5. Multilingual Companion Switcher
  const [siteLang, setSiteLang] = useState<SiteLangKey>('en');

  // 6. Demo Account Sign-In (e.g. sarvam / ai4india)
  const [demoLoginOpen, setDemoLoginOpen] = useState(false);
  const [demoUsername, setDemoUsername] = useState('');
  const [demoPassword, setDemoPassword] = useState('');
  const [demoSubmitting, setDemoSubmitting] = useState(false);

  const handleDemoLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!demoUsername.trim() || !demoPassword) return;
    setDemoSubmitting(true);
    setAuthError(null);
    try {
      const user = await signInWithDemoCredentials(demoUsername.trim(), demoPassword);
      onSignedIn(user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid demo credentials.');
    } finally {
      setDemoSubmitting(false);
    }
  };

  // Initialize official Google Identity Services buttons
  useEffect(() => {
    if (!configured || !googleClientId) return;
    let cancelled = false;

    void loadGoogleIdentityScript()
      .then(() => {
        if (cancelled) return;
        const g = (
          window as unknown as {
            google?: {
              accounts?: {
                id?: {
                  initialize: (cfg: {
                    client_id: string;
                    callback: (resp: { credential?: string }) => void;
                  }) => void;
                  renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
                };
              };
            };
          }
        ).google;
        if (!g?.accounts?.id) return;

        g.accounts.id.initialize({
          client_id: googleClientId,
          callback: async (resp) => {
            if (!resp.credential) return;
            setSigningIn(true);
            setAuthError(null);
            try {
              const user = await verifyGoogleCredential(resp.credential);
              onSignedIn(user);
            } catch (err) {
              setAuthError(
                err instanceof Error ? err.message : 'Google sign-in failed. Please try again.',
              );
            } finally {
              setSigningIn(false);
            }
          },
        });

        const btnOptions = {
          type: 'standard',
          theme: 'filled_black',
          size: 'large',
          shape: 'pill',
          text: 'signin_with',
          width: 248,
        };
        if (heroGsiRef.current) {
          heroGsiRef.current.innerHTML = '';
          g.accounts.id.renderButton(heroGsiRef.current, btnOptions);
        }
        if (closingGsiRef.current) {
          closingGsiRef.current.innerHTML = '';
          g.accounts.id.renderButton(closingGsiRef.current, btnOptions);
        }
        setGsiReady(true);
      })
      .catch((err) => {
        if (!cancelled) {
          setAuthError(err instanceof Error ? err.message : 'Could not load Google Sign-In.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [configured, googleClientId, onSignedIn]);

  const stopAllDemoAudio = () => {
    simRunIdRef.current += 1;
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.currentTime = 0;
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setLangAudioPlaying(false);
  };

  const speakWithBrowserFallback = (
    text: string,
    languageCode: string,
    runId: number,
    onDone?: () => void,
  ) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onDone?.();
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = languageCode;
    utter.rate = 0.98;
    utter.onend = () => {
      if (simRunIdRef.current === runId) onDone?.();
    };
    utter.onerror = () => {
      if (simRunIdRef.current === runId) onDone?.();
    };
    window.speechSynthesis.speak(utter);
  };

  const playDemoSpeech = async (
    text: string,
    languageCode: string,
    runId: number,
    onDone?: () => void,
  ) => {
    const cleanText = text.replace(/[“”]/g, '').trim();
    const cacheKey = `${languageCode}:${cleanText}`;

    const playBase64 = (audioBase64: string, mimeType: string) => {
      if (simRunIdRef.current !== runId) return;
      const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
      activeAudioRef.current = audio;
      audio.onended = () => {
        if (activeAudioRef.current === audio) activeAudioRef.current = null;
        if (simRunIdRef.current === runId) onDone?.();
      };
      audio.onerror = () => {
        if (activeAudioRef.current === audio) activeAudioRef.current = null;
        if (simRunIdRef.current === runId) onDone?.();
      };
      void audio.play().catch(() => {
        if (simRunIdRef.current === runId) {
          speakWithBrowserFallback(cleanText, languageCode, runId, onDone);
        }
      });
    };

    const cached = ttsCacheRef.current.get(cacheKey);
    if (cached) {
      playBase64(cached.audioBase64, cached.mimeType);
      return;
    }

    try {
      const res = await synthesizeBulbulSpeech({
        text: cleanText,
        languageCode,
        speaker: languageCode === 'hi-IN' ? 'kavya_hi_conversational' : 'simran_en_customer',
        pace: 1.0,
      });
      if (simRunIdRef.current !== runId) return;
      if (res.audioBase64) {
        const mimeType = res.mimeType || 'audio/wav';
        ttsCacheRef.current.set(cacheKey, { audioBase64: res.audioBase64, mimeType });
        playBase64(res.audioBase64, mimeType);
        return;
      }
    } catch {
      // Fall through cleanly to browser speech synthesis
    }

    if (simRunIdRef.current === runId) {
      speakWithBrowserFallback(cleanText, languageCode, runId, onDone);
    }
  };

  useEffect(() => {
    return () => {
      simTimersRef.current.forEach((id) => window.clearTimeout(id));
      stopAllDemoAudio();
    };
  }, []);

  const clearSimTimers = () => {
    simTimersRef.current.forEach((id) => window.clearTimeout(id));
    simTimersRef.current = [];
  };

  const applyHeroPreset = (st: CompanionVoiceState) => {
    clearSimTimers();
    stopAllDemoAudio();
    setSimRunning(false);
    setHeroState(st);
    if (st === 'listening') {
      setHeroTag('MEMPA · STRICT CHECK-IN (3RD PUSH)');
      setHeroToolBadge('16 LIVE TOOLS · OPEN · HIGHLIGHT · CHECKPOINTS');
      setHeroQuote(
        '“You’ve pushed Designing Data-Intensive Applications three times at 8%. Want me to split it into 4 checkpoints and open Checkpoint 1 for 15 minutes right now?”',
      );
      setHeroMins(8);
      setHeroRulerLabel('DATA-INTENSIVE APPLICATIONS · CH. 1');
      setHeroRulerRight('8% READ · PUSHED 3×');
    } else if (st === 'thinking') {
      setHeroTag('MEMPA · EXECUTING AGENT TOOLS');
      setHeroToolBadge('RUNNING · split_into_checkpoints · open_book');
      setHeroQuote(
        '“Building 4 non-destructive checkpoints over Chapters 1–12 and opening Chapter 1 without changing your original chapters…”',
      );
      setHeroMins(12);
      setHeroRulerLabel('BUILDING CHECKPOINTS · CH. 1–12 INTACT');
      setHeroRulerRight('4 MILESTONES');
    } else {
      setHeroTag('MEMPA · DESK UPDATED BY VOICE');
      setHeroToolBadge('DONE · CHECKPOINT 1 ACTIVE · 15 MIN TARGET');
      setHeroQuote(
        '“Done! I added 4 checkpoints without touching your original chapters, opened Checkpoint 1, and set a calm 15-minute goal for tonight.”',
      );
      setHeroMins(15);
      setHeroRulerLabel('CHECKPOINT 1 OF 4 · CH. 1–2');
      setHeroRulerRight('15 MIN GOAL TONIGHT');
    }
  };

  const handleToggleHeroSim = () => {
    if (simRunning) {
      applyHeroPreset('listening');
      return;
    }

    clearSimTimers();
    stopAllDemoAudio();
    const runId = simRunIdRef.current;

    const replyText =
      'Done! I added 4 checkpoints without touching your original chapters, opened Checkpoint 1, and set a calm 15-minute goal for tonight.';

    const warmKey = `en-IN:${replyText}`;
    if (!ttsCacheRef.current.has(warmKey)) {
      void synthesizeBulbulSpeech({
        text: replyText,
        languageCode: 'en-IN',
        speaker: 'simran_en_customer',
        pace: 1.0,
      })
        .then((res) => {
          if (res.audioBase64) {
            ttsCacheRef.current.set(warmKey, {
              audioBase64: res.audioBase64,
              mimeType: res.mimeType || 'audio/wav',
            });
          }
        })
        .catch(() => {
          // Fallback handled at speaking step
        });
    }

    setSimRunning(true);
    setHeroState('listening');
    setHeroTag('YOU · SPEAKING (HINGLISH)');
    setHeroToolBadge('LISTENING · REAL-TIME BARGE-IN READY');
    setHeroQuote(
      '“Haan, split kar do into 4 checkpoints — and open Chapter 1 so I can finish 15 minutes right now.”',
    );
    setHeroMins(10);
    setHeroRulerLabel('DATA-INTENSIVE APPLICATIONS · CH. 1');
    setHeroRulerRight('8% READ · PUSHED 3×');

    const t1 = window.setTimeout(() => {
      if (simRunIdRef.current !== runId) return;
      setHeroState('thinking');
      setHeroTag('MEMPA · EXECUTING AGENT TOOLS');
      setHeroToolBadge('RUNNING · split_into_checkpoints · open_book');
      setHeroQuote(
        '“Creating 4 non-destructive checkpoints over Chapters 1–12 and navigating to Chapter 1…”',
      );
      setHeroMins(12);
      setHeroRulerLabel('BUILDING CHECKPOINTS · CH. 1–12 INTACT');
      setHeroRulerRight('4 MILESTONES');
    }, 1500);

    const t2 = window.setTimeout(() => {
      if (simRunIdRef.current !== runId) return;
      setHeroState('speaking');
      setHeroTag('MEMPA · DESK UPDATED BY VOICE');
      setHeroToolBadge('DONE · CHECKPOINT 1 ACTIVE · 15 MIN TARGET');
      setHeroQuote(`“${replyText}”`);
      setHeroMins(15);
      setHeroRulerLabel('CHECKPOINT 1 OF 4 · CH. 1–2');
      setHeroRulerRight('15 MIN GOAL TONIGHT');
      void playDemoSpeech(replyText, 'en-IN', runId, () => {
        setSimRunning(false);
      });
    }, 2800);

    const t3 = window.setTimeout(() => {
      if (simRunIdRef.current === runId) {
        setSimRunning(false);
      }
    }, 15000);

    simTimersRef.current = [t1, t2, t3];
  };

  const handlePlayLangSample = () => {
    if (langAudioPlaying) {
      stopAllDemoAudio();
      return;
    }
    clearSimTimers();
    stopAllDemoAudio();
    setSimRunning(false);
    const runId = simRunIdRef.current;
    const sample = SITE_LANG_QUOTES[siteLang];
    setLangAudioPlaying(true);
    void playDemoSpeech(sample.text, sample.bcp47, runId, () => {
      setLangAudioPlaying(false);
    });
  };

  const handleTriageChoice = (choice: string) => {
    setTriageExiting(true);
    window.setTimeout(() => {
      if (choice === 'Archive & Let Go') {
        setSavedTotal((s) => Math.max(1, s - 1));
      }
      setTriageIdx((i) => i + 1);
      setTriageFeedback(
        choice === 'Archive & Let Go'
          ? 'Archived cleanly — zero guilt, one less overdue tab draining attention.'
          : `Saved as “${choice}”. Mempa updates Today’s desk automatically.`,
      );
      setTriageExiting(false);
    }, 220);
  };

  const scrollToSection = (sectionId: string, e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const scrollToSignIn = (hint?: string, openDemo?: boolean) => {
    const el = document.getElementById('mempa-signin-box');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (openDemo) {
      setAuthError(null);
      setDemoLoginOpen(true);
    }
    setSignInPromptHint(hint || 'Sign in with Google to open your Mempa desk.');
    setSignInHighlight(true);
    window.setTimeout(() => setSignInHighlight(false), 1800);
  };

  const handlePillarKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % PILLAR_ORDER.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + PILLAR_ORDER.length) % PILLAR_ORDER.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = PILLAR_ORDER.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      const nextKey = PILLAR_ORDER[nextIdx];
      setMemPillar(nextKey);
      document.getElementById(`lp-tab-${nextKey}`)?.focus();
    }
  };

  const heroCaption =
    heroState === 'listening'
      ? 'ALWAYS-ON VOICE AGENT · BARGE-IN READY'
      : heroState === 'thinking'
        ? 'CALLING WORKSPACE TOOLS & READING MEMORY…'
        : 'MEMPA IS SPEAKING · INTERRUPT ANYTIME';
  const heroProgressX = Math.round((heroMins / 20) * 300);
  const activePillar = PERSONALIZATION_PILLARS[memPillar];
  const activeLangQuote = SITE_LANG_QUOTES[siteLang];

  const readerProgressPct =
    readerMode === 'lastpage' ? 100 : readerMode === 'checkpoints' ? 42 : 28;
  const readerProgressX = Math.round((readerProgressPct / 100) * 360);

  return (
    <div className="landing-page-root">
      <a href="#top" className="skip-to-main">
        Skip to main content
      </a>

      {/* Sticky Editorial Site Header */}
      <header className="landing-header">
        <div className="landing-header-inner">
          <a
            href="#top"
            onClick={(e) => scrollToSection('top', e)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem', textDecoration: 'none' }}
          >
            <MempaBookmarkLogo size={26} />
            <span
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '1.35rem',
                fontWeight: 600,
                color: 'var(--brand-forest)',
                letterSpacing: '-0.02em',
              }}
            >
              mempa
            </span>
          </a>

          <nav aria-label="Primary" className="landing-nav-links">
            <a href="#why-mempa" onClick={(e) => scrollToSection('why-mempa', e)}>Why Mempa</a>
            <a href="#highlights" onClick={(e) => scrollToSection('highlights', e)}>Habit Shifts</a>
            <a href="#memory-system" onClick={(e) => scrollToSection('memory-system', e)}>Personalization</a>
            <a href="#voice-companion" onClick={(e) => scrollToSection('voice-companion', e)}>7 Languages</a>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{
                borderRadius: '9999px',
                paddingInline: '1rem',
                background: 'var(--brand-coral)',
                borderColor: 'var(--brand-coral)',
              }}
              onClick={() => scrollToSignIn('Continue with Google below to open Mempa.')}
            >
              <GoogleLogoSvg />
              <span>Sign in with Google</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* 1. HERO SECTION — VOICE-FIRST AI READING AGENT */}
        <section
          aria-labelledby="hero-heading"
          className="stitch-paper-grain"
          style={{ borderBlockEnd: '1px solid var(--border-hairline)' }}
        >
          <div className="landing-container" style={{ paddingBlock: '3rem 3.75rem' }}>
            <div className="landing-hero">
              {/* Left: Agentic & Behavioral Thesis */}
              <div className="landing-hero-copy">
                <div className="stitch-eyebrow-pill">
                  <span className="mempa-dot-coral" aria-hidden="true" />
                  <span className="font-mono-sm" style={{ color: 'var(--ink-secondary)', letterSpacing: '0.07em' }}>
                    VOICE-FIRST AI READING AGENT · BUILT TO CHANGE HABITS
                  </span>
                </div>

                <h1 id="hero-heading" className="landing-hero-h1">
                  An AI reading agent that{' '}
                  <em style={{ fontStyle: 'italic', fontWeight: 400, color: 'var(--brand-forest)' }}>
                    operates
                  </em>{' '}
                  your desk, keeps you honest, and helps you finish.
                </h1>

                <p className="landing-hero-sub">
                  Most AI tools summarize articles you never read. Mempa is an always-on voice agent
                  with live workspace tools: it clears backlog overwhelm, builds non-destructive
                  checkpoints, catches procrastination early, and learns how you actually finish books.
                </p>

                {/* Google Sign-In + Demo Login Box */}
                <div
                  id="mempa-signin-box"
                  className={`landing-auth-box ${signInHighlight ? 'signin-pulse' : ''}`}
                >
                  {configured && googleClientId ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.45rem' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
                        <div ref={heroGsiRef} aria-label="Sign in with Google" />
                        {!gsiReady && !authError && (
                          <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                            Loading Google Sign-In…
                          </span>
                        )}
                        {signingIn && (
                          <span style={{ fontSize: '0.82rem', color: 'var(--brand-forest)', fontWeight: 500 }}>
                            Verifying Google account…
                          </span>
                        )}
                      </div>
                      {signInPromptHint && (
                        <span style={{ fontSize: '0.8rem', color: 'var(--brand-forest)', fontWeight: 500 }}>
                          {signInPromptHint}
                        </span>
                      )}
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.85rem' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          aria-expanded={demoLoginOpen}
                          style={{ paddingInline: 0, fontSize: '0.82rem', color: 'var(--brand-coral)', fontWeight: 600 }}
                          onClick={() => {
                            setAuthError(null);
                            setDemoLoginOpen((v) => !v);
                          }}
                        >
                          <span>{demoLoginOpen ? 'Hide demo sign-in' : 'Sign in with demo account'}</span>
                          <ArrowRight size={14} aria-hidden="true" />
                        </button>
                        {isLocalhostOrigin() && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ paddingInline: 0, fontSize: '0.82rem', color: 'var(--brand-forest)', fontWeight: 600 }}
                            onClick={onEnterLocalPreview}
                          >
                            <span>Testing on localhost? Continue without Google</span>
                            <ArrowRight size={14} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.65rem' }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ borderRadius: '8px', padding: '0.62rem 1.25rem' }}
                        onClick={onEnterLocalPreview}
                      >
                        <span>Open Today’s Desk</span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-soft"
                        aria-expanded={demoLoginOpen}
                        style={{ borderRadius: '8px', padding: '0.62rem 1rem' }}
                        onClick={() => {
                          setAuthError(null);
                          setDemoLoginOpen((v) => !v);
                        }}
                      >
                        <span>Demo account sign-in</span>
                      </button>
                    </div>
                  )}

                  {demoLoginOpen && (
                    <form
                      onSubmit={(e) => void handleDemoLoginSubmit(e)}
                      aria-label="Demo account sign-in"
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '0.45rem',
                        padding: '0.65rem 0.75rem',
                        borderRadius: '10px',
                        background: 'var(--bg-card, #ffffff)',
                        border: '1px solid var(--border-strong)',
                        maxInlineSize: '460px',
                      }}
                    >
                      <label htmlFor={demoUserId} className="lp-sr-only">
                        Demo username
                      </label>
                      <input
                        id={demoUserId}
                        type="text"
                        required
                        value={demoUsername}
                        onChange={(e) => setDemoUsername(e.target.value)}
                        placeholder="Username"
                        autoComplete="username"
                        style={{
                          flex: '1 1 120px',
                          minInlineSize: '110px',
                          padding: '0.42rem 0.6rem',
                          borderRadius: '7px',
                          border: '1px solid var(--border-strong)',
                          background: 'var(--bg-surface)',
                          color: 'var(--ink-primary)',
                          fontSize: '0.84rem',
                        }}
                      />
                      <label htmlFor={demoPassId} className="lp-sr-only">
                        Demo password
                      </label>
                      <input
                        id={demoPassId}
                        type="password"
                        required
                        value={demoPassword}
                        onChange={(e) => setDemoPassword(e.target.value)}
                        placeholder="Password"
                        autoComplete="current-password"
                        style={{
                          flex: '1 1 120px',
                          minInlineSize: '110px',
                          padding: '0.42rem 0.6rem',
                          borderRadius: '7px',
                          border: '1px solid var(--border-strong)',
                          background: 'var(--bg-surface)',
                          color: 'var(--ink-primary)',
                          fontSize: '0.84rem',
                        }}
                      />
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm"
                        disabled={demoSubmitting || !demoUsername.trim() || !demoPassword}
                      >
                        {demoSubmitting ? 'Signing in…' : 'Sign in'}
                      </button>
                    </form>
                  )}

                  {authError && (
                    <div
                      role="alert"
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '0.45rem',
                        padding: '0.55rem 0.8rem',
                        borderRadius: '8px',
                        background: 'rgba(171, 53, 19, 0.08)',
                        border: '1px solid rgba(171, 53, 19, 0.28)',
                        fontSize: '0.82rem',
                      }}
                    >
                      <AlertCircle
                        size={15}
                        aria-hidden="true"
                        style={{ color: 'var(--brand-coral)', flexShrink: 0, marginBlockStart: '2px' }}
                      />
                      <span>{authError}</span>
                    </div>
                  )}
                </div>

                {/* 3 Direct Behavioral Impact Outcomes */}
                <div className="stitch-impact-strip" aria-label="Measurable behavioral impact">
                  <div>
                    <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>01 · VOICE AGENT</span>
                    <strong>16 live tools — operates the app while you talk</strong>
                  </div>
                  <div>
                    <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>02 · ACCOUNTABILITY</span>
                    <strong>3× pushed deadline → Split &amp; finished cleanly</strong>
                  </div>
                  <div>
                    <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>03 · PERSONALIZATION</span>
                    <strong>Learns when you stall &amp; adapts Today’s desk</strong>
                  </div>
                </div>
              </div>

              {/* Right: Defining Forest-Ink Voice Agent Stage + Layered Personalization Slip */}
              <div style={{ position: 'relative', paddingBlockEnd: '0.5rem' }}>
                <div className="stitch-forest-stage">
                  {/* Top Bar */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span className="mempa-dot-coral" aria-hidden="true" />
                      <span className="font-mono-sm" style={{ color: '#d5fae2', letterSpacing: '0.06em' }}>
                        MEMPA · VOICE AGENT
                      </span>
                    </span>
                    <button
                      type="button"
                      className="stitch-sim-btn"
                      onClick={handleToggleHeroSim}
                    >
                      {simRunning ? <Square size={12} aria-hidden="true" /> : <Play size={12} aria-hidden="true" />}
                      <span>{simRunning ? 'Stop Demo' : 'Simulate Voice'}</span>
                    </button>
                  </div>

                  {/* State Switcher Pills */}
                  <div role="group" aria-label="Preview agent voice state" className="mempa-state-pills" style={{ alignSelf: 'flex-start' }}>
                    {(['listening', 'thinking', 'speaking'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        aria-pressed={heroState === st}
                        className={`mempa-state-pill ${heroState === st ? 'active' : ''}`}
                        onClick={() => applyHeroPreset(st)}
                      >
                        {st === 'listening' ? 'Listening' : st === 'thinking' ? 'Tool-Calling' : 'Speaking'}
                      </button>
                    ))}
                  </div>

                  {/* Presence Ribbon + Live Tool Execution Pill */}
                  <div className="stitch-presence-well">
                    <MempaPresenceRibbon state={heroState} />
                    <span className="font-mono-sm" style={{ color: '#d5fae2', textAlign: 'center', letterSpacing: '0.05em' }}>
                      {heroCaption}
                    </span>
                    <span className="lp-tool-pill" aria-live="polite">
                      {heroToolBadge}
                    </span>
                  </div>

                  {/* Conversational Exchange */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }} aria-live="polite">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                      <span className="font-mono-sm" style={{ color: '#fd6f49' }}>{heroTag}</span>
                      <span className="font-mono-sm" style={{ color: 'rgba(213,250,226,0.72)' }}>VOICE</span>
                    </div>
                    <blockquote
                      style={{
                        margin: 0,
                        fontFamily: 'var(--font-serif)',
                        fontSize: '1.1rem',
                        lineHeight: 1.42,
                        color: '#fcf9f4',
                      }}
                    >
                      {heroQuote}
                    </blockquote>
                  </div>

                  {/* Margin-Tick Reading Progress Ruler */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      paddingBlockStart: '0.55rem',
                      borderBlockStart: '1px solid rgba(213,250,226,0.16)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: '#d5fae2', gap: '0.5rem' }}>
                      <span>{heroRulerLabel}</span>
                      <span>{heroRulerRight}</span>
                    </div>
                    <svg viewBox="0 0 300 14" style={{ inlineSize: '100%', blockSize: '14px', overflow: 'visible' }} aria-hidden="true">
                      <line x1="0" y1="7" x2="300" y2="7" stroke="#D5FAE2" strokeOpacity="0.28" strokeWidth="1" />
                      <line x1="0" y1="7" x2={heroProgressX} y2="7" stroke="#D5FAE2" strokeWidth="1.75" />
                      <line x1="0" y1="3" x2="0" y2="11" stroke="#D5FAE2" strokeWidth="1" />
                      <line x1="150" y1="4" x2="150" y2="10" stroke="#D5FAE2" strokeWidth="1" />
                      <line x1="300" y1="3" x2="300" y2="11" stroke="#D5FAE2" strokeOpacity="0.4" strokeWidth="1" />
                      <circle cx={heroProgressX} cy="7" r="4" fill="#FD6F49" />
                    </svg>
                  </div>
                </div>

                {/* Layered Marginalia Slip below stage (zero overlap) */}
                <div className="stitch-marginalia-slip">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.12rem' }}>
                    <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase' }}>
                      PERSONALIZATION APPLIED · CHECKPOINT OFFER
                    </span>
                    <span style={{ fontSize: '0.84rem', color: 'var(--ink-primary)' }}>
                      “Short 15-min checkpoints match your 86% evening finish rate.”
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ color: 'var(--brand-forest)', flexShrink: 0 }}
                    onClick={() => {
                      setMemPillar('patterns');
                      scrollToSection('memory-system');
                    }}
                  >
                    See Memory →
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. WHY MEMPA IS NOVEL — CONTRASTING GENERIC AI READERS VS. MEMPA */}
        <section
          id="why-mempa"
          aria-labelledby="novelty-heading"
          className="landing-container"
          style={{ paddingBlock: '3.75rem', borderBlockEnd: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: '2rem' }}
        >
          <div className="stitch-manifesto-grid" style={{ paddingBlockEnd: '1.5rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                WHY MEMPA IS DIFFERENT
              </span>
              <h2 id="novelty-heading" className="landing-h2" style={{ fontSize: 'clamp(1.65rem, 3vw, 2.3rem)' }}>
                Not a summarizer. Not a bookmark bin. A behavioral AI reading agent.
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: '0.94rem', color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
              AI summaries let you skip reading; bookmark apps let you hoard it. Mempa’s breakthrough
              is combining a tool-calling voice agent with behavioral memory that changes what you actually finish.
            </p>
          </div>

          <div className="lp-novelty-grid">
            <article className="lp-novelty-card">
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>01 · AGENT-OPERATED APP</span>
              <h3>Voice acts across the workspace — not trapped in a sidebar chat</h3>
              <p className="lp-contrast-old" style={{ margin: 0 }}>
                <strong>Typical AI tools:</strong> Static chatbox asking “summarize this PDF” while you click through cluttered menus.
              </p>
              <p className="lp-contrast-new" style={{ margin: 0 }}>
                <strong>Mempa:</strong> Speaks live across Today, Library, and Reader with 16 tools — opening books, highlighting exact sentences verbatim, creating Checkpoints, and stopping instantly when you barge in.
              </p>
            </article>

            <article className="lp-novelty-card">
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>02 · HONEST ACCOUNTABILITY</span>
              <h3>Detects procrastination quietly and steps in before you quit</h3>
              <p className="lp-contrast-old" style={{ margin: 0 }}>
                <strong>Typical habit trackers:</strong> Passive reminders or streak guilt that you mute the first busy week.
              </p>
              <p className="lp-contrast-new" style={{ margin: 0 }}>
                <strong>Mempa:</strong> Silently tracks repeated target slips, turns kindly strict on the 3rd push, offers non-destructive Checkpoints over long books, and asks aloud at 100% whether you truly finished.
              </p>
            </article>

            <article className="lp-novelty-card">
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>03 · PERSONALIZATION MEMORY</span>
              <h3>Learns how you finish — then reshapes your desk automatically</h3>
              <p className="lp-contrast-old" style={{ margin: 0 }}>
                <strong>Typical note vaults:</strong> Hundreds of orphaned highlights and pretty graphs you never revisit.
              </p>
              <p className="lp-contrast-new" style={{ margin: 0 }}>
                <strong>Mempa:</strong> Maintains a clean 3-pillar Personalization Profile (Priorities, Finish vs. Drop-Off patterns, Ways of Working) that automatically ranks Today, pre-fills Backlog Reset, and tailors every check-in.
              </p>
            </article>
          </div>
        </section>

        {/* 3. THREE BEHAVIORAL SHIFTS: INTERACTIVE PLAYGROUNDS */}
        <section
          id="highlights"
          aria-labelledby="highlights-heading"
          className="landing-container"
          style={{ paddingBlock: '4rem', borderBlockEnd: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: '4rem' }}
        >
          <div className="stitch-manifesto-grid">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                MEASURABLE IMPACT ON READING HABITS
              </span>
              <h2 id="highlights-heading" className="landing-h2" style={{ fontSize: 'clamp(1.65rem, 3vw, 2.3rem)' }}>
                Three moments where reading breaks down — and how Mempa intervenes.
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: '0.94rem', color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
              Try each live interaction below to see how Mempa’s voice agent and behavioral memory
              work inside the real application.
            </p>
          </div>

          {/* HABIT SHIFT 01 · BACKLOG RESET GUIDED BY PERSONALIZATION */}
          <article className="stitch-story-row">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', letterSpacing: '0.07em' }}>
                  HABIT SHIFT 01 · END BACKLOG PARALYSIS
                </span>
                <span style={{ flex: 1, blockSize: '1px', background: 'var(--border-hairline)' }} aria-hidden="true" />
              </div>
              <h3 className="landing-h2">Cut 47 overdue links down to one priority-matched read.</h3>
              <p className="landing-lead">
                Mempa reads your active priorities and drop-off history to flag what deserves your
                evening — and gives you permission to let go of old tabs without guilt.
              </p>
              <div className="stitch-quote-callout">
                “You saved this six months ago during a busy sprint and it doesn’t match your Q2
                goals. Want me to archive it cleanly so your desk stays focused?”
              </div>
              <div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ paddingInline: 0, color: 'var(--brand-forest)', fontWeight: 600 }}
                  onClick={() => scrollToSignIn('Sign in to run Backlog Reset on your reading list.')}
                >
                  Try Backlog Reset <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Interactive Backlog Reset Playground */}
            <div className="stitch-playground-box">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBlockEnd: '0.65rem', borderBlockEnd: '1px solid var(--border-hairline)' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                  <span className="mempa-dot-coral" aria-hidden="true" />
                  <span className="font-mono-sm" style={{ color: 'var(--brand-forest)' }}>
                    INTERACTIVE · PRIORITY-RANKED BACKLOG RESET
                  </span>
                </span>
                <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>{savedTotal} SAVED</span>
              </div>

              <div className={`stitch-triage-card ${triageExiting ? 'exiting' : ''}`}>
                {triageIdx < TRIAGE_ITEMS.length ? (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', flex: 1, minInlineSize: '200px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                            {TRIAGE_ITEMS[triageIdx].meta}
                          </span>
                          <span className={`lp-priority-pill ${TRIAGE_ITEMS[triageIdx].signalKind}`}>
                            {TRIAGE_ITEMS[triageIdx].signalLabel}
                          </span>
                        </div>
                        <h4 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.2rem', fontWeight: 600 }}>
                          {TRIAGE_ITEMS[triageIdx].title}
                        </h4>
                        <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                          {TRIAGE_ITEMS[triageIdx].sub}
                        </span>
                      </div>
                      <span className="memory-cat-pill">{triageIdx + 1} / {TRIAGE_ITEMS.length}</span>
                    </div>

                    <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--brand-forest)', background: 'var(--bg-surface-low)', padding: '0.48rem 0.65rem', borderRadius: '6px' }}>
                      <strong>Mempa:</strong> {TRIAGE_ITEMS[triageIdx].mempaHint}
                    </p>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', paddingBlockStart: '0.6rem', borderBlockStart: '1px solid var(--border-hairline)' }}>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => handleTriageChoice('Read Now')}>
                        Read Now
                      </button>
                      <button type="button" className="btn btn-soft btn-sm" onClick={() => handleTriageChoice('Commit to Later')}>
                        Commit to Later
                      </button>
                      <button type="button" className="btn btn-soft btn-sm" onClick={() => handleTriageChoice('Keep in Background')}>
                        Keep in Background
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleTriageChoice('Archive & Let Go')}>
                        Archive &amp; Let Go
                      </button>
                    </div>
                  </>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    <span className="font-mono-sm" style={{ color: 'var(--brand-forest)' }}>DESK CLEARED</span>
                    <h4 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.2rem', fontWeight: 600 }}>
                      Your reading desk feels calm and doable again.
                    </h4>
                    <span style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                      Priority items promoted to Today; low-value clutter let go without guilt.
                    </span>
                  </div>
                )}
              </div>

              <div
                aria-live="polite"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.82rem', color: 'var(--ink-secondary)' }}
              >
                <span>{triageFeedback}</span>
                {triageIdx >= TRIAGE_ITEMS.length && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ color: 'var(--brand-forest)' }}
                    onClick={() => {
                      setTriageIdx(0);
                      setSavedTotal(47);
                      setTriageFeedback('Tap any choice above — Mempa ranks each item using your Personalization Profile.');
                    }}
                  >
                    Replay 4 items ↺
                  </button>
                )}
              </div>
            </div>
          </article>

          {/* HABIT SHIFT 02 · VOICE AGENT INSIDE A DISTRACTION-FREE READER */}
          <article className="stitch-story-row reverse">
            {/* Interactive Agent-Operated Quiet Reader + Collapsible Library Tree */}
            <div style={{ position: 'relative', paddingBlockEnd: '1.25rem' }}>
              <div className="stitch-triage-card" style={{ gap: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem', paddingBlockEnd: '0.55rem', borderBlockEnd: '1px solid var(--border-hairline)' }}>
                  <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>INTERACTIVE · AGENT-OPERATED READER</span>
                  <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                    {readerMode === 'lastpage' ? '100% · LAST PAGE' : `${readerProgressPct}% · CH. 1 OF 12`}
                  </span>
                </div>

                {/* Live Voice-Command Action Selector */}
                <div role="group" aria-label="Try live voice agent reader actions" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                  <button
                    type="button"
                    aria-pressed={readerMode === 'checkpoints'}
                    className={`btn btn-sm ${readerMode === 'checkpoints' ? 'btn-primary' : 'btn-soft'}`}
                    onClick={() => setReaderMode('checkpoints')}
                  >
                    <Layers size={13} aria-hidden="true" />
                    <span>“Split into checkpoints”</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={readerMode === 'highlight'}
                    className={`btn btn-sm ${readerMode === 'highlight' ? 'btn-primary' : 'btn-soft'}`}
                    onClick={() => setReaderMode('highlight')}
                  >
                    <Highlighter size={13} aria-hidden="true" />
                    <span>“Highlight that line”</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={readerMode === 'lastpage'}
                    className={`btn btn-sm ${readerMode === 'lastpage' ? 'btn-primary' : 'btn-soft'}`}
                    onClick={() => {
                      setReaderMode('lastpage');
                      setCompletionReply('pending');
                    }}
                  >
                    <CheckCircle2 size={13} aria-hidden="true" />
                    <span>Reach last page (100%)</span>
                  </button>
                </div>

                {/* Non-Destructive Checkpoints Strip (shown when checkpoints mode active) */}
                {readerMode === 'checkpoints' && (
                  <div className="lp-cp-strip" aria-live="polite">
                    <span className="font-mono-sm" style={{ color: 'var(--brand-forest)', marginInlineEnd: '0.15rem' }}>
                      1/4:
                    </span>
                    <span className="lp-cp-chip active">CP 1 · Ch. 1–2</span>
                    <span className="lp-cp-chip">CP 2 · Ch. 3–5</span>
                    <span className="lp-cp-chip">CP 3 · Ch. 6–8</span>
                    <span className="lp-cp-chip">CP 4 · Ch. 9–12</span>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
                  <h4 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.18rem', fontWeight: 600 }}>
                    Designing Data-Intensive Applications
                  </h4>
                  <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1rem', color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                    “Reliability doesn’t mean faults never happen;{' '}
                    {readerMode === 'highlight' ? (
                      <mark className="lp-demo-mark">
                        it means designing systems that anticipate faults and recover cleanly before users feel them.
                      </mark>
                    ) : (
                      'it means designing systems that anticipate faults and recover cleanly before users feel them.'
                    )}
                    ”
                  </p>
                </div>

                {/* Progress Ruler */}
                <svg viewBox="0 0 360 14" style={{ inlineSize: '100%', blockSize: '14px', overflow: 'visible' }} aria-hidden="true">
                  <line x1="0" y1="7" x2="360" y2="7" stroke="#C1C8C2" strokeWidth="1" />
                  <line x1="0" y1="7" x2={readerProgressX} y2="7" stroke="#032517" strokeWidth="2" />
                  <line x1="0" y1="3" x2="0" y2="11" stroke="#032517" strokeWidth="1" />
                  <line x1="180" y1="4" x2="180" y2="10" stroke="#032517" strokeWidth="1" />
                  <line x1="360" y1="3" x2="360" y2="11" stroke="#C1C8C2" strokeWidth="1" />
                  <circle cx={readerProgressX} cy="7" r="4.5" fill="#E05A36" />
                </svg>

                {/* Live Agent Dock Response */}
                <div
                  aria-live="polite"
                  style={{
                    background: '#032517',
                    color: '#fcf9f4',
                    borderRadius: '8px',
                    padding: '0.85rem 1rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.6rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                    <MempaPresenceRibbon state="speaking" compact />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.12rem' }}>
                      <span className="font-mono-sm" style={{ color: '#fd6f49' }}>
                        {readerMode === 'checkpoints'
                          ? 'MEMPA · NON-DESTRUCTIVE CHECKPOINTS ADDED'
                          : readerMode === 'highlight'
                            ? 'MEMPA · VERBATIM HIGHLIGHT SAVED'
                            : completionReply === 'read'
                              ? 'MEMPA · MARKED AS READ & CLEARED FROM QUEUE'
                              : completionReply === 'partial'
                                ? 'MEMPA · HONEST 40% PROGRESS LOGGED'
                                : 'MEMPA · PROACTIVE LAST-PAGE CHECK-IN'}
                      </span>
                      <span style={{ fontSize: '0.84rem', lineHeight: 1.45 }}>
                        {readerMode === 'checkpoints'
                          ? '“Split into 4 reachable milestones while keeping all 12 original chapters completely intact.”'
                          : readerMode === 'highlight'
                            ? '“Highlighted the exact sentence on fault-recovery cleanly inside the page — no copy-paste needed.”'
                            : completionReply === 'read'
                              ? '“Marked as read and removed from Continue Reading. Want to capture one spoken takeaway?”'
                              : completionReply === 'partial'
                                ? '“Got it — logged 40% honestly so we never inflate your reading progress. Shall we resume tomorrow?”'
                                : '“You reached the last page — should I mark this book as read, or how far did you actually read?”'}
                      </span>
                    </div>
                  </div>

                  {readerMode === 'lastpage' && completionReply === 'pending' && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', paddingInlineStart: '0.2rem' }}>
                      <button
                        type="button"
                        className="stitch-sim-btn"
                        onClick={() => setCompletionReply('read')}
                      >
                        Yes, mark as read
                      </button>
                      <button
                        type="button"
                        className="stitch-lang-chip"
                        style={{ fontSize: '0.74rem', padding: '0.26rem 0.68rem' }}
                        onClick={() => setCompletionReply('partial')}
                      >
                        Not finished — log 40%
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Overlapping Nested Library Collections Peek */}
              <div className="stitch-lib-peek">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>LIBRARY · NESTED COLLECTIONS</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-expanded={libExpanded}
                    style={{ fontSize: '0.72rem', padding: '0.1rem 0.3rem', color: 'var(--brand-forest)' }}
                    onClick={() => setLibExpanded((v) => !v)}
                  >
                    {libExpanded ? 'Collapse' : 'Expand'}
                  </button>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 600, color: 'var(--brand-forest)' }}>
                  <span>Technology</span>
                  <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>9</span>
                </div>
                {libExpanded && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.18rem', paddingInlineStart: '0.65rem', fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>↳ Artificial Intelligence</span>
                      <span className="font-mono-sm">5</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>↳ Distributed Systems</span>
                      <span className="font-mono-sm">4</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', letterSpacing: '0.07em' }}>
                  HABIT SHIFT 02 · READER-CENTRIC, AGENT-POWERED
                </span>
                <span style={{ flex: 1, blockSize: '1px', background: 'var(--border-hairline)' }} aria-hidden="true" />
              </div>
              <h3 className="landing-h2">Quiet typography on screen. A capable AI agent underneath.</h3>
              <p className="landing-lead">
                Zero learning curve: read distraction-free and simply tell Mempa what to do. Ask it
                to highlight an exact line, break a 400-page book into non-destructive checkpoints,
                or jump to Today without dropping your live voice session. And when you hit 100%,
                Mempa proactively asks aloud whether you truly finished — never faking completion.
              </p>
              <div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ paddingInline: 0, color: 'var(--brand-forest)', fontWeight: 600 }}
                  onClick={() => scrollToSignIn('Sign in to open the distraction-free Reader with Mempa.')}
                >
                  Open Reader <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          </article>

          {/* HABIT SHIFT 03 · 3-PILLAR PERSONALIZATION MEMORY & PROACTIVE ACCOUNTABILITY */}
          <article id="memory-system" className="stitch-story-row">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', letterSpacing: '0.07em' }}>
                  HABIT SHIFT 03 · BEHAVIORAL PERSONALIZATION
                </span>
                <span style={{ flex: 1, blockSize: '1px', background: 'var(--border-hairline)' }} aria-hidden="true" />
              </div>
              <h3 className="landing-h2">Memory built to help you finish — not just store old quotes.</h3>
              <p className="landing-lead">
                Instead of overwhelming you with note graphs, Mempa builds a transparent 3-pillar
                Personalization Profile: what matters to you now, when you finish vs. drop off, and
                how you like to work — then quietly calls out recurring procrastination before you give up.
              </p>

              <div className="stitch-playground-box" style={{ gap: '0.45rem' }}>
                <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>
                  PROCRASTINATION GUARD · 3RD DEADLINE SLIP
                </span>
                <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--ink-primary)', lineHeight: 1.52 }}>
                  “You’ve pushed this target three times while stuck at 8%. Moving the date again
                  won’t fix it — let’s split it into 4 checkpoints and do 15 minutes tonight, or
                  archive it honestly.”
                </p>
              </div>
            </div>

            {/* Interactive 3-Pillar Personalization Profile Card */}
            <div className="stitch-triage-card" style={{ gap: '0.95rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', paddingBlockEnd: '0.55rem', borderBlockEnd: '1px solid var(--border-hairline)' }}>
                <span className="font-mono-sm" style={{ color: 'var(--brand-forest)' }}>
                  INTERACTIVE · PERSONALIZATION PROFILE
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ fontSize: '0.76rem', color: 'var(--brand-forest)', padding: 0 }}
                  onClick={() => scrollToSignIn('Sign in to inspect and edit your Personalization Profile.')}
                >
                  Open Memory →
                </button>
              </div>

              <div className="lp-tablist" role="tablist" aria-label="Personalization memory pillars">
                {PILLAR_ORDER.map((pillarKey, idx) => {
                  const selected = memPillar === pillarKey;
                  return (
                    <button
                      key={pillarKey}
                      id={`lp-tab-${pillarKey}`}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      tabIndex={selected ? 0 : -1}
                      className="lp-tab"
                      onClick={() => setMemPillar(pillarKey)}
                      onKeyDown={(e) => handlePillarKeyDown(e, idx)}
                    >
                      {PERSONALIZATION_PILLARS[pillarKey].tabLabel}
                    </button>
                  );
                })}
              </div>

              <div
                role="tabpanel"
                aria-labelledby={`lp-tab-${memPillar}`}
                style={{
                  borderInlineStart: '2.5px solid var(--coral-accent)',
                  paddingInlineStart: '0.9rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>{activePillar.eyebrow}</span>
                  <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>{activePillar.updated}</span>
                </div>
                <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.12rem', lineHeight: 1.48, color: 'var(--ink-primary)' }}>
                  {activePillar.insight}
                </p>
                <p style={{ margin: 0, fontSize: '0.84rem', lineHeight: 1.5, color: 'var(--ink-secondary)' }}>
                  <strong style={{ color: 'var(--brand-forest)' }}>How Mempa uses this:</strong> {activePillar.usedFor}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                  <span className="memory-cat-pill">{activePillar.sourceA}</span>
                  <svg viewBox="0 0 44 12" style={{ inlineSize: '40px', blockSize: '12px' }} aria-hidden="true">
                    <path d="M2 6 Q22 1 42 6" fill="none" stroke="#E05A36" strokeWidth="1.5" strokeDasharray="4 3" />
                  </svg>
                  <span className="memory-cat-pill">{activePillar.sourceB}</span>
                </div>
              </div>
            </div>
          </article>
        </section>

        {/* 4. MULTILINGUAL VOICE AGENT SHOWCASE (7 LANGUAGES + LIVE BULBUL AUDIO) */}
        <section
          id="voice-companion"
          aria-labelledby="voice-heading"
          className="landing-container"
          style={{ paddingBlock: '3.5rem', borderBlockEnd: '1px solid var(--border-hairline)' }}
        >
          <div className="stitch-multilingual-band">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <span className="font-mono-sm" style={{ color: '#fd6f49', letterSpacing: '0.07em' }}>
                POWERED BY SARVAM AI · 7 LANGUAGES
              </span>
              <h2
                id="voice-heading"
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-serif)',
                  fontSize: 'clamp(1.6rem, 2.6vw, 2.1rem)',
                  fontWeight: 600,
                  color: '#fcf9f4',
                  lineHeight: 1.2,
                }}
              >
                Speak in English or code-mix freely. Interrupt mid-sentence.
              </h2>
              <p style={{ margin: 0, fontSize: '0.94rem', color: '#d5fae2', lineHeight: 1.58 }}>
                Powered by Saaras speech recognition, Sarvam reasoning, and Bulbul voice synthesis.
                Give commands in English, Hinglish, Hindi, Kannada, Tamil, Telugu, Bengali, or
                Malayalam — Mempa acts on your library and stays live as you move across pages.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }} role="group" aria-label="Sample agent languages">
                {SITE_LANG_CHIPS.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    aria-pressed={siteLang === c.key}
                    className={`stitch-lang-chip ${siteLang === c.key ? 'active' : ''}`}
                    onClick={() => {
                      stopAllDemoAudio();
                      setSiteLang(c.key);
                    }}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="stitch-lang-transcript-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className="font-mono-sm" style={{ color: '#fd6f49' }}>MEMPA · LIVE VOICE AGENT</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem' }}>
                  <span className="font-mono-sm" style={{ color: '#d5fae2' }}>{activeLangQuote.badge}</span>
                  <button
                    type="button"
                    className="stitch-sim-btn"
                    style={{ padding: '0.24rem 0.65rem', fontSize: '0.74rem' }}
                    onClick={handlePlayLangSample}
                  >
                    {langAudioPlaying ? <Square size={11} aria-hidden="true" /> : <Volume2 size={12} aria-hidden="true" />}
                    <span>{langAudioPlaying ? 'Stop' : 'Listen'}</span>
                  </button>
                </div>
              </div>
              <p
                lang={activeLangQuote.bcp47}
                style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.14rem', lineHeight: 1.52, color: '#fcf9f4' }}
              >
                {activeLangQuote.text}
              </p>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', paddingBlockStart: '0.55rem', borderBlockStart: '1px solid rgba(213,250,226,0.18)' }}>
                <span className="font-mono-sm" style={{ color: '#d5fae2' }}>{activeLangQuote.action}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: '#fd6f49', padding: 0 }}
                  onClick={() => scrollToSignIn('Sign in to start talking with Mempa.')}
                >
                  Open Talk to Mempa →
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 5. EDITORIAL COLOPHON & CALM PRIMARY CTA */}
        <section id="restraint" aria-labelledby="closing-heading" className="stitch-paper-grain">
          <div
            className="landing-container"
            style={{
              maxInlineSize: '780px',
              paddingBlock: '4rem',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '1rem',
            }}
          >
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', letterSpacing: '0.07em' }}>
              LESS COLLECTING · MORE FINISHING · REAL MEMORY
            </span>
            <h2 id="closing-heading" className="landing-h2" style={{ fontSize: 'clamp(1.75rem, 3vw, 2.35rem)' }}>
              Give your reading list an AI agent that actually gets it read.
            </h2>
            <p className="landing-lead" style={{ maxInlineSize: '560px' }}>
              Sign in with Google to turn saved tabs into a calm, honest reading habit — or jump
              straight into the interactive demo account to test Mempa live.
            </p>
            <div style={{ paddingBlockStart: '0.35rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.6rem' }}>
              {configured && googleClientId ? (
                <div ref={closingGsiRef} />
              ) : (
                <button type="button" className="btn btn-primary" onClick={onEnterLocalPreview}>
                  <span>Open Today’s Desk</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: 'var(--brand-coral)', fontWeight: 600 }}
                onClick={() => scrollToSignIn('Enter your demo username and password above.', true)}
              >
                <span>Sign in with demo account</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Editorial Site Footer */}
      <footer style={{ borderBlockStart: '1px solid var(--border-hairline)', background: 'var(--bg-canvas, #fcf9f4)' }}>
        <div className="landing-header-inner" style={{ paddingBlock: '1.25rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.1rem', fontWeight: 600, color: 'var(--brand-forest)' }}>
              mempa
            </span>
            <span aria-hidden="true" style={{ color: 'var(--border-strong)' }}>·</span>
            <span style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
              Voice-first AI reading agent
            </span>
          </div>
          <nav aria-label="Footer" style={{ display: 'flex', flexWrap: 'wrap', gap: '1.1rem', fontSize: '0.84rem' }}>
            <a href="#why-mempa" onClick={(e) => scrollToSection('why-mempa', e)} style={{ color: 'var(--ink-secondary)', textDecoration: 'none' }}>Why Mempa</a>
            <a href="#highlights" onClick={(e) => scrollToSection('highlights', e)} style={{ color: 'var(--ink-secondary)', textDecoration: 'none' }}>Habit Shifts</a>
            <a href="#memory-system" onClick={(e) => scrollToSection('memory-system', e)} style={{ color: 'var(--ink-secondary)', textDecoration: 'none' }}>Personalization</a>
            <a href="#voice-companion" onClick={(e) => scrollToSection('voice-companion', e)} style={{ color: 'var(--ink-secondary)', textDecoration: 'none' }}>7 Languages</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
