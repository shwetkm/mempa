import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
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

const TRIAGE_ITEMS = [
  {
    meta: 'ARTICLE · SAVED 4 MONTHS AGO',
    title: 'Why Slow Thinking Beats Fast Summaries',
    sub: 'Aeon Essays · 14 min read · Psychology',
  },
  {
    meta: 'ESSAY · SAVED 2 MONTHS AGO',
    title: 'Urban Commons & Public Space',
    sub: 'Places Journal · 18 min read · Society',
  },
  {
    meta: 'PAPER · SAVED 6 MONTHS AGO',
    title: 'Attention & Deep Work in Practice',
    sub: 'MIT Sloan · 22 min read · Productivity',
  },
  {
    meta: 'BOOK · CHAPTER 4',
    title: 'The Dawn of Everything',
    sub: 'David Graeber · 25 min daily · History',
  },
];

type DemoMemoryKey = 'learned' | 'personal' | 'connected' | 'evolving' | 'applied';

const MEMORY_DEMO_DATA: Record<
  DemoMemoryKey,
  { tag: string; time: string; quote: string; a: string; b: string }
> = {
  learned: {
    tag: 'LEARNED · 1 SOURCE',
    time: 'YESTERDAY',
    quote:
      '“Early cities often alternated between centralised winter governance and egalitarian summer camps.”',
    a: 'The Dawn of Everything',
    b: 'Chapter 4 · p. 112',
  },
  personal: {
    tag: 'PERSONAL · SPOKEN NOTE',
    time: '2 DAYS AGO',
    quote:
      '“Maybe my own work week needs seasonal sprints too, instead of forcing the same pace all year.”',
    a: 'Voice Reflection',
    b: 'Evening Walk',
  },
  connected: {
    tag: 'CONNECTED · 2 SOURCES',
    time: '3 DAYS AGO',
    quote:
      '“Shared urban spaces thrive on informal trust—just like seasonal assemblies in early societies.”',
    a: 'Urban Commons',
    b: 'The Dawn of Everything',
  },
  evolving: {
    tag: 'EVOLVING · SHIFTED VIEW',
    time: 'LAST WEEK',
    quote:
      '“I used to think willpower built reading habits; now I see quiet rhythm and lower friction matter more.”',
    a: 'October Note',
    b: 'Today’s Session',
  },
  applied: {
    tag: 'APPLIED · TEAM PRACTICE',
    time: '5 DAYS AGO',
    quote:
      '“Tried a 15-minute quiet reading block before morning standup—two teammates joined by Friday.”',
    a: 'Weekly Retro',
    b: 'Design Team',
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
    text: '“You left a quick note on Urban Commons last night—shall we connect it to Chapter 4 before you start reading?”',
  },
  hi: {
    badge: 'ENGLISH · हिन्दी',
    bcp47: 'hi-IN',
    text: '“Kal raat aapne Urban Commons par ek note chhoda tha — shall we connect it to Chapter 4 before you start reading?”',
  },
  kn: {
    badge: 'ಕನ್ನಡ · ENGLISH',
    bcp47: 'kn-IN',
    text: '“ನಿನ್ನೆ ರಾತ್ರಿ Urban Commons ಬಗ್ಗೆ ಒಂದು note ಬರೆದಿದ್ರಿ — Chapter 4 ಓದುವ ಮೊದಲು ಅದನ್ನು ನೋಡೋಣವಾ?”',
  },
  ta: {
    badge: 'தமிழ் · ENGLISH',
    bcp47: 'ta-IN',
    text: '“நேற்று இரவு Urban Commons பற்றி ஒரு குறிப்பு எடுத்தீங்க — Chapter 4 தொடங்கும் முன் அதைப் பார்க்கலாமா?”',
  },
  te: {
    badge: 'తెలుగు · ENGLISH',
    bcp47: 'te-IN',
    text: '“నిన్న రాత్రి Urban Commons గురించి ఒక note రాశారు — Chapter 4 మొదలుపెట్టే ముందు దాన్ని చూద్దామా?”',
  },
  bn: {
    badge: 'বাংলা · ENGLISH',
    bcp47: 'bn-IN',
    text: '“গত রাতে Urban Commons নিয়ে একটা নোট রেখেছিলেন — Chapter 4 শুরু করার আগে সেটা একবার দেখবেন?”',
  },
  ml: {
    badge: 'മലയാളം · ENGLISH',
    bcp47: 'ml-IN',
    text: '“ഇന്നലെ രാത്രി Urban Commons-നെ കുറിച്ച് ഒരു note എഴുതിയിരുന്നു — Chapter 4 തുടങ്ങുന്നതിന് മുൻപ് അത് നോക്കാമോ?”',
  },
};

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
 * Faithful React implementation of Stitch `Mempa — Website` (`screens/website/MempaWebsite.html`)
 * from Primary Stitch project `projects/2305054258099708549`, with live Google Sign-In.
 */
export function LandingPageView({
  googleClientId,
  configured,
  onSignedIn,
  onEnterLocalPreview,
}: LandingPageViewProps) {
  const heroGsiRef = useRef<HTMLDivElement>(null);
  const closingGsiRef = useRef<HTMLDivElement>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [gsiReady, setGsiReady] = useState(false);
  const [signInHighlight, setSignInHighlight] = useState(false);
  const [signInPromptHint, setSignInPromptHint] = useState<string | null>(null);

  // 1. Hero Voice Companion Simulation State
  const [heroState, setHeroState] = useState<CompanionVoiceState>('listening');
  const [heroTag, setHeroTag] = useState('MEMPA · RECALLING LAST TUESDAY');
  const [heroQuote, setHeroQuote] = useState(
    '“You mentioned last week that rigid habits always break when travel starts. Chapter 4 has a calmer take on environment—want to talk through it after 10 minutes of reading?”',
  );
  const [heroMins, setHeroMins] = useState(18);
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
    'Tap any choice above to see Mempa clear the deck.',
  );

  // 3. Story 02 — Interactive Quiet Reader + Collapsible Library Tree
  const [readerMin, setReaderMin] = useState(18);
  const [readerDrawerOpen, setReaderDrawerOpen] = useState(true);
  const [libExpanded, setLibExpanded] = useState(true);

  // 4. Story 03 — Interactive Living Memory Thread
  const [memCat, setMemCat] = useState<DemoMemoryKey>('connected');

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
        // Autoplay or audio decode fallback -> Web Speech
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

  // Clean up simulation timers and audio on unmount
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

  const handleToggleHeroSim = () => {
    if (simRunning) {
      clearSimTimers();
      stopAllDemoAudio();
      setSimRunning(false);
      setHeroState('listening');
      setHeroTag('MEMPA · RECALLING LAST TUESDAY');
      setHeroQuote(
        '“You mentioned last week that rigid habits always break when travel starts. Chapter 4 has a calmer take on environment—want to talk through it after 10 minutes of reading?”',
      );
      setHeroMins(18);
      return;
    }

    clearSimTimers();
    stopAllDemoAudio();
    const runId = simRunIdRef.current;

    const replyText =
      'Yes! You noted that shared spaces rely on informal trust. I connected both sources in My Memory and marked 22 minutes today.';

    // Warm up Bulbul TTS audio immediately on user click so playback is instant at Speaking stage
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
    setHeroTag('YOU · SPEAKING');
    setHeroQuote(
      '“I just finished the section on seasonal rhythm—it reminds me of that Urban Commons essay.”',
    );
    setHeroMins(19);

    const t1 = window.setTimeout(() => {
      if (simRunIdRef.current !== runId) return;
      setHeroState('thinking');
      setHeroTag('MEMPA · LINKING NOTES');
      setHeroQuote('“Finding your Urban Commons note from 3 days ago…”');
      setHeroMins(20);
    }, 1500);

    const t2 = window.setTimeout(() => {
      if (simRunIdRef.current !== runId) return;
      setHeroState('speaking');
      setHeroTag('MEMPA · MEMORY LINKED');
      setHeroQuote(`“${replyText}”`);
      setHeroMins(22);
      void playDemoSpeech(replyText, 'en-IN', runId, () => {
        setSimRunning(false);
      });
    }, 2800);

    // Safety fallback timer in case audio never fires onended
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
          ? 'Let go cleanly — no guilt, one less tab weighing on you.'
          : `Marked as “${choice}”. Mempa will remember.`,
      );
      setTriageExiting(false);
    }, 220);
  };

  const applyHeroPreset = (st: CompanionVoiceState) => {
    clearSimTimers();
    stopAllDemoAudio();
    setSimRunning(false);
    setHeroState(st);
    if (st === 'listening') {
      setHeroTag('MEMPA · RECALLING LAST TUESDAY');
      setHeroQuote(
        '“You mentioned last week that rigid habits always break when travel starts. Chapter 4 has a calmer take on environment—want to talk through it after 10 minutes of reading?”',
      );
      setHeroMins(18);
    } else if (st === 'thinking') {
      setHeroTag('MEMPA · LINKING NOTES');
      setHeroQuote('“Finding your Urban Commons note from 3 days ago…”');
      setHeroMins(20);
    } else {
      setHeroTag('MEMPA · MEMORY LINKED');
      setHeroQuote(
        '“Yes! You noted that shared spaces rely on informal trust. I connected both sources in My Memory and marked 22 minutes today.”',
      );
      setHeroMins(22);
    }
  };

  const scrollToSection = (sectionId: string, e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSeeInMemory = () => {
    setMemCat('connected');
    scrollToSection('memory-system');
  };

  const scrollToSignIn = (hint?: string) => {
    const el = document.getElementById('mempa-signin-box');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setSignInPromptHint(hint || 'Sign in with Google to open your Mempa desk.');
    setSignInHighlight(true);
    window.setTimeout(() => setSignInHighlight(false), 1800);
  };

  const heroCaption =
    heroState === 'listening'
      ? 'LISTENING ATTENTIVELY · SPEAK NATURALLY'
      : heroState === 'thinking'
        ? 'CONNECTING TO YOUR READING MEMORY…'
        : 'MEMPA IS SPEAKING · INTERRUPT ANYTIME';
  const heroProgressX = Math.round((heroMins / 25) * 300);
  const readerProgressX = Math.round((readerMin / 25) * 360);
  const activeMem = MEMORY_DEMO_DATA[memCat];
  const activeLangQuote = SITE_LANG_QUOTES[siteLang];

  return (
    <div className="landing-page-root">
      <a href="#top" className="skip-to-main">
        Skip to main content
      </a>

      {/* Sticky Editorial Site Header (MempaWebsite.html) */}
      <header className="landing-header">
        <div className="landing-header-inner">
          <a href="#top" onClick={(e) => scrollToSection('top', e)} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem', textDecoration: 'none' }}>
            <MempaBookmarkLogo size={26} />
            <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', fontWeight: 600, color: 'var(--brand-forest)', letterSpacing: '-0.02em' }}>
              mempa
            </span>
          </a>

          <nav aria-label="Website" className="landing-nav-links">
            <a href="#highlights" onClick={(e) => scrollToSection('highlights', e)}>Highlights</a>
            <a href="#voice-companion" onClick={(e) => scrollToSection('voice-companion', e)}>Voice Companion</a>
            <a href="#memory-system" onClick={(e) => scrollToSection('memory-system', e)}>My Memory</a>
            <a href="#restraint" onClick={(e) => scrollToSection('restraint', e)}>Philosophy</a>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ borderRadius: '9999px', paddingInline: '1rem', background: 'var(--brand-coral)', borderColor: 'var(--brand-coral)' }}
              onClick={() => scrollToSignIn('Continue with Google below to open Mempa.')}
            >
              <GoogleLogoSvg />
              <span>Sign in with Google</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* 1. HERO SECTION (Paper-Grain + 12-Col Split) */}
        <section aria-labelledby="hero-heading" className="stitch-paper-grain" style={{ borderBlockEnd: '1px solid var(--border-hairline)' }}>
          <div className="landing-container" style={{ paddingBlock: '3rem 4rem' }}>
            <div className="landing-hero">
              {/* Left: Editorial Thesis */}
              <div className="landing-hero-copy">
                <div className="stitch-eyebrow-pill">
                  <span className="mempa-dot-coral" aria-hidden="true" />
                  <span className="font-mono-sm" style={{ color: 'var(--ink-secondary)', letterSpacing: '0.07em' }}>
                    FINISH WHAT YOU START · REMEMBER WHAT YOU READ
                  </span>
                </div>

                <h1 id="hero-heading" className="landing-hero-h1">
                  Stop hoarding links.{' '}
                  <em style={{ fontStyle: 'italic', fontWeight: 400, color: 'var(--brand-forest)' }}>
                    Finish
                  </em>{' '}
                  what you read. Remember it months later.
                </h1>

                <p className="landing-hero-sub">
                  Mempa is your always-on voice reading companion. It clears your unread backlog,
                  keeps your reading commitments realistic, and turns passive reading into ideas you
                  actually recall and apply.
                </p>

                {/* Google Sign-In Box */}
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
                          style={{ paddingInline: 0, fontSize: '0.82rem', color: 'var(--brand-coral)', fontWeight: 600 }}
                          onClick={() => {
                            setAuthError(null);
                            setDemoLoginOpen((v) => !v);
                          }}
                        >
                          <span>{demoLoginOpen ? 'Hide demo sign-in' : 'Sign in with demo account'}</span>
                          <ArrowRight size={14} />
                        </button>
                        {isLocalhostOrigin() && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ paddingInline: 0, fontSize: '0.82rem', color: 'var(--brand-forest)', fontWeight: 600 }}
                            onClick={onEnterLocalPreview}
                          >
                            <span>Testing on localhost? Continue without Google</span>
                            <ArrowRight size={14} />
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
                        <ArrowRight size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-soft"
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
                      <input
                        type="text"
                        value={demoUsername}
                        onChange={(e) => setDemoUsername(e.target.value)}
                        placeholder="Username"
                        aria-label="Demo username"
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
                      <input
                        type="password"
                        value={demoPassword}
                        onChange={(e) => setDemoPassword(e.target.value)}
                        placeholder="Password"
                        aria-label="Demo password"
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
                      <AlertCircle size={15} style={{ color: 'var(--brand-coral)', flexShrink: 0, marginBlockStart: '2px' }} />
                      <span>{authError}</span>
                    </div>
                  )}
                </div>

                <div className="stitch-impact-strip" aria-label="Direct impact on reading habits">
                  <div>
                    <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>01 · BACKLOG</span>
                    <strong>47 saved tabs → 1 calm read today</strong>
                  </div>
                  <div>
                    <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>02 · FOLLOW-THROUGH</span>
                    <strong>Dropped at Ch. 2 → Finished without guilt</strong>
                  </div>
                  <div>
                    <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>03 · RETENTION</span>
                    <strong>Forgotten in a week → Recalled &amp; applied</strong>
                  </div>
                </div>
              </div>

              {/* Right: Defining Forest-Ink Voice Companion Stage + Layered Marginalia Slip */}
              <div style={{ position: 'relative', paddingBlockEnd: '1.75rem' }}>
                <div className="stitch-forest-stage">
                  {/* Top Bar */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span className="mempa-dot-coral" aria-hidden="true" />
                      <span className="font-mono-sm" style={{ color: '#d5fae2', letterSpacing: '0.07em' }}>
                        MEMPA · VOICE COMPANION
                      </span>
                    </span>
                    <button
                      type="button"
                      className="stitch-sim-btn"
                      onClick={handleToggleHeroSim}
                    >
                      {simRunning ? <Square size={12} /> : <Play size={12} />}
                      <span>{simRunning ? 'Stop Demo' : 'Simulate Voice'}</span>
                    </button>
                  </div>

                  {/* State Switcher Pills */}
                  <div role="group" aria-label="Preview companion state" className="mempa-state-pills" style={{ alignSelf: 'flex-start' }}>
                    {(['listening', 'thinking', 'speaking'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        className={`mempa-state-pill ${heroState === st ? 'active' : ''}`}
                        onClick={() => applyHeroPreset(st)}
                      >
                        {st === 'listening' ? 'Listening' : st === 'thinking' ? 'Thinking' : 'Speaking'}
                      </button>
                    ))}
                  </div>

                  {/* Spoken-Ribbon + Subtle Listening Facial Feature */}
                  <div className="stitch-presence-well">
                    <MempaPresenceRibbon state={heroState} />
                    <span className="font-mono-sm" style={{ color: '#d5fae2', textAlign: 'center', letterSpacing: '0.05em' }}>
                      {heroCaption}
                    </span>
                  </div>

                  {/* Conversational Exchange */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                      <span className="font-mono-sm" style={{ color: '#fd6f49' }}>{heroTag}</span>
                      <span className="font-mono-sm" style={{ color: 'rgba(213,250,226,0.72)' }}>VOICE</span>
                    </div>
                    <blockquote style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.14rem', lineHeight: 1.42, color: '#fcf9f4' }}>
                      {heroQuote}
                    </blockquote>
                  </div>

                  {/* Margin-Tick Reading Progress Ruler */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', paddingBlockStart: '0.55rem', borderBlockStart: '1px solid rgba(213,250,226,0.16)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: '#d5fae2' }}>
                      <span>THE DAWN OF EVERYTHING</span>
                      <span>{heroMins} / 25 MIN TODAY</span>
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

                {/* Layered Marginalia Slip overlapping bottom edge */}
                <div className="stitch-marginalia-slip">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.12rem' }}>
                    <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase' }}>
                      YOUR SPOKEN NOTE · CONNECTED
                    </span>
                    <span style={{ fontSize: '0.84rem', color: 'var(--ink-primary)' }}>
                      “Environment beats willpower when energy is low.”
                    </span>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--brand-forest)', flexShrink: 0 }} onClick={handleSeeInMemory}>
                    See in Memory →
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. THREE USER STORIES: VISUAL STORYTELLING & INTERACTIVE PLAYGROUNDS */}
        <section id="highlights" aria-labelledby="highlights-heading" className="landing-container" style={{ paddingBlock: '4rem', borderBlockEnd: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: '4rem' }}>
          {/* Editorial Manifesto Header */}
          <div className="stitch-manifesto-grid">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                BEFORE &amp; AFTER MEMPA
              </span>
              <h2 id="highlights-heading" className="landing-h2" style={{ fontSize: 'clamp(1.65rem, 3vw, 2.35rem)' }}>
                Saving isn’t reading. Highlighting isn’t remembering. Mempa fixes both.
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: '0.94rem', color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
              Most reading apps help you save more. Mempa closes the loop — from unread backlog to
              finished chapters to ideas you actually use.
            </p>
          </div>

          {/* STORY 01 · LETTING GO (Text Left + Interactive Backlog Reset Playground Right) */}
          <article className="stitch-story-row">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', letterSpacing: '0.07em' }}>
                  HABIT SHIFT 01 · BREAK OVERLOAD
                </span>
                <span style={{ flex: 1, blockSize: '1px', background: 'var(--border-hairline)' }} aria-hidden="true" />
              </div>
              <h3 className="landing-h2">Cut a 47-item backlog down to what matters today.</h3>
              <p className="landing-lead">
                Every time you add a book, article, or PDF, Mempa asks if you’re truly committing to
                it now — or parks it in Waiting so your daily desk stays light and doable.
              </p>
              <div className="stitch-quote-callout">
                “You saved this six months ago during a busy sprint. Still want it on your desk, or
                shall we let it rest?”
              </div>
              <div>
                <button type="button" className="btn btn-ghost btn-sm" style={{ paddingInline: 0, color: 'var(--brand-forest)', fontWeight: 600 }} onClick={() => scrollToSignIn('Sign in with Google to run Backlog Reset on your library.')}>
                  Try Backlog Reset <ArrowRight size={14} />
                </button>
              </div>
            </div>

            {/* Interactive Backlog Reset Playground */}
            <div className="stitch-playground-box">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBlockEnd: '0.65rem', borderBlockEnd: '1px solid var(--border-hairline)' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                  <span className="mempa-dot-coral" aria-hidden="true" />
                  <span className="font-mono-sm" style={{ color: 'var(--brand-forest)' }}>
                    INTERACTIVE · BACKLOG RESET
                  </span>
                </span>
                <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>{savedTotal} SAVED</span>
              </div>

              <div className={`stitch-triage-card ${triageExiting ? 'exiting' : ''}`}>
                {triageIdx < TRIAGE_ITEMS.length ? (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                        <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>
                          {TRIAGE_ITEMS[triageIdx].meta}
                        </span>
                        <h4 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.22rem', fontWeight: 600 }}>
                          {TRIAGE_ITEMS[triageIdx].title}
                        </h4>
                        <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                          {TRIAGE_ITEMS[triageIdx].sub}
                        </span>
                      </div>
                      <span className="memory-cat-pill">{triageIdx + 1} / {TRIAGE_ITEMS.length}</span>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', paddingBlockStart: '0.65rem', borderBlockStart: '1px solid var(--border-hairline)' }}>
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
                    <span className="font-mono-sm" style={{ color: 'var(--brand-forest)' }}>GROUP CLEARED</span>
                    <h4 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.22rem', fontWeight: 600 }}>
                      Your reading desk feels light again.
                    </h4>
                    <span style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                      4 items triaged without guilt. Ready for a calm session.
                    </span>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                <span>{triageFeedback}</span>
                {triageIdx >= TRIAGE_ITEMS.length && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ color: 'var(--brand-forest)' }}
                    onClick={() => {
                      setTriageIdx(0);
                      setSavedTotal(47);
                      setTriageFeedback('Tap any choice above to see Mempa clear the deck.');
                    }}
                  >
                    Replay 4 items ↺
                  </button>
                )}
              </div>
            </div>
          </article>

          {/* STORY 02 · QUIET FOCUS (Interactive Quiet Reader Left + Text Right) */}
          <article className="stitch-story-row reverse">
            {/* Interactive Quiet Reader + Overlapping Library Collection Peek */}
            <div style={{ position: 'relative', paddingBlockEnd: '2rem' }}>
              <div className="stitch-triage-card" style={{ gap: '0.9rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBlockEnd: '0.55rem', borderBlockEnd: '1px solid var(--border-hairline)' }}>
                  <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>INTERACTIVE · QUIET READER</span>
                  <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>{readerMin} / 25 MIN TODAY</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <h4 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.22rem', fontWeight: 600 }}>
                    The Dawn of Everything
                  </h4>
                  <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.02rem', color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                    “If we want to understand how human societies organised themselves before states,
                    we have to look at seasonal rhythm rather than permanent hierarchy…”
                  </p>
                </div>

                {/* Interactive Margin-Tick Progress Ruler */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <svg viewBox="0 0 360 14" style={{ inlineSize: '100%', blockSize: '14px', overflow: 'visible' }} aria-hidden="true">
                    <line x1="0" y1="7" x2="360" y2="7" stroke="#C1C8C2" strokeWidth="1" />
                    <line x1="0" y1="7" x2={readerProgressX} y2="7" stroke="#032517" strokeWidth="2" />
                    <line x1="0" y1="3" x2="0" y2="11" stroke="#032517" strokeWidth="1" />
                    <line x1="180" y1="4" x2="180" y2="10" stroke="#032517" strokeWidth="1" />
                    <line x1="360" y1="3" x2="360" y2="11" stroke="#C1C8C2" strokeWidth="1" />
                    <circle cx={readerProgressX} cy="7" r="4.5" fill="#E05A36" />
                  </svg>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div style={{ display: 'inline-flex', gap: '0.25rem' }} role="group" aria-label="Jump reading time">
                      {[5, 12, 18, 25].map((m) => (
                        <button
                          key={m}
                          type="button"
                          className={`btn btn-sm ${readerMin === m ? 'btn-soft' : 'btn-ghost'}`}
                          style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', padding: '0.15rem 0.45rem' }}
                          onClick={() => setReaderMin(m)}
                        >
                          {m}m
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ borderRadius: '9999px', background: 'var(--brand-coral)', color: '#fff', borderColor: 'var(--brand-coral)' }}
                      onClick={() => setReaderDrawerOpen((v) => !v)}
                    >
                      {readerDrawerOpen ? 'Hide Mempa' : 'Talk to Mempa'}
                    </button>
                  </div>
                </div>

                {readerDrawerOpen && (
                  <div style={{ background: '#032517', color: '#fcf9f4', borderRadius: '8px', padding: '0.85rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', flex: 1, minInlineSize: '200px' }}>
                      <MempaPresenceRibbon state="speaking" compact />
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem' }}>
                        <span className="font-mono-sm" style={{ color: '#fd6f49' }}>MEMPA · SUMMONED</span>
                        <span style={{ fontSize: '0.84rem' }}>
                          {readerMin >= 25
                            ? '“25 minutes complete! Want to capture one spoken reflection before closing?”'
                            : '“Want to save that seasonal-rhythm point as a Personal note?”'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Overlapping Library Collection Peek */}
              <div className="stitch-lib-peek">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>LIBRARY · COLLECTIONS</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: '0.72rem', padding: '0.1rem 0.3rem', color: 'var(--brand-forest)' }}
                    onClick={() => setLibExpanded((v) => !v)}
                  >
                    {libExpanded ? 'Collapse' : 'Expand'}
                  </button>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 600, color: 'var(--brand-forest)' }}>
                  <span>Psychology</span>
                  <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>12</span>
                </div>
                {libExpanded && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.18rem', paddingInlineStart: '0.65rem', fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>↳ Behavioural Psychology</span>
                      <span className="font-mono-sm">5</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>↳ Cognitive Psychology</span>
                      <span className="font-mono-sm">4</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', letterSpacing: '0.07em' }}>
                  HABIT SHIFT 02 · STAY CONSISTENT
                </span>
                <span style={{ flex: 1, blockSize: '1px', background: 'var(--border-hairline)' }} aria-hidden="true" />
              </div>
              <h3 className="landing-h2">15 quiet minutes. One spoken thought before you close.</h3>
              <p className="landing-lead">
                No noisy feeds or broken-streak shame. Open right where you left off, read
                distraction-free, and talk out what stood out — interrupting Mempa naturally anytime.
              </p>
              <div>
                <button type="button" className="btn btn-ghost btn-sm" style={{ paddingInline: 0, color: 'var(--brand-forest)', fontWeight: 600 }} onClick={() => scrollToSignIn('Sign in with Google to open the distraction-free Reader.')}>
                  Open Reader <ArrowRight size={14} />
                </button>
              </div>
            </div>
          </article>

          {/* STORY 03 · LIVING MEMORY */}
          <article id="memory-system" className="stitch-story-row">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', letterSpacing: '0.07em' }}>
                  HABIT SHIFT 03 · ACTUALLY REMEMBER
                </span>
                <span style={{ flex: 1, blockSize: '1px', background: 'var(--border-hairline)' }} aria-hidden="true" />
              </div>
              <h3 className="landing-h2">Turn fleeting highlights into ideas you recall and apply.</h3>
              <p className="landing-lead">
                When a busy week hits, Mempa reschedules calmly so you never quit — and organises
                what you’ve Learned, Connected, Evolved, and Applied with exact source provenance.
              </p>

              <div className="stitch-playground-box" style={{ gap: '0.45rem' }}>
                <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>VOICE CHECK-IN · THURSDAY</span>
                <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--ink-primary)', lineHeight: 1.5 }}>
                  “You wanted to finish Chapter 4 before Friday. Today’s been packed—shall we do a
                  calm 10-minute session tonight instead?”
                </p>
              </div>
            </div>

            {/* Interactive My Memory Marginalia Thread */}
            <div className="stitch-triage-card" style={{ gap: '0.95rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingBlockEnd: '0.55rem', borderBlockEnd: '1px solid var(--border-hairline)' }}>
                <span className="font-mono-sm" style={{ color: 'var(--brand-forest)' }}>
                  INTERACTIVE · MY MEMORY THREAD
                </span>
                <button type="button" className="btn btn-ghost btn-sm" style={{ fontSize: '0.76rem', color: 'var(--brand-forest)', padding: 0 }} onClick={() => scrollToSignIn('Sign in with Google to open your My Memory vault.')}>
                  Explore My Memory →
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }} role="group" aria-label="Filter memory category">
                {(['learned', 'personal', 'connected', 'evolving', 'applied'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`commitment-chip ${memCat === cat ? 'selected' : ''}`}
                    style={{ padding: '0.28rem 0.72rem', fontSize: '0.78rem' }}
                    onClick={() => setMemCat(cat)}
                  >
                    {cat.charAt(0).toUpperCase() + cat.slice(1)}
                  </button>
                ))}
              </div>

              <div style={{ borderInlineStart: '2px solid var(--coral-accent)', paddingInlineStart: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>{activeMem.tag}</span>
                  <span className="font-mono-sm" style={{ color: 'var(--ink-muted)' }}>{activeMem.time}</span>
                </div>
                <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.14rem', lineHeight: 1.48, color: 'var(--ink-primary)' }}>
                  {activeMem.quote}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                  <span className="memory-cat-pill">{activeMem.a}</span>
                  <svg viewBox="0 0 44 12" style={{ inlineSize: '40px', blockSize: '12px' }} aria-hidden="true">
                    <path d="M2 6 Q22 1 42 6" fill="none" stroke="#E05A36" strokeWidth="1.5" strokeDasharray="4 3" />
                  </svg>
                  <span className="memory-cat-pill">{activeMem.b}</span>
                </div>
              </div>
            </div>
          </article>
        </section>

        {/* 3. VOICE-FIRST & MULTILINGUAL COMPANION SHOWCASE (7 LANGUAGES) */}
        <section id="voice-companion" aria-labelledby="voice-heading" className="landing-container" style={{ paddingBlock: '3.5rem', borderBlockEnd: '1px solid var(--border-hairline)' }}>
          <div className="stitch-multilingual-band">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <span className="font-mono-sm" style={{ color: '#fd6f49', letterSpacing: '0.07em' }}>
                TALK TO MEMPA · 7 LANGUAGES
              </span>
              <h2 id="voice-heading" style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 'clamp(1.6rem, 2.6vw, 2.1rem)', fontWeight: 600, color: '#fcf9f4', lineHeight: 1.2 }}>
                Speak naturally. Interrupt anytime. Switch to typing in a quiet room.
              </h2>
              <p style={{ margin: 0, fontSize: '0.94rem', color: '#d5fae2', lineHeight: 1.58 }}>
                Talk in English or code-mix across Hindi, Kannada, Tamil, Telugu, Bengali, and
                Malayalam. Mempa remembers what you said and cites your own words.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }} role="group" aria-label="Sample companion languages">
                {SITE_LANG_CHIPS.map((c) => (
                  <button
                    key={c.key}
                    type="button"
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
                <span className="font-mono-sm" style={{ color: '#fd6f49' }}>MEMPA · LIVE TRANSCRIPT</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem' }}>
                  <span className="font-mono-sm" style={{ color: '#d5fae2' }}>{activeLangQuote.badge}</span>
                  <button
                    type="button"
                    className="stitch-sim-btn"
                    style={{ padding: '0.24rem 0.65rem', fontSize: '0.74rem' }}
                    onClick={handlePlayLangSample}
                  >
                    {langAudioPlaying ? <Square size={11} /> : <Volume2 size={12} />}
                    <span>{langAudioPlaying ? 'Stop' : 'Listen'}</span>
                  </button>
                </div>
              </div>
              <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.16rem', lineHeight: 1.5, color: '#fcf9f4' }}>
                {activeLangQuote.text}
              </p>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', paddingBlockStart: '0.55rem', borderBlockStart: '1px solid rgba(213,250,226,0.18)' }}>
                <span className="font-mono-sm" style={{ color: '#d5fae2' }}>REMEMBERS PROMISES · CITES SOURCES</span>
                <button type="button" className="btn btn-ghost btn-sm" style={{ color: '#fd6f49', padding: 0 }} onClick={() => scrollToSignIn('Sign in with Google to start talking with Mempa.')}>
                  Open Talk to Mempa →
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 4. EDITORIAL COLOPHON & CALM PRIMARY CTA */}
        <section id="restraint" aria-labelledby="closing-heading" className="stitch-paper-grain">
          <div className="landing-container" style={{ maxInlineSize: '780px', paddingBlock: '4rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', letterSpacing: '0.07em' }}>
              ONE HABIT SHIFT · ZERO GUILT
            </span>
            <h2 id="closing-heading" className="landing-h2" style={{ fontSize: 'clamp(1.75rem, 3vw, 2.35rem)' }}>
              Read less noise. Finish what matters. Keep the ideas.
            </h2>
            <p className="landing-lead" style={{ maxInlineSize: '560px' }}>
              Sign in with Google to turn your reading list into a calm, consistent daily habit —
              backed by an always-on voice companion that remembers.
            </p>
            <div style={{ paddingBlockStart: '0.35rem' }}>
              {configured && googleClientId ? (
                <div ref={closingGsiRef} />
              ) : (
                <button type="button" className="btn btn-primary" onClick={onEnterLocalPreview}>
                  <span>Open Today’s Desk</span>
                  <ArrowRight size={15} />
                </button>
              )}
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
              Conversational reading companion
            </span>
          </div>
          <nav aria-label="Footer" style={{ display: 'flex', flexWrap: 'wrap', gap: '1.1rem', fontSize: '0.84rem' }}>
            <a href="#highlights" onClick={(e) => scrollToSection('highlights', e)} style={{ color: 'var(--ink-secondary)', textDecoration: 'none' }}>Highlights</a>
            <a href="#voice-companion" onClick={(e) => scrollToSection('voice-companion', e)} style={{ color: 'var(--ink-secondary)', textDecoration: 'none' }}>Voice Companion</a>
            <a href="#memory-system" onClick={(e) => scrollToSection('memory-system', e)} style={{ color: 'var(--ink-secondary)', textDecoration: 'none' }}>My Memory</a>
            <a href="#restraint" onClick={(e) => scrollToSection('restraint', e)} style={{ color: 'var(--ink-secondary)', textDecoration: 'none' }}>Philosophy</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
