import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Highlighter,
  Layers,
  RotateCcw,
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

type ShowcaseTabKey = 'reader' | 'backlog' | 'memory';
const SHOWCASE_TABS: Array<{ key: ShowcaseTabKey; label: string }> = [
  { key: 'reader', label: 'Voice Reader' },
  { key: 'backlog', label: 'Backlog Reset' },
  { key: 'memory', label: 'Personalization' },
];

type TriageItem = {
  title: string;
  sub: string;
  signalLabel: string;
  signalKind: 'match' | 'risk';
};

const TRIAGE_ITEMS: TriageItem[] = [
  {
    title: 'Building Reliable Voice-First AI Agents',
    sub: '18 min read · Matches your Q2 priority',
    signalLabel: 'PRIORITY MATCH',
    signalKind: 'match',
  },
  {
    title: 'Designing Data-Intensive Applications',
    sub: '420 pages · Pushed 3× at 8%',
    signalLabel: 'NEEDS CHECKPOINTS',
    signalKind: 'risk',
  },
  {
    title: 'Why Slow Thinking Beats Fast Summaries',
    sub: '14 min essay · Fits an evening slot',
    signalLabel: 'PRIORITY MATCH',
    signalKind: 'match',
  },
  {
    title: '42 Growth Hacks for This Quarter',
    sub: 'Saved 6 months ago · Never opened',
    signalLabel: 'SAFE TO LET GO',
    signalKind: 'risk',
  },
];

type PersonalizationPillarKey = 'priorities' | 'patterns' | 'working';
const PILLAR_ORDER: PersonalizationPillarKey[] = ['priorities', 'patterns', 'working'];

const PERSONALIZATION_PILLARS: Record<
  PersonalizationPillarKey,
  { tabLabel: string; quote: string; impact: string }
> = {
  priorities: {
    tabLabel: 'Priorities',
    quote: '“Focus on low-latency voice AI this quarter — park everything else.”',
    impact: 'Ranks matching reads #1 on Today and flags off-goal tabs to let go.',
  },
  patterns: {
    tabLabel: 'Finish vs. Drop Off',
    quote: '“Finishes 86% of 15-min evening reads; stalls on 40+ page PDFs without checkpoints.”',
    impact: 'Proactively splits long books into reachable milestones before you stall.',
  },
  working: {
    tabLabel: 'Ways of Working',
    quote: '“Hinglish check-ins at 8:30 PM; direct honest pushback after 2 missed targets.”',
    impact: 'Adapts voice tone, language, and accountability automatically.',
  },
};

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

const SITE_LANG_QUOTES: Record<SiteLangKey, { badge: string; bcp47: string; text: string }> = {
  en: {
    badge: 'ENGLISH',
    bcp47: 'en-IN',
    text: '“You pushed this book twice at 8%. Shall I split it into 4 checkpoints and open Chapter 1 for 15 minutes?”',
  },
  hi: {
    badge: 'हिन्दी · HINGLISH',
    bcp47: 'hi-IN',
    text: '“आपने इस किताब का target दो बार आगे बढ़ाया है — क्या मैं इसे 4 छोटे checkpoints में बाँट दूँ?”',
  },
  kn: {
    badge: 'ಕನ್ನಡ',
    bcp47: 'kn-IN',
    text: '“ಈ ಪುಸ್ತಕದ target ಎರಡು ಸಲ ಮುಂದೂಡಿದ್ದೀರಿ — 4 ಚಿಕ್ಕ checkpoints ಮಾಡಿ ಈಗ 15 ನಿಮಿಷ ಓದೋಣವಾ?”',
  },
  ta: {
    badge: 'தமிழ்',
    bcp47: 'ta-IN',
    text: '“இந்த புத்தகத்தின் target இரண்டு முறை தள்ளிப்போனது — 4 சிறிய checkpoints ஆக பிரித்து தொடங்கலாமா?”',
  },
  te: {
    badge: 'తెలుగు',
    bcp47: 'te-IN',
    text: '“ఈ పుస్తకం target రెండుసార్లు వాయిదా పడింది — 4 చిన్న checkpoints గా విభజించి మొదలుపెడదామా?”',
  },
  bn: {
    badge: 'বাংলা',
    bcp47: 'bn-IN',
    text: '“এই বইটার target দু’বার পিছিয়েছেন — ৪টি ছোট checkpoint বানিয়ে এখনই ১৫ মিনিট শুরু করবেন?”',
  },
  ml: {
    badge: 'മലയാളം',
    bcp47: 'ml-IN',
    text: '“ഈ പുസ്തകത്തിന്റെ target രണ്ടുതവണ മാറ്റിവെച്ചു — 4 ചെറിയ checkpoints ആക്കി ഇപ്പോൾ തുടങ്ങാമോ?”',
  },
};

type ReaderAgentMode = 'checkpoints' | 'highlight' | 'lastpage';

const SARVAM_STACK_MODELS: Array<{ model: string; role: string }> = [
  { model: 'sarvam-105b', role: 'Voice agent tool-calling & memory reasoning' },
  { model: 'saaras:v4', role: 'Live multilingual speech recognition & barge-in' },
  { model: 'bulbul:v4-flash', role: 'Low-latency conversational voice synthesis' },
  { model: 'sarvam-prism', role: 'Structured recall & reading-state evaluation' },
  { model: 'sarvam-vision', role: 'PDF & document layout extraction' },
  { model: 'mayura:v1', role: 'Multilingual & Indic translation' },
];

const BASE_ASSET_URL = import.meta.env.BASE_URL || '/';
const SARVAM_WORDMARK_BLACK = `${BASE_ASSET_URL}brand/sarvam-wordmark-black.svg`;
const SARVAM_WORDMARK_WHITE = `${BASE_ASSET_URL}brand/sarvam-wordmark-white.svg`;

function GoogleLogoSvg() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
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

  // Hero Voice Agent Interactive Card
  type HeroOutcome = 'prompt' | 'acting_split' | 'done_split' | 'acting_archive' | 'done_archive';
  const [heroOutcome, setHeroOutcome] = useState<HeroOutcome>('prompt');
  const [heroAudioPlaying, setHeroAudioPlaying] = useState(false);
  const [langAudioPlaying, setLangAudioPlaying] = useState(false);
  const simTimersRef = useRef<number[]>([]);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsCacheRef = useRef<Map<string, { audioBase64: string; mimeType: string }>>(new Map());
  const simRunIdRef = useRef(0);

  // Unified Interactive Showcase
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTabKey>('reader');
  const [readerMode, setReaderMode] = useState<ReaderAgentMode>('checkpoints');
  const [completionReply, setCompletionReply] = useState<'pending' | 'read' | 'partial'>('pending');
  const [triageIdx, setTriageIdx] = useState(0);
  const [savedTotal, setSavedTotal] = useState(47);
  const [triageExiting, setTriageExiting] = useState(false);
  const [triageFeedback, setTriageFeedback] = useState('Pick an action to clear the deck.');
  const [memPillar, setMemPillar] = useState<PersonalizationPillarKey>('priorities');

  // Multilingual Switcher
  const [siteLang, setSiteLang] = useState<SiteLangKey>('en');

  // Demo Account Sign-In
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
    setHeroAudioPlaying(false);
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
      // Fallback handled cleanly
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

  const HERO_PROMPT_TEXT =
    'You pushed this book 3 times at 8%. Want me to split it into 4 checkpoints and start Chapter 1?';
  const HERO_SPLIT_REPLY =
    'Done! Split into 4 checkpoints without changing your chapters — Chapter 1 is open for 15 minutes.';
  const HERO_ARCHIVE_REPLY =
    'Archived cleanly — no guilt. One less overdue book weighing on your desk.';

  const warmHeroTts = (text: string) => {
    const key = `en-IN:${text}`;
    if (ttsCacheRef.current.has(key)) return;
    void synthesizeBulbulSpeech({
      text,
      languageCode: 'en-IN',
      speaker: 'simran_en_customer',
      pace: 1.0,
    })
      .then((res) => {
        if (res.audioBase64) {
          ttsCacheRef.current.set(key, {
            audioBase64: res.audioBase64,
            mimeType: res.mimeType || 'audio/wav',
          });
        }
      })
      .catch(() => {});
  };

  const handleResetHeroCard = () => {
    clearSimTimers();
    stopAllDemoAudio();
    setHeroOutcome('prompt');
  };

  const handleHeroReply = (choice: 'split' | 'archive') => {
    clearSimTimers();
    stopAllDemoAudio();
    const runId = simRunIdRef.current;
    const replyText = choice === 'split' ? HERO_SPLIT_REPLY : HERO_ARCHIVE_REPLY;
    warmHeroTts(replyText);

    setHeroOutcome(choice === 'split' ? 'acting_split' : 'acting_archive');
    const t1 = window.setTimeout(() => {
      if (simRunIdRef.current !== runId) return;
      setHeroOutcome(choice === 'split' ? 'done_split' : 'done_archive');
      setHeroAudioPlaying(true);
      void playDemoSpeech(replyText, 'en-IN', runId, () => setHeroAudioPlaying(false));
    }, 850);
    simTimersRef.current = [t1];
  };

  const handleHearHeroVoice = () => {
    if (heroAudioPlaying) {
      stopAllDemoAudio();
      return;
    }
    clearSimTimers();
    stopAllDemoAudio();
    const runId = simRunIdRef.current;
    const text =
      heroOutcome === 'done_split'
        ? HERO_SPLIT_REPLY
        : heroOutcome === 'done_archive'
          ? HERO_ARCHIVE_REPLY
          : HERO_PROMPT_TEXT;
    setHeroAudioPlaying(true);
    void playDemoSpeech(text, 'en-IN', runId, () => setHeroAudioPlaying(false));
  };

  const handlePlayLangSample = () => {
    if (langAudioPlaying) {
      stopAllDemoAudio();
      return;
    }
    clearSimTimers();
    stopAllDemoAudio();
    const runId = simRunIdRef.current;
    const sample = SITE_LANG_QUOTES[siteLang];
    setLangAudioPlaying(true);
    void playDemoSpeech(sample.text, sample.bcp47, runId, () => setLangAudioPlaying(false));
  };

  const handleTriageChoice = (choice: string) => {
    setTriageExiting(true);
    window.setTimeout(() => {
      if (choice === 'Let Go') {
        setSavedTotal((s) => Math.max(1, s - 1));
      }
      setTriageIdx((i) => i + 1);
      setTriageFeedback(
        choice === 'Let Go'
          ? 'Archived cleanly — zero guilt.'
          : `Moved to “${choice}”.`,
      );
      setTriageExiting(false);
    }, 200);
  };

  const scrollToSection = (sectionId: string, e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const scrollToSignIn = (openDemo?: boolean) => {
    document.getElementById('mempa-signin-box')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (openDemo) {
      setAuthError(null);
      setDemoLoginOpen(true);
    }
    setSignInHighlight(true);
    window.setTimeout(() => setSignInHighlight(false), 1600);
  };

  const handleShowcaseKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = (idx + 1) % SHOWCASE_TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + SHOWCASE_TABS.length) % SHOWCASE_TABS.length;
    if (next !== null) {
      e.preventDefault();
      const key = SHOWCASE_TABS[next].key;
      setShowcaseTab(key);
      document.getElementById(`lp-showcase-tab-${key}`)?.focus();
    }
  };

  const handlePillarKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = (idx + 1) % PILLAR_ORDER.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + PILLAR_ORDER.length) % PILLAR_ORDER.length;
    if (next !== null) {
      e.preventDefault();
      const key = PILLAR_ORDER[next];
      setMemPillar(key);
      document.getElementById(`lp-pillar-tab-${key}`)?.focus();
    }
  };

  const heroRibbonState: CompanionVoiceState =
    heroOutcome === 'acting_split' || heroOutcome === 'acting_archive'
      ? 'thinking'
      : heroAudioPlaying || heroOutcome === 'done_split' || heroOutcome === 'done_archive'
        ? 'speaking'
        : 'listening';

  const heroStatusText =
    heroOutcome === 'acting_split'
      ? 'Splitting into 4 checkpoints…'
      : heroOutcome === 'acting_archive'
        ? 'Archiving cleanly…'
        : heroAudioPlaying
          ? 'Speaking…'
          : heroOutcome === 'done_split'
            ? 'Checkpoint 1 ready'
            : heroOutcome === 'done_archive'
              ? 'Desk cleared'
              : 'Tap an answer to try Mempa';

  const heroQuoteDisplay =
    heroOutcome === 'acting_split'
      ? 'Creating 4 checkpoints over Chapters 1–12 and opening Chapter 1…'
      : heroOutcome === 'acting_archive'
        ? 'Moving out of your active queue…'
        : heroOutcome === 'done_split'
          ? `“${HERO_SPLIT_REPLY}”`
          : heroOutcome === 'done_archive'
            ? `“${HERO_ARCHIVE_REPLY}”`
            : `“${HERO_PROMPT_TEXT}”`;

  const heroFooterLeft =
    heroOutcome === 'done_split'
      ? 'Checkpoint 1 of 4 · Ch. 1–2'
      : heroOutcome === 'done_archive'
        ? 'Designing Data-Intensive Applications'
        : 'Designing Data-Intensive Applications';

  const heroFooterRight =
    heroOutcome === 'done_split'
      ? '15 min tonight'
      : heroOutcome === 'done_archive'
        ? 'Archived'
        : '8% read';

  const heroProgressX =
    heroOutcome === 'done_split'
      ? 96
      : heroOutcome === 'done_archive'
        ? 0
        : heroOutcome === 'acting_split'
          ? 64
          : 24;

  const activePillar = PERSONALIZATION_PILLARS[memPillar];
  const activeLangQuote = SITE_LANG_QUOTES[siteLang];

  const showcaseCopy: Record<ShowcaseTabKey, { eyebrow: string; title: string; body: string }> = {
    reader: {
      eyebrow: 'AGENT-OPERATED READER',
      title: 'Quiet pages. Command everything by voice.',
      body: 'Split long books into checkpoints without changing chapters, highlight lines verbatim, and verify honest completion at 100%.',
    },
    backlog: {
      eyebrow: 'PRIORITY-RANKED BACKLOG',
      title: 'Cut 47 saved links down to one calm read.',
      body: 'Mempa tags what matches your current priorities and lets you archive old clutter without guilt.',
    },
    memory: {
      eyebrow: '3-PILLAR PERSONALIZATION',
      title: 'Memory that learns how you finish.',
      body: 'Instead of messy note graphs, Mempa learns your priorities, drop-off patterns, and style — then adapts Today automatically.',
    },
  };

  return (
    <div className="landing-page-root">
      <a href="#top" className="skip-to-main">
        Skip to main content
      </a>

      {/* Clean Sticky Header */}
      <header className="landing-header">
        <div className="landing-header-inner">
          <a
            href="#top"
            onClick={(e) => scrollToSection('top', e)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', textDecoration: 'none' }}
          >
            <MempaBookmarkLogo size={25} />
            <span
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '1.3rem',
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
            <a href="#try-live" onClick={(e) => scrollToSection('try-live', e)}>Try Live</a>
            <a href="#voice-companion" onClick={(e) => scrollToSection('voice-companion', e)}>Sarvam AI Stack</a>
          </nav>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{
              borderRadius: '9999px',
              paddingInline: '1rem',
              background: 'var(--brand-coral)',
              borderColor: 'var(--brand-coral)',
            }}
            onClick={() => scrollToSignIn(false)}
          >
            <GoogleLogoSvg />
            <span>Sign in</span>
          </button>
        </div>
      </header>

      <main id="top">
        {/* 1. AIRY HERO */}
        <section
          aria-labelledby="hero-heading"
          className="stitch-paper-grain"
          style={{ borderBlockEnd: '1px solid var(--border-hairline)' }}
        >
          <div className="landing-container" style={{ paddingBlock: '3.25rem 3.75rem' }}>
            <div className="landing-hero">
              <div className="landing-hero-copy" style={{ gap: '1.15rem' }}>
                <div className="stitch-eyebrow-pill">
                  <span className="mempa-dot-coral" aria-hidden="true" />
                  <span className="font-mono-sm" style={{ color: 'var(--ink-secondary)', letterSpacing: '0.07em' }}>
                    VOICE-FIRST AI READING AGENT
                  </span>
                </div>

                <h1 id="hero-heading" className="landing-hero-h1">
                  An AI agent that helps you{' '}
                  <em style={{ fontStyle: 'italic', fontWeight: 400, color: 'var(--brand-forest)' }}>
                    finish
                  </em>{' '}
                  what you read.
                </h1>

                <p className="landing-hero-sub">
                  Not another summarizer. Mempa operates your reading desk by voice, calls out
                  procrastination, and learns how you actually finish books.
                </p>

                <div
                  id="mempa-signin-box"
                  className={`landing-auth-box ${signInHighlight ? 'signin-pulse' : ''}`}
                >
                  {configured && googleClientId ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
                        <div ref={heroGsiRef} aria-label="Sign in with Google" />
                        {!gsiReady && !authError && (
                          <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                            Loading Google Sign-In…
                          </span>
                        )}
                        {signingIn && (
                          <span style={{ fontSize: '0.82rem', color: 'var(--brand-forest)', fontWeight: 500 }}>
                            Signing in…
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1rem' }}>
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
                          <span>{demoLoginOpen ? 'Hide username/password sign-in' : 'Have Username/Password?'}</span>
                          <ArrowRight size={14} aria-hidden="true" />
                        </button>
                        {import.meta.env.DEV && isLocalhostOrigin() && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ paddingInline: 0, fontSize: '0.82rem', color: 'var(--brand-forest)', fontWeight: 600 }}
                            onClick={onEnterLocalPreview}
                          >
                            <span>Localhost preview</span>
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
                        onClick={() => {
                          setAuthError(null);
                          setDemoLoginOpen((v) => !v);
                        }}
                      >
                        Have Username/Password?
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
                        maxInlineSize: '440px',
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
                          flex: '1 1 115px',
                          minInlineSize: '105px',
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
                          flex: '1 1 115px',
                          minInlineSize: '105px',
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
                        alignItems: 'center',
                        gap: '0.45rem',
                        padding: '0.5rem 0.75rem',
                        borderRadius: '8px',
                        background: 'rgba(171, 53, 19, 0.08)',
                        border: '1px solid rgba(171, 53, 19, 0.25)',
                        fontSize: '0.82rem',
                      }}
                    >
                      <AlertCircle size={15} aria-hidden="true" style={{ color: 'var(--brand-coral)', flexShrink: 0 }} />
                      <span>{authError}</span>
                    </div>
                  )}

                  <a
                    href="#voice-companion"
                    onClick={(e) => scrollToSection('voice-companion', e)}
                    className="lp-sarvam-inline"
                    style={{ textDecoration: 'none', paddingBlockStart: '0.35rem', alignSelf: 'flex-start' }}
                  >
                    <span>Powered by</span>
                    <img
                      src={SARVAM_WORDMARK_BLACK}
                      alt="Sarvam AI"
                      width={82}
                      height={13}
                      className="lp-sarvam-wordmark"
                    />
                  </a>
                </div>
              </div>

              {/* Clean, Clickable Hero Voice Agent Card */}
              <div className="stitch-forest-stage" style={{ gap: '1.15rem', padding: '1.5rem 1.6rem' }}>
                {/* Row 1: Minimal Header + Hear Voice button */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <div className="lp-hero-ribbon-row">
                    <MempaPresenceRibbon state={heroRibbonState} compact />
                    <span className="font-mono-sm" style={{ color: '#d5fae2', letterSpacing: '0.06em' }}>
                      MEMPA
                    </span>
                  </div>
                  <button type="button" className="stitch-sim-btn" onClick={handleHearHeroVoice}>
                    {heroAudioPlaying ? <Square size={11} aria-hidden="true" /> : <Volume2 size={12} aria-hidden="true" />}
                    <span>{heroAudioPlaying ? 'Stop' : 'Hear voice'}</span>
                  </button>
                </div>

                {/* Row 2: One clear prompt from Mempa */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }} aria-live="polite">
                  <span style={{ fontSize: '0.78rem', color: '#fd6f49', fontWeight: 500 }}>
                    {heroStatusText}
                  </span>
                  <blockquote
                    style={{
                      margin: 0,
                      fontFamily: 'var(--font-serif)',
                      fontSize: '1.22rem',
                      lineHeight: 1.44,
                      color: '#fcf9f4',
                    }}
                  >
                    {heroQuoteDisplay}
                  </blockquote>
                </div>

                {/* Row 3: Direct clickable replies */}
                <div className="lp-hero-voice-actions">
                  {heroOutcome === 'prompt' ? (
                    <>
                      <button
                        type="button"
                        className="lp-hero-reply-primary"
                        onClick={() => handleHeroReply('split')}
                      >
                        <Layers size={14} aria-hidden="true" />
                        <span>Yes, split into 4 checkpoints</span>
                      </button>
                      <button
                        type="button"
                        className="lp-hero-reply-secondary"
                        onClick={() => handleHeroReply('archive')}
                      >
                        <span>Archive &amp; let go</span>
                      </button>
                    </>
                  ) : heroOutcome === 'done_split' || heroOutcome === 'done_archive' ? (
                    <button
                      type="button"
                      className="lp-hero-reply-secondary"
                      onClick={handleResetHeroCard}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      <span>Try another answer</span>
                    </button>
                  ) : (
                    <span style={{ fontSize: '0.8rem', color: 'rgba(213, 250, 226, 0.78)' }}>
                      Updating your reading desk…
                    </span>
                  )}
                </div>

                {/* Row 4: Live Book State Footer */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem',
                    paddingBlockStart: '0.7rem',
                    borderBlockStart: '1px solid rgba(213,250,226,0.16)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: '#d5fae2', gap: '0.5rem' }}>
                    <span>{heroFooterLeft}</span>
                    <span style={{ color: '#fd6f49', fontWeight: 600 }}>{heroFooterRight}</span>
                  </div>
                  <svg viewBox="0 0 300 10" style={{ inlineSize: '100%', blockSize: '10px', overflow: 'visible' }} aria-hidden="true">
                    <line x1="0" y1="5" x2="300" y2="5" stroke="#D5FAE2" strokeOpacity="0.25" strokeWidth="1.5" />
                    <line x1="0" y1="5" x2={heroProgressX} y2="5" stroke="#D5FAE2" strokeWidth="2" />
                    <circle cx={heroProgressX} cy="5" r="4" fill="#FD6F49" />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. THREE CRISP PILLARS — NOVELTY AT A GLANCE */}
        <section
          id="why-mempa"
          aria-labelledby="novelty-heading"
          className="landing-container"
          style={{ paddingBlock: '3.25rem', borderBlockEnd: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: '1.75rem' }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', maxInlineSize: '600px' }}>
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', letterSpacing: '0.07em' }}>
              WHY MEMPA IS DIFFERENT
            </span>
            <h2 id="novelty-heading" className="landing-h2">
              Built to change reading habits, not summarize links.
            </h2>
          </div>

          <div className="lp-novelty-grid">
            <article className="lp-novelty-card">
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>01 · VOICE AGENT</span>
              <h3>Acts inside the app</h3>
              <p className="lp-contrast-new" style={{ margin: 0, color: 'var(--ink-secondary)' }}>
                Opens books, highlights lines verbatim, and splits chapters into checkpoints — while you simply talk.
              </p>
            </article>

            <article className="lp-novelty-card">
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>02 · ACCOUNTABILITY</span>
              <h3>Honest when you stall</h3>
              <p className="lp-contrast-new" style={{ margin: 0, color: 'var(--ink-secondary)' }}>
                Notices repeated deadline slips, steps in with smaller goals, and confirms honest completion at 100%.
              </p>
            </article>

            <article className="lp-novelty-card">
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>03 · LIVING MEMORY</span>
              <h3>Learns how you finish</h3>
              <p className="lp-contrast-new" style={{ margin: 0, color: 'var(--ink-secondary)' }}>
                Tracks your priorities and drop-off patterns so Today only surfaces what fits your energy.
              </p>
            </article>
          </div>
        </section>

        {/* 3. ONE CLEAN INTERACTIVE SHOWCASE (3 TABS) */}
        <section
          id="try-live"
          aria-labelledby="try-heading"
          className="landing-container"
          style={{ paddingBlock: '3.5rem', borderBlockEnd: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: '1.75rem' }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', letterSpacing: '0.07em' }}>
                TRY IT LIVE
              </span>
              <h2 id="try-heading" className="landing-h2">
                See how Mempa reshapes your reading flow.
              </h2>
            </div>

            <div className="lp-tablist" role="tablist" aria-label="Interactive feature showcase">
              {SHOWCASE_TABS.map((t, idx) => {
                const selected = showcaseTab === t.key;
                return (
                  <button
                    key={t.key}
                    id={`lp-showcase-tab-${t.key}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    tabIndex={selected ? 0 : -1}
                    className="lp-tab"
                    onClick={() => setShowcaseTab(t.key)}
                    onKeyDown={(e) => handleShowcaseKeyDown(e, idx)}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            role="tabpanel"
            aria-labelledby={`lp-showcase-tab-${showcaseTab}`}
            className="stitch-story-row"
            style={{ alignItems: 'center' }}
          >
            {/* Left: Crisp 2-line explanation */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', letterSpacing: '0.07em' }}>
                {showcaseCopy[showcaseTab].eyebrow}
              </span>
              <h3 className="landing-h2" style={{ fontSize: 'clamp(1.45rem, 2.4vw, 1.85rem)' }}>
                {showcaseCopy[showcaseTab].title}
              </h3>
              <p className="landing-lead">{showcaseCopy[showcaseTab].body}</p>
              <div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ paddingInline: 0, color: 'var(--brand-forest)', fontWeight: 600 }}
                  onClick={() => scrollToSignIn(false)}
                >
                  Open in Mempa <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Right: Active Interactive Widget */}
            {showcaseTab === 'reader' && (
              <div className="stitch-triage-card" style={{ gap: '0.85rem' }}>
                <div role="group" aria-label="Try reader voice actions" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                  <button
                    type="button"
                    aria-pressed={readerMode === 'checkpoints'}
                    className={`btn btn-sm ${readerMode === 'checkpoints' ? 'btn-primary' : 'btn-soft'}`}
                    onClick={() => setReaderMode('checkpoints')}
                  >
                    <Layers size={13} aria-hidden="true" />
                    <span>Split checkpoints</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={readerMode === 'highlight'}
                    className={`btn btn-sm ${readerMode === 'highlight' ? 'btn-primary' : 'btn-soft'}`}
                    onClick={() => setReaderMode('highlight')}
                  >
                    <Highlighter size={13} aria-hidden="true" />
                    <span>Highlight line</span>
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
                    <span>Last page (100%)</span>
                  </button>
                </div>

                {readerMode === 'checkpoints' && (
                  <div className="lp-cp-strip" aria-live="polite">
                    <span className="lp-cp-chip active">CP 1 · Ch. 1–2</span>
                    <span className="lp-cp-chip">CP 2 · Ch. 3–5</span>
                    <span className="lp-cp-chip">CP 3 · Ch. 6–8</span>
                    <span className="lp-cp-chip">CP 4 · Ch. 9–12</span>
                  </div>
                )}

                <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.04rem', color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                  “Reliability doesn’t mean faults never happen;{' '}
                  {readerMode === 'highlight' ? (
                    <mark className="lp-demo-mark">
                      it means designing systems that anticipate faults and recover cleanly.
                    </mark>
                  ) : (
                    'it means designing systems that anticipate faults and recover cleanly.'
                  )}
                  ”
                </p>

                <div
                  aria-live="polite"
                  style={{
                    background: '#032517',
                    color: '#fcf9f4',
                    borderRadius: '8px',
                    padding: '0.8rem 0.95rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.55rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <MempaPresenceRibbon state="speaking" compact />
                    <span style={{ fontSize: '0.85rem', lineHeight: 1.45 }}>
                      {readerMode === 'checkpoints'
                        ? '“Added 4 milestones while keeping all 12 original chapters intact.”'
                        : readerMode === 'highlight'
                          ? '“Highlighted that exact sentence verbatim inside your reader.”'
                          : completionReply === 'read'
                            ? '“Marked as read and cleared from Continue Reading.”'
                            : completionReply === 'partial'
                              ? '“Logged 40% honestly — never inflating your progress.”'
                              : '“You reached the last page — mark as read, or how far did you actually get?”'}
                    </span>
                  </div>
                  {readerMode === 'lastpage' && completionReply === 'pending' && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                      <button type="button" className="stitch-sim-btn" onClick={() => setCompletionReply('read')}>
                        Yes, mark as read
                      </button>
                      <button
                        type="button"
                        className="stitch-lang-chip"
                        style={{ fontSize: '0.74rem', padding: '0.24rem 0.65rem' }}
                        onClick={() => setCompletionReply('partial')}
                      >
                        Actually ~40%
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {showcaseTab === 'backlog' && (
              <div className="stitch-playground-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="font-mono-sm" style={{ color: 'var(--brand-forest)' }}>BACKLOG RESET</span>
                  <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>{savedTotal} SAVED</span>
                </div>

                <div className={`stitch-triage-card ${triageExiting ? 'exiting' : ''}`}>
                  {triageIdx < TRIAGE_ITEMS.length ? (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.6rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          <span className={`lp-priority-pill ${TRIAGE_ITEMS[triageIdx].signalKind}`} style={{ alignSelf: 'flex-start' }}>
                            {TRIAGE_ITEMS[triageIdx].signalLabel}
                          </span>
                          <h4 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.16rem', fontWeight: 600 }}>
                            {TRIAGE_ITEMS[triageIdx].title}
                          </h4>
                          <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                            {TRIAGE_ITEMS[triageIdx].sub}
                          </span>
                        </div>
                        <span className="memory-cat-pill">{triageIdx + 1}/{TRIAGE_ITEMS.length}</span>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', paddingBlockStart: '0.55rem', borderBlockStart: '1px solid var(--border-hairline)' }}>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => handleTriageChoice('Read Now')}>
                          Read Now
                        </button>
                        <button type="button" className="btn btn-soft btn-sm" onClick={() => handleTriageChoice('Later')}>
                          Later
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleTriageChoice('Let Go')}>
                          Archive &amp; Let Go
                        </button>
                      </div>
                    </>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                      <span className="font-mono-sm" style={{ color: 'var(--brand-forest)' }}>CLEARED</span>
                      <h4 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.16rem', fontWeight: 600 }}>
                        Your desk is calm and focused again.
                      </h4>
                    </div>
                  )}
                </div>

                <div aria-live="polite" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                  <span>{triageFeedback}</span>
                  {triageIdx >= TRIAGE_ITEMS.length && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--brand-forest)' }}
                      onClick={() => {
                        setTriageIdx(0);
                        setSavedTotal(47);
                        setTriageFeedback('Pick an action to clear the deck.');
                      }}
                    >
                      Replay ↺
                    </button>
                  )}
                </div>
              </div>
            )}

            {showcaseTab === 'memory' && (
              <div className="stitch-triage-card" style={{ gap: '0.9rem' }}>
                <div className="lp-tablist" role="tablist" aria-label="Personalization pillars">
                  {PILLAR_ORDER.map((pillarKey, idx) => {
                    const selected = memPillar === pillarKey;
                    return (
                      <button
                        key={pillarKey}
                        id={`lp-pillar-tab-${pillarKey}`}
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
                  aria-labelledby={`lp-pillar-tab-${memPillar}`}
                  style={{
                    borderInlineStart: '2.5px solid var(--coral-accent)',
                    paddingInlineStart: '0.85rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                  }}
                >
                  <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.12rem', lineHeight: 1.48, color: 'var(--ink-primary)' }}>
                    {activePillar.quote}
                  </p>
                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                    <strong style={{ color: 'var(--brand-forest)' }}>Effect:</strong> {activePillar.impact}
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 4. POWERED BY SARVAM AI — 7 LANGUAGES & LIVE MODELS STACK */}
        <section
          id="voice-companion"
          aria-labelledby="voice-heading"
          className="landing-container"
          style={{ paddingBlock: '3rem', borderBlockEnd: '1px solid var(--border-hairline)' }}
        >
          <div className="stitch-multilingual-band">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                <span className="font-mono-sm" style={{ color: '#fd6f49', letterSpacing: '0.07em' }}>
                  POWERED BY
                </span>
                <img
                  src={SARVAM_WORDMARK_WHITE}
                  alt="Sarvam AI"
                  width={101}
                  height={16}
                  className="lp-sarvam-wordmark lg"
                />
              </div>
              <h2
                id="voice-heading"
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-serif)',
                  fontSize: 'clamp(1.5rem, 2.4vw, 1.95rem)',
                  fontWeight: 600,
                  color: '#fcf9f4',
                  lineHeight: 1.2,
                }}
              >
                Speak in English or code-mix across 7 languages.
              </h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }} role="group" aria-label="Sample languages">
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <span className="font-mono-sm" style={{ color: '#d5fae2' }}>{activeLangQuote.badge}</span>
                <button
                  type="button"
                  className="stitch-sim-btn"
                  style={{ padding: '0.24rem 0.68rem', fontSize: '0.74rem' }}
                  onClick={handlePlayLangSample}
                >
                  {langAudioPlaying ? <Square size={11} aria-hidden="true" /> : <Volume2 size={12} aria-hidden="true" />}
                  <span>{langAudioPlaying ? 'Stop' : 'Listen'}</span>
                </button>
              </div>
              <p
                lang={activeLangQuote.bcp47}
                style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.12rem', lineHeight: 1.5, color: '#fcf9f4' }}
              >
                {activeLangQuote.text}
              </p>
            </div>

            <div className="lp-sarvam-stack-divider">
              <span className="font-mono-sm" style={{ color: 'rgba(213, 250, 226, 0.76)', letterSpacing: '0.07em' }}>
                SARVAM MODELS &amp; APIS USED BY MEMPA
              </span>
              <div className="lp-sarvam-models-grid">
                {SARVAM_STACK_MODELS.map((item) => (
                  <div key={item.model} className="lp-sarvam-model-item">
                    <code>{item.model}</code>
                    <span>{item.role}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 5. MINIMAL CLOSING CTA */}
        <section id="restraint" aria-labelledby="closing-heading" className="stitch-paper-grain">
          <div
            className="landing-container"
            style={{
              maxInlineSize: '680px',
              paddingBlock: '3.5rem',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.9rem',
            }}
          >
            <h2 id="closing-heading" className="landing-h2" style={{ fontSize: 'clamp(1.65rem, 2.8vw, 2.2rem)' }}>
              Read less noise. Finish what matters.
            </h2>
            <div style={{ paddingBlockStart: '0.35rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.55rem' }}>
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
                onClick={() => scrollToSignIn(true)}
              >
                <span>Have Username/Password?</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer style={{ borderBlockStart: '1px solid var(--border-hairline)', background: 'var(--bg-canvas, #fcf9f4)' }}>
        <div className="landing-header-inner" style={{ paddingBlock: '1.15rem', flexWrap: 'wrap' }}>
          <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.05rem', fontWeight: 600, color: 'var(--brand-forest)' }}>
            mempa
          </span>
          <span className="lp-sarvam-inline">
            <span>Powered by</span>
            <img
              src={SARVAM_WORDMARK_BLACK}
              alt="Sarvam AI"
              width={76}
              height={12}
              style={{ display: 'block', blockSize: '12px', inlineSize: 'auto' }}
            />
          </span>
        </div>
      </footer>
    </div>
  );
}
