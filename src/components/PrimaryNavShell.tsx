import { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  BookMarked,
  Brain,
  CalendarDays,
  FileText,
  Globe,
  Library,
  LogOut,
  MessageCircle,
  Moon,
  Plus,
  Settings,
  Sun,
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
  onSignOut?: () => void;
};

const DESKTOP_NAV: Array<{
  id: 'today' | 'library' | 'memory' | 'talk';
  label: string;
  mobileLabel: string;
  icon: typeof CalendarDays;
}> = [
  { id: 'today', label: 'Today', mobileLabel: 'Today', icon: CalendarDays },
  { id: 'library', label: 'Library', mobileLabel: 'Library', icon: Library },
  { id: 'memory', label: 'My Memory', mobileLabel: 'Memory', icon: Brain },
  { id: 'talk', label: 'Talk to Mempa', mobileLabel: 'Talk', icon: MessageCircle },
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
  onSignOut,
}: PrimaryNavShellProps) {
  const [addChooserOpen, setAddChooserOpen] = useState(false);
  const addChooserRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!addChooserOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (addChooserRef.current && !addChooserRef.current.contains(e.target as Node)) {
        setAddChooserOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddChooserOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [addChooserOpen]);

  const activeLang: SupportedLanguageCode =
    languagePreferences?.preferredExplanationLanguage || 'en-IN';

  const normalizedTab =
    activeTab === 'assistant' ? 'talk' : activeTab;

  return (
    <>
      <header className="primary-editorial-header">
        <div className="primary-editorial-header-inner">
          {/* Brand Identity */}
          <button
            type="button"
            className="primary-brand-btn"
            onClick={() => onSelectTab('today')}
            aria-label="mempa home"
          >
            <MempaBookmarkLogo size={26} />
            <span className="primary-brand-wordmark">mempa</span>
          </button>

          {/* Primary 4-Destination Navigation (Desktop) */}
          <nav className="primary-desktop-nav" aria-label="Primary">
            {DESKTOP_NAV.map((item) => {
              const isCurrent = normalizedTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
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

          {/* Right Global Controls: Language Selector, Coral Talk to Mempa Pill, Add, Theme, Settings */}
          <div className="primary-header-actions">
            <label className="sr-only" htmlFor="mempa-global-lang">
              Reading and companion language
            </label>
            <select
              id="mempa-global-lang"
              className="primary-lang-select"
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

            <button
              type="button"
              className="primary-talk-pill"
              onClick={() => onSelectTab('talk')}
            >
              <AudioLines size={14} aria-hidden="true" />
              <span>Talk to Mempa</span>
            </button>

            <div ref={addChooserRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                aria-expanded={addChooserOpen}
                aria-haspopup="menu"
                onClick={() => setAddChooserOpen((v) => !v)}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add</span>
              </button>

              {addChooserOpen && (
                <div className="add-chooser-popover" role="menu" aria-label="Add content options">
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
                      <div className="add-chooser-title">Add a book</div>
                      <div className="add-chooser-desc">Physical book, Kindle notes, or EPUB</div>
                    </div>
                  </button>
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
                      <div className="add-chooser-desc">Web article, newsletter, or essay URL</div>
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
                      <div className="add-chooser-title">Upload a file</div>
                      <div className="add-chooser-desc">PDF, research paper, scanned page, or text</div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className="editorial-icon-btn"
              onClick={onToggleAppTheme}
              aria-label={appTheme === 'daylight' ? 'Switch to dark theme' : 'Switch to light paper theme'}
              title={appTheme === 'daylight' ? 'Dark theme' : 'Ivory paper'}
            >
              {appTheme === 'daylight' ? <Moon size={16} /> : <Sun size={16} />}
            </button>

            <button
              type="button"
              className="editorial-icon-btn"
              onClick={onOpenSettings}
              aria-label="Settings and preferences"
              title="Settings"
            >
              <Settings size={16} />
            </button>

            {authUser && onSignOut && (
              <button
                type="button"
                className="editorial-user-pill"
                onClick={onSignOut}
                title={`Signed in as ${authUser.name} (${authUser.email}) — click to sign out`}
                aria-label={`Sign out ${authUser.name}`}
              >
                {authUser.picture ? (
                  <img
                    src={authUser.picture}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="editorial-user-avatar"
                  />
                ) : (
                  <span className="editorial-user-initial" aria-hidden="true">
                    {(authUser.name || 'R').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <LogOut size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Fixed 4-Tab Bottom Navigation Bar (Stitch Primary: Today / Library / Memory / Talk) */}
      <nav className="primary-mobile-bottom-nav" aria-label="Mobile navigation">
        {DESKTOP_NAV.map((item) => {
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
              <span>{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
