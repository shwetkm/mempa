import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Brain,
  Calendar,
  Compass,
  FolderTree,
  Mic,
  ShieldCheck,
} from 'lucide-react';
import {
  loadGoogleIdentityScript,
  verifyGoogleCredential,
  type AuthUser,
} from '../lib/googleAuth';
import {
  MarginTickRuler,
  MempaBookmarkLogo,
  MempaPresenceRibbon,
} from './MempaCompanionVisuals';

type LandingPageViewProps = {
  googleClientId: string | null;
  configured: boolean;
  onSignedIn: (user: AuthUser) => void;
  onEnterLocalPreview: () => void;
};

const CAPABILITIES = [
  {
    icon: Mic,
    kicker: 'ALWAYS-ON VOICE · BARGE-IN',
    title: 'A voice companion you can interrupt naturally',
    body: 'Talk through what you are reading in English, हिन्दी, ಕನ್ನಡ, தமிழ், తెలుగు, বাংলা, or मराठी. Powered by Sarvam Saaras v4 streaming VAD, Sarvam 105B, and Bulbul — just start speaking anytime to interrupt.',
  },
  {
    icon: Calendar,
    kicker: 'REALISTIC COMMITMENTS',
    title: 'Accountability without guilt or pressure',
    body: 'As soon as you add a book, article, or PDF, Mempa helps you choose a realistic pace and target date — or save it quietly to Waiting. Missed a busy evening? Reschedule calmly in one tap or by voice.',
  },
  {
    icon: BookOpen,
    kicker: 'DISTRACTION-FREE READING',
    title: 'Reading that stays quiet and focused',
    body: 'Persistent reading position, a book-edge margin-tick progress ruler, bookmarks, and quick saved ideas. Mempa stays out of your way until you summon it.',
  },
  {
    icon: FolderTree,
    kicker: 'NESTED COLLECTIONS & 5 STATES',
    title: 'Organise by topic, track status separately',
    body: 'Create nested collections and subcollections (Psychology → Cognitive Psychology) while keeping Reading Now, Planned, Waiting, Completed, and Archived crystal clear.',
  },
  {
    icon: Brain,
    kicker: '5-CATEGORY MY MEMORY',
    title: 'Persistent memory with honest provenance',
    body: 'Learned, Personal, Connected, Evolving, and Applied memories — always distinguishing what you said from what Mempa observed, with timestamps, source links, and full edit/delete control.',
  },
  {
    icon: Compass,
    kicker: 'BACKLOG RESET',
    title: 'Let go of unread overload cleanly',
    body: 'Review your saved waiting list four items at a time: Read Now, Commit to Later, Keep in Background, or Archive and Let Go — reducing cognitive load instead of creating more tasks.',
  },
];

const USER_STORIES = [
  {
    persona: 'Ananya · Product Designer',
    challenge: 'Had 45+ saved essays, newsletters, and PDFs across open tabs',
    quote:
      '“Backlog Reset let me archive 28 old links without feeling guilty. Now whenever I save a new article, Mempa asks if I want a 15-minute slot this week or if it should wait quietly.”',
    outcome: 'Finishes 3 long-form essays every week instead of hoarding bookmarks.',
    tags: ['Backlog Reset', 'Post-Add Accountability', 'Nested Collections'],
  },
  {
    persona: 'Karthik · Engineering Lead',
    challenge: 'Started non-fiction books enthusiastically, then dropped off by chapter 3',
    quote:
      '“When late work evenings hit, Mempa checked in kindly and moved my target date by two days instead of breaking a streak. Talking out my reflections aloud helped the ideas actually stick.”',
    outcome: 'Finished 4 dense technical & strategy books and logged 11 Applied ideas.',
    tags: ['Always-On Voice', 'Missed-Session Check-In', 'Applied Memory'],
  },
  {
    persona: 'Meera · Graduate Researcher',
    challenge: 'Reads papers in English while thinking & reflecting across Kannada and Hindi',
    quote:
      '“I organise papers into nested subcollections, highlight key passages, and discuss them with Mempa in a natural mix of English and Kannada. Everything lands in My Memory with exact page provenance.”',
    outcome: 'Built a searchable, evidence-grounded archive of Evolving and Connected ideas.',
    tags: ['Multilingual Sarvam AI', 'Distraction-Free Reader', 'My Memory'],
  },
];

function GoogleLogoSvg() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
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
  const heroBtnRef = useRef<HTMLDivElement>(null);
  const footerBtnRef = useRef<HTMLDivElement>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [gsiReady, setGsiReady] = useState(false);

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
                    auto_select?: boolean;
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
          width: 260,
        };
        if (heroBtnRef.current) {
          heroBtnRef.current.innerHTML = '';
          g.accounts.id.renderButton(heroBtnRef.current, btnOptions);
        }
        if (footerBtnRef.current) {
          footerBtnRef.current.innerHTML = '';
          g.accounts.id.renderButton(footerBtnRef.current, btnOptions);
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

  const scrollToAuth = () => {
    document.getElementById('mempa-signin-box')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="landing-page-root">
      <a href="#landing-main" className="skip-to-main">
        Skip to main content
      </a>

      {/* Editorial Top Header */}
      <header className="landing-header">
        <div className="landing-header-inner">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem' }}>
            <MempaBookmarkLogo size={26} />
            <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', fontWeight: 600, color: 'var(--brand-forest)', letterSpacing: '-0.02em' }}>
              mempa
            </span>
          </div>

          <nav aria-label="Landing navigation" className="landing-nav-links">
            <a href="#capabilities">Capabilities</a>
            <a href="#how-it-works">How it works</a>
            <a href="#user-stories">User stories</a>
          </nav>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ borderRadius: '9999px', paddingInline: '1rem' }}
            onClick={scrollToAuth}
          >
            <GoogleLogoSvg />
            <span>Sign in with Google</span>
          </button>
        </div>
      </header>

      <main id="landing-main" className="landing-main">
        {/* 1. HERO SECTION */}
        <section className="landing-hero">
          <div className="landing-hero-copy">
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              MEMORY PERSONAL ASSISTANT · VOICE-FIRST READING COMPANION
            </span>
            <h1 className="landing-hero-h1">
              Less collecting.
              <br />
              More reading.
              <br />
              Better remembering.
            </h1>
            <p className="landing-hero-sub">
              Mempa is a calm, voice-first reading companion with persistent memory and gentle
              accountability. It remembers what you commit to, what you read, what you reflect on,
              and how your understanding evolves — without guilt or pressure.
            </p>

            {/* Sign-In Action Box */}
            <div id="mempa-signin-box" className="landing-auth-box">
              {configured && googleClientId ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', alignItems: 'flex-start' }}>
                  <div ref={heroBtnRef} aria-label="Sign in with Google" />
                  {!gsiReady && !authError && (
                    <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                      Loading Google Sign-In…
                    </span>
                  )}
                  {signingIn && (
                    <span style={{ fontSize: '0.82rem', color: 'var(--brand-forest)', fontWeight: 500 }}>
                      Verifying your Google account…
                    </span>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', alignItems: 'flex-start' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="landing-google-btn"
                      onClick={() =>
                        setAuthError(
                          'Live Google OAuth requires GOOGLE_CLIENT_ID in your server environment (.env / Vercel). You can preview the full Mempa app locally right now below.',
                        )
                      }
                    >
                      <GoogleLogoSvg />
                      <span>Sign in with Google</span>
                    </button>

                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ borderRadius: '9999px', padding: '0.62rem 1.25rem' }}
                      onClick={onEnterLocalPreview}
                    >
                      <span>Open Local Preview</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>
                  <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                    Set <code>GOOGLE_CLIENT_ID</code> in <code>.env</code> or Vercel to activate live Google OAuth sign-in.
                  </span>
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.5rem',
                    padding: '0.6rem 0.85rem',
                    borderRadius: '8px',
                    background: 'rgba(171, 53, 19, 0.08)',
                    border: '1px solid rgba(171, 53, 19, 0.25)',
                    color: 'var(--ink-primary)',
                    fontSize: '0.82rem',
                    maxInlineSize: '520px',
                  }}
                >
                  <AlertCircle size={15} style={{ color: 'var(--brand-coral)', flexShrink: 0, marginBlockStart: '2px' }} />
                  <span>{authError}</span>
                </div>
              )}
            </div>
          </div>

          {/* Right: Live Editorial Companion Preview Card */}
          <aside className="landing-hero-preview" aria-label="Mempa companion preview">
            <div className="landing-preview-stage">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                  <span className="mempa-dot-coral" aria-hidden="true" />
                  <span className="font-mono-sm" style={{ color: '#d5fae2', letterSpacing: '0.07em' }}>
                    MEMPA · WITH YOU TODAY
                  </span>
                </span>
                <span className="font-mono-sm" style={{ color: '#fd6f49' }}>ALWAYS-ON VOICE</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
                <MempaPresenceRibbon state="speaking" compact />
                <blockquote style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.16rem', lineHeight: 1.42, color: '#fcf9f4' }}>
                  “You planned to finish <em>Thinking, Fast and Slow</em> Chapter 1 by Friday. Shall we take 15 quiet minutes today?”
                </blockquote>
              </div>

              <div className="landing-preview-transcript">
                <div>
                  <strong className="font-mono-sm" style={{ color: '#fd6f49', marginInlineEnd: '0.4rem' }}>YOU ·</strong>
                  <span>Yesterday was hectic after work — can we start with 5 minutes?</span>
                </div>
                <div>
                  <strong className="font-mono-sm" style={{ color: '#d5fae2', marginInlineEnd: '0.4rem' }}>MEMPA ·</strong>
                  <span>Of course. I’ve eased today to a 5-minute start and moved your target by two days.</span>
                </div>
              </div>
            </div>

            <div className="landing-preview-card">
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>TODAY’S COMMITMENT · 15 MIN · EN / हिन्दी</span>
              <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '1.22rem', color: 'var(--ink-primary)' }}>
                Thinking, Fast and Slow
              </strong>
              <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                Daniel Kahneman · Chapter 1 · Persistent position &amp; bookmarks
              </span>
              <MarginTickRuler pct={64} label="64% · ~10 min left" />
            </div>
          </aside>
        </section>

        {/* 2. CAPABILITIES SECTION */}
        <section id="capabilities" className="landing-section">
          <div className="landing-section-head">
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              CAPABILITIES
            </span>
            <h2 className="landing-h2">Built for readers who want to finish and remember</h2>
            <p className="landing-lead">
              Not a content feed, not a generic chatbot, and not an audiobook app — Mempa focuses
              entirely on your own books, articles, PDFs, papers, and newsletters.
            </p>
          </div>

          <div className="landing-capabilities-grid">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <article key={cap.title} className="landing-cap-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <span className="landing-cap-icon" aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', letterSpacing: '0.06em' }}>
                      {cap.kicker}
                    </span>
                  </div>
                  <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.24rem', fontWeight: 600, color: 'var(--ink-primary)' }}>
                    {cap.title}
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: 1.58, color: 'var(--ink-secondary)' }}>
                    {cap.body}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        {/* 3. HOW IT WORKS */}
        <section id="how-it-works" className="landing-section">
          <div className="landing-section-head">
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              HOW IT WORKS
            </span>
            <h2 className="landing-h2">A calm daily rhythm in three steps</h2>
          </div>

          <div className="landing-steps-grid">
            <div className="landing-step-card">
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>01 · ADD &amp; COMMIT</span>
              <h3>Save a book, article, or PDF</h3>
              <p>
                Mempa immediately checks in by voice so you can set a realistic 10–30 minute rhythm
                — or park it quietly in Waiting with zero pressure.
              </p>
            </div>
            <div className="landing-step-card">
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>02 · READ &amp; REFLECT</span>
              <h3>Read distraction-free, talk naturally</h3>
              <p>
                Bookmark passages, capture thoughts, and speak with Mempa in your preferred Indian
                or English language — interrupting naturally anytime.
              </p>
            </div>
            <div className="landing-step-card">
              <span className="font-mono-sm" style={{ color: 'var(--brand-coral)' }}>03 · REMEMBER &amp; APPLY</span>
              <h3>Watch your memory compound</h3>
              <p>
                Review Learned, Personal, Connected, Evolving, and Applied ideas with full source
                provenance — and correct or delete anything Mempa remembers.
              </p>
            </div>
          </div>
        </section>

        {/* 4. USER STORIES */}
        <section id="user-stories" className="landing-section">
          <div className="landing-section-head">
            <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              USER STORIES
            </span>
            <h2 className="landing-h2">How real readers use Mempa every day</h2>
          </div>

          <div className="landing-stories-grid">
            {USER_STORIES.map((story) => (
              <article key={story.persona} className="landing-story-card">
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                  <strong style={{ fontSize: '0.94rem', color: 'var(--brand-forest)' }}>{story.persona}</strong>
                  <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{story.challenge}</span>
                </div>
                <blockquote style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.1rem', lineHeight: 1.5, color: 'var(--ink-primary)' }}>
                  {story.quote}
                </blockquote>
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-secondary)', paddingBlockStart: '0.5rem', borderBlockStart: '1px solid var(--border-hairline)' }}>
                  <strong style={{ color: 'var(--ink-primary)' }}>Outcome:</strong> {story.outcome}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                  {story.tags.map((t) => (
                    <span key={t} className="memory-cat-pill" style={{ fontSize: '0.72rem' }}>
                      {t}
                    </span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* 5. BOTTOM CONVERSION BAND */}
        <section className="landing-cta-band" aria-label="Get started with Mempa">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxInlineSize: '560px' }}>
            <span className="font-mono-sm" style={{ color: '#fd6f49', letterSpacing: '0.07em' }}>
              READY FOR CALMER READING?
            </span>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '1.85rem', fontWeight: 600, color: '#fcf9f4' }}>
              Start reading with a companion that remembers.
            </h2>
            <p style={{ margin: 0, fontSize: '0.9rem', color: '#d5fae2', lineHeight: 1.55 }}>
              Sign in with Google to keep your reading commitments, bookmarks, and memory safely tied to your account.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', alignItems: 'flex-start' }}>
            {configured && googleClientId ? (
              <div ref={footerBtnRef} />
            ) : (
              <button
                type="button"
                className="mempa-voice-primary-btn"
                onClick={onEnterLocalPreview}
              >
                <span>Open Mempa Locally</span>
                <ArrowRight size={15} />
              </button>
            )}
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', color: '#d5fae2' }}>
              <ShieldCheck size={14} /> No ads · Never fabricates progress · Correct or delete any memory
            </span>
          </div>
        </section>
      </main>
    </div>
  );
}
