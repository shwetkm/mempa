import { useEffect, useRef, useState } from 'react';
import {
  BookMarked,
  Brain,
  CalendarDays,
  Compass,
  FileText,
  Globe,
  Library,
  LogOut,
  Moon,
  Plus,
  RotateCcw,
  Settings,
  Sun,
  User,
} from 'lucide-react';
import type {
  AppTheme,
  LanguagePreferences,
  NavTab,
  SupportedLanguageCode,
} from '../types/mempa';
import type { AuthUser } from '../lib/googleAuth';
import type { ImportSourceTab } from './AddBookDialog';
import { MempaBookmarkLogo } from './MempaCompanionVisuals';

type PrimaryNavShellProps = {
  activeTab: NavTab;
  languagePreferences?: LanguagePreferences;
  dueCount: number;
  appTheme: AppTheme;
  authUser?: AuthUser | null;
  onSelectTab: (tab: NavTab) => void;
  onChangePreferredLanguage: (code: SupportedLanguageCode) => void;
  onOpenAddBook: (mode: ImportSourceTab) => void;
  onToggleAppTheme: () => void;
  onOpenSettings: () => void;
  onOpenQuickTour?: () => void;
  onResetDemo?: () => void;
  onSignOut?: () => void;
};

const CORE_DESKTOP_NAV: Array<{
  id: 'today' | 'library' | 'memory';
  label: string;
  icon: typeof CalendarDays;
}> = [
  { id: 'today', label: 'Today', icon: CalendarDays },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'memory', label: 'Memory', icon: Brain },
];

const MOBILE_NAV: Array<{
  id: 'today' | 'library' | 'memory';
  label: string;
  icon: typeof CalendarDays;
}> = [
  { id: 'today', label: 'Today', icon: CalendarDays },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'memory', label: 'Memory', icon: Brain },
];

const COMPANION_LANGUAGES: Array<{ code: SupportedLanguageCode; label: string }> = [
  { code: 'en-IN', label: 'English' },
  { code: 'hi-IN', label: 'English · हिन्दी' },
  { code: 'kn-IN', label: 'ಕನ್ನಡ · English' },
  { code: 'ta-IN', label: 'தமிழ் · English' },
  { code: 'te-IN', label: 'తెలుగు · English' },
  { code: 'bn-IN', label: 'বাংলা · English' },
  { code: 'mr-IN', label: 'मराठी · English' },
];

export function PrimaryNavShell({
  activeTab,
  languagePreferences,
  dueCount,
  appTheme,
  authUser = null,
  onSelectTab,
  onChangePreferredLanguage,
  onOpenAddBook,
  onToggleAppTheme,
  onOpenSettings,
  onOpenQuickTour,
  onResetDemo,
  onSignOut,
}: PrimaryNavShellProps) {
  const [addChooserOpen, setAddChooserOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const addChooserRef = useRef<HTMLDivElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!addChooserOpen && !accountMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (addChooserRef.current && !addChooserRef.current.contains(e.target as Node)) {
        setAddChooserOpen(false);
      }
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAddChooserOpen(false);
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [addChooserOpen, accountMenuOpen]);

  const activeLang: SupportedLanguageCode =
    languagePreferences?.preferredExplanationLanguage || 'en-IN';
  const normalizedTab = activeTab === 'assistant' ? 'talk' : activeTab;

  return (
    <>
      <header className="primary-editorial-header">
        <div className="primary-editorial-header-inner">
          {/* Brand */}
          <button
            type="button"
            className="primary-brand-btn"
            onClick={() => onSelectTab('today')}
            aria-label="mempa home"
          >
            <MempaBookmarkLogo size={25} />
            <span className="primary-brand-wordmark">mempa</span>
          </button>

          {/* 3 Clean Primary Tabs (Desktop) */}
          <nav className="primary-desktop-nav" aria-label="Primary">
            {CORE_DESKTOP_NAV.map((item) => {
              const isCurrent = normalizedTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-tour={`nav-${item.id}`}
                  className={`primary-nav-item ${isCurrent ? 'active' : ''}`}
                  aria-current={isCurrent ? 'page' : undefined}
                  onClick={() => onSelectTab(item.id)}
                >
                  <span>{item.label}</span>
                  {item.id === 'memory' && dueCount > 0 && !isCurrent && (
                    <span className="primary-nav-badge" title={`${dueCount} ready to recall`}>
                      {dueCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Quick Tour + Add + Compact Account/Preferences Menu */}
          <div className="primary-header-actions">
            {onOpenQuickTour && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onOpenQuickTour}
                title="Take a 60-second Quick Tour of Mempa"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 500 }}
              >
                <Compass size={14} aria-hidden="true" />
                <span>Quick Tour</span>
              </button>
            )}
            <div ref={addChooserRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                aria-expanded={addChooserOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setAccountMenuOpen(false);
                  setAddChooserOpen((v) => !v);
                }}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add</span>
              </button>

              {addChooserOpen && (
                <div className="add-chooser-popover" role="menu" aria-label="Add reading material">
                  <button
                    type="button"
                    role="menuitem"
                    className="add-chooser-item"
                    onClick={() => {
                      setAddChooserOpen(false);
                      onOpenAddBook('url');
                    }}
                  >
                    <Globe size={15} color="var(--brand-forest)" aria-hidden="true" />
                    <div>
                      <div className="add-chooser-title">Paste a link</div>
                      <div className="add-chooser-desc">Article, newsletter, or essay</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="add-chooser-item"
                    onClick={() => {
                      setAddChooserOpen(false);
                      onOpenAddBook('pdf');
                    }}
                  >
                    <FileText size={15} color="var(--brand-forest)" aria-hidden="true" />
                    <div>
                      <div className="add-chooser-title">Upload PDF or file</div>
                      <div className="add-chooser-desc">Paper, ebook, or scanned page</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="add-chooser-item"
                    onClick={() => {
                      setAddChooserOpen(false);
                      onOpenAddBook('physical');
                    }}
                  >
                    <BookMarked size={15} color="var(--brand-forest)" aria-hidden="true" />
                    <div>
                      <div className="add-chooser-title">Track a book</div>
                      <div className="add-chooser-desc">Physical book or Kindle notes</div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* Single Calm Account & Preferences Menu (folds Language, Theme, Settings, Sign Out) */}
            <div ref={accountMenuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className="editorial-user-pill"
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                aria-label="Account and preferences"
                onClick={() => {
                  setAddChooserOpen(false);
                  setAccountMenuOpen((v) => !v);
                }}
              >
                {authUser?.picture ? (
                  <img
                    src={authUser.picture}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="editorial-user-avatar"
                  />
                ) : authUser?.name ? (
                  <span className="editorial-user-initial" aria-hidden="true">
                    {authUser.name.slice(0, 1).toUpperCase()}
                  </span>
                ) : (
                  <User size={15} aria-hidden="true" />
                )}
              </button>

              {accountMenuOpen && (
                <div
                  className="add-chooser-popover"
                  role="menu"
                  aria-label="Preferences and account"
                  style={{ minInlineSize: '230px', padding: '0.55rem' }}
                >
                  {authUser && (
                    <div
                      style={{
                        padding: '0.35rem 0.5rem 0.55rem',
                        borderBlockEnd: '1px solid var(--border-hairline)',
                        marginBlockEnd: '0.35rem',
                      }}
                    >
                      <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--ink-primary)' }}>
                        {authUser.name}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
                        {authUser.email}
                      </div>
                    </div>
                  )}

                  <div style={{ padding: '0.25rem 0.45rem 0.45rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <label
                      htmlFor="mempa-global-lang"
                      style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--ink-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                    >
                      Voice &amp; reading language
                    </label>
                    <select
                      id="mempa-global-lang"
                      className="primary-lang-select"
                      style={{ inlineSize: '100%' }}
                      value={activeLang}
                      onChange={(e) =>
                        onChangePreferredLanguage(e.target.value as SupportedLanguageCode)
                      }
                    >
                      {COMPANION_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    className="add-chooser-item"
                    style={{ padding: '0.45rem 0.5rem' }}
                    onClick={() => {
                      onToggleAppTheme();
                    }}
                  >
                    {appTheme === 'daylight' ? <Moon size={14} /> : <Sun size={14} />}
                    <span style={{ fontSize: '0.83rem' }}>
                      {appTheme === 'daylight' ? 'Switch to dark theme' : 'Switch to light paper'}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    className="add-chooser-item"
                    style={{ padding: '0.45rem 0.5rem' }}
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onOpenSettings();
                    }}
                  >
                    <Settings size={14} />
                    <span style={{ fontSize: '0.83rem' }}>Settings &amp; data</span>
                  </button>

                  {authUser?.provider === 'demo' && onResetDemo && (
                    <button
                      type="button"
                      role="menuitem"
                      className="add-chooser-item"
                      style={{ padding: '0.45rem 0.5rem', color: 'var(--brand-forest)' }}
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onResetDemo();
                      }}
                    >
                      <RotateCcw size={14} />
                      <span style={{ fontSize: '0.83rem', fontWeight: 500 }}>Reset Sarvam demo</span>
                    </button>
                  )}

                  {authUser && onSignOut && (
                    <>
                      <div style={{ borderBlockStart: '1px solid var(--border-hairline)', marginBlock: '0.3rem' }} />
                      <button
                        type="button"
                        role="menuitem"
                        className="add-chooser-item"
                        style={{ padding: '0.45rem 0.5rem', color: 'var(--brand-coral)' }}
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onSignOut();
                        }}
                      >
                        <LogOut size={14} />
                        <span style={{ fontSize: '0.83rem', fontWeight: 500 }}>Sign out</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Fixed 4-Tab Bottom Navigation Bar */}
      <nav className="primary-mobile-bottom-nav" aria-label="Mobile navigation">
        {MOBILE_NAV.map((item) => {
          const Icon = item.icon;
          const isCurrent = normalizedTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`primary-mobile-nav-btn ${isCurrent ? 'active' : ''}`}
              aria-current={isCurrent ? 'page' : undefined}
              onClick={() => onSelectTab(item.id)}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
