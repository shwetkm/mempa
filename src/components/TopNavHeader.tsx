import { useEffect, useRef, useState } from 'react';
import { BookMarked, FileText, Globe, Moon, Plus, Settings, Sun } from 'lucide-react';
import type { AppTheme, Book, LanguagePreferences, NavTab } from '../types/mempa';
import type { ImportSourceTab } from './AddBookDialog';
import { ThoughtTrailLogo } from './BrandMarks';
import { deriveImplicitMultilingualContext } from '../lib/indicTypography';

type TopNavHeaderProps = {
  activeTab: NavTab;
  books: Book[];
  activeBook?: Book | null;
  languagePreferences?: LanguagePreferences;
  dueCount: number;
  appTheme: AppTheme;
  onSelectTab: (tab: NavTab) => void;
  onOpenAddBook: (mode: ImportSourceTab) => void;
  onToggleAppTheme: () => void;
  onOpenSettings: () => void;
};

const NAV_ITEMS: Array<{ id: Exclude<NavTab, 'reader'>; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'library', label: 'Library' },
  { id: 'assistant', label: 'Assistant' },
];

export function TopNavHeader({
  activeTab,
  books,
  activeBook,
  languagePreferences,
  dueCount,
  appTheme,
  onSelectTab,
  onOpenAddBook,
  onToggleAppTheme,
  onOpenSettings,
}: TopNavHeaderProps) {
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

  const langCtx = deriveImplicitMultilingualContext({
    languagePreferences,
    books,
    activeBook,
  });

  return (
    <header className="editorial-header">
      <div className="editorial-header-inner">
        {/* Brand Lockup — Stitch Direction A Thought Trail Logo */}
        <button
          type="button"
          className="editorial-brand-btn"
          onClick={() => onSelectTab('today')}
          aria-label="mempa home"
        >
          <ThoughtTrailLogo />
          <span className="editorial-brand-name">mempa</span>
        </button>

        {/* Primary 3-Destination Navigation */}
        <nav className="editorial-nav" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const isCurrent = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className="editorial-nav-link"
                aria-current={isCurrent ? 'page' : undefined}
                onClick={() => onSelectTab(item.id)}
              >
                {isCurrent && <span className="editorial-nav-dot" aria-hidden="true" />}
                <span>{item.label}</span>
                {item.id === 'assistant' && dueCount > 0 && !isCurrent && (
                  <span className="editorial-nav-due" title={`${dueCount} idea${dueCount === 1 ? '' : 's'} ready to revisit`}>
                    {dueCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Controls: Implicit Multilingual Indicator + Compact Add Chooser + Theme + Settings */}
        <div className="editorial-header-actions">
          <button
            type="button"
            className="editorial-lang-chip"
            onClick={onOpenSettings}
            title="Derived from your reading & explanation language preferences — click to adjust"
          >
            {langCtx.summaryText}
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
            aria-label={appTheme === 'daylight' ? 'Switch to Candlelight dark theme' : 'Switch to Daylight theme'}
            title={appTheme === 'daylight' ? 'Candlelight Night' : 'Daylight Paper'}
          >
            {appTheme === 'daylight' ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
          </button>

          <button
            type="button"
            className="editorial-icon-btn"
            onClick={onOpenSettings}
            aria-label="Settings and Memory"
            title="Settings & Memory"
          >
            <Settings size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
