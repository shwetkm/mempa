import { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Download,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type {
  AccountabilityCheckInRecord,
  Book,
  CoachPreferences,
  Collection,
  DailyLogEntry,
  DerivedInsight,
  LanguagePreferences,
  LivingThemeSynthesis,
  PersonalMemoryFacet,
  ReadingCommitment,
  ReadingGoal,
  ReadingSessionRecord,
  RecallSession,
  StructuredMemoryItem,
  UserMemory,
} from '../types/mempa';
import {
  buildPersonalizationProfile,
  type ObservedReadingPattern,
  type PersonalMemoryEntry,
} from '../lib/personalizationMemory';
import { collectUnifiedStructuredMemories } from '../lib/memoryEngine';
import { buildLivingThemes, exportMemoryAsMarkdown } from '../lib/memoryThemes';
import { formatTimestamp } from '../lib/srs';

type MyMemoryViewProps = {
  books: Book[];
  collections: Collection[];
  recalls: RecallSession[];
  goal: ReadingGoal;
  dailyLog?: Record<string, DailyLogEntry>;
  readingSessions?: ReadingSessionRecord[];
  readingCommitments?: ReadingCommitment[];
  accountabilityCheckIns?: AccountabilityCheckInRecord[];
  coachPreferences?: CoachPreferences;
  languagePreferences?: LanguagePreferences;
  userMemories: UserMemory[];
  structuredMemories: StructuredMemoryItem[];
  derivedInsights: DerivedInsight[];
  livingThemeSyntheses?: Record<string, LivingThemeSynthesis>;
  refreshingPersonalization?: boolean;
  onRefreshPersonalization?: () => void;
  onAskMempaPrioritize?: (prompt: string) => void;
  onOpenSettings?: () => void;
  onAddMemory: (item: Omit<StructuredMemoryItem, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onUpdateMemory: (
    memoryId: string,
    patch: Partial<
      Pick<
        StructuredMemoryItem,
        'content' | 'category' | 'userConfirmed' | 'userCorrected' | 'epistemicStage'
      >
    >,
  ) => void;
  onDeleteMemory: (memoryId: string) => void;
  onDeleteUserMemory?: (memoryId: string) => void;
  onOpenBook: (bookId: string) => void;
};

const LANG_DISPLAY: Record<string, string> = {
  'en-IN': 'English',
  'hi-IN': 'English · हिन्दी',
  'kn-IN': 'ಕನ್ನಡ · English',
  'ta-IN': 'தமிழ் · English',
  'te-IN': 'తెలుగు · English',
  'bn-IN': 'বাংলা · English',
  'mr-IN': 'मराठी · English',
};

const OBS_TONE: Record<ObservedReadingPattern['kind'], string> = {
  finish_driver: 'forest',
  drop_off_risk: 'coral',
  rhythm: 'amber',
  obstacle: 'coral',
};

export function MyMemoryView({
  books,
  collections,
  recalls,
  goal,
  dailyLog = {},
  readingSessions = [],
  readingCommitments = [],
  accountabilityCheckIns = [],
  coachPreferences,
  languagePreferences,
  userMemories,
  structuredMemories,
  derivedInsights,
  livingThemeSyntheses = {},
  refreshingPersonalization = false,
  onRefreshPersonalization,
  onAskMempaPrioritize,
  onOpenSettings,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onDeleteUserMemory,
  onOpenBook,
}: MyMemoryViewProps) {
  const [priorityDraft, setPriorityDraft] = useState('');
  const [patternDraft, setPatternDraft] = useState('');
  const [styleDraft, setStyleDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [notesDrawerOpen, setNotesDrawerOpen] = useState(false);
  const [noteQuery, setNoteQuery] = useState('');

  const profile = useMemo(
    () =>
      buildPersonalizationProfile({
        structuredMemories,
        userMemories,
        books,
        readingSessions,
        commitments: readingCommitments,
        checkIns: accountabilityCheckIns,
        dailyLog,
        goal,
        coachPreferences,
        languagePreferences,
      }),
    [
      structuredMemories,
      userMemories,
      books,
      readingSessions,
      readingCommitments,
      accountabilityCheckIns,
      dailyLog,
      goal,
      coachPreferences,
      languagePreferences,
    ],
  );

  // Saved book notes & highlights stay tucked cleanly in the collapsible footer
  const readingNotes = useMemo(() => {
    const all = collectUnifiedStructuredMemories({
      structuredMemories: structuredMemories.filter((m) => !m.profileFacet && Boolean(m.sourceBookId)),
      books,
      recalls,
      userMemories: [],
    });
    const q = noteQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter((m) =>
      `${m.content} ${m.sourceBookTitle || ''}`.toLowerCase().includes(q),
    );
  }, [structuredMemories, books, recalls, noteQuery]);

  const handleAddFacetItem = (facet: PersonalMemoryFacet, raw: string, clear: () => void) => {
    const cleaned = raw.trim();
    if (!cleaned) return;
    onAddMemory({
      category: 'personal',
      profileFacet: facet,
      origin: 'user_said',
      epistemicStage: 'understood',
      content: cleaned,
      evidenceQuote: cleaned,
      confidence: 1.0,
      userConfirmed: true,
    });
    clear();
  };

  const handleDeleteEntry = (entry: PersonalMemoryEntry) => {
    if (entry.persistedId) {
      onDeleteMemory(entry.persistedId);
    } else if (entry.id.startsWith('um-') && onDeleteUserMemory) {
      onDeleteUserMemory(entry.id.slice(3));
    }
  };

  const handlePrioritizeWithMempa = () => {
    if (!onAskMempaPrioritize) return;
    const prioritySummary =
      profile.priorities.length > 0
        ? `My current priorities are: ${profile.priorities.slice(0, 4).map((p) => p.content).join('; ')}. `
        : '';
    onAskMempaPrioritize(
      `${prioritySummary}Based on what you know about me and when I actually finish reads, prioritize my top 3 reading materials right now and tell me what I should split or park.`,
    );
  };

  const handleExportMarkdown = () => {
    const themes = buildLivingThemes({ derivedInsights, livingThemeSyntheses, books, collections });
    const md = exportMemoryAsMarkdown({ themes, memories: readingNotes });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mempa-memory-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const renderEntryRow = (entry: PersonalMemoryEntry) => {
    const isEditing = editingId === entry.id && entry.persistedId;
    return (
      <div key={entry.id} className="memory-pref-row">
        {isEditing ? (
          <div style={{ display: 'flex', gap: '0.4rem', flex: 1 }}>
            <input
              type="text"
              autoFocus
              value={editDraft}
              onChange={(e) => setEditDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && editDraft.trim() && entry.persistedId) {
                  onUpdateMemory(entry.persistedId, { content: editDraft.trim(), userCorrected: true });
                  setEditingId(null);
                }
                if (e.key === 'Escape') setEditingId(null);
              }}
              className="commitment-date-input"
              style={{ flex: 1 }}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              aria-label="Save edit"
              onClick={() => {
                if (editDraft.trim() && entry.persistedId) {
                  onUpdateMemory(entry.persistedId, { content: editDraft.trim(), userCorrected: true });
                }
                setEditingId(null);
              }}
            >
              <Check size={13} />
            </button>
          </div>
        ) : (
          <>
            <div style={{ flex: 1, minInlineSize: 0, display: 'flex', flexDirection: 'column', gap: '0.12rem' }}>
              <span style={{ fontSize: '0.94rem', lineHeight: 1.48, color: 'var(--ink-primary)' }}>
                {entry.content}
              </span>
              <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', fontSize: '0.68rem' }}>
                {entry.sourceLabel} · {formatTimestamp(entry.updatedAt)}
              </span>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem', flexShrink: 0 }}>
              {entry.editable && entry.persistedId && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '0.2rem' }}
                  aria-label="Edit item"
                  onClick={() => {
                    setEditingId(entry.id);
                    setEditDraft(entry.content);
                  }}
                >
                  <Pencil size={12} />
                </button>
              )}
              {(entry.persistedId || onDeleteUserMemory) && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '0.2rem', color: 'var(--ink-muted)' }}
                  aria-label="Remove item"
                  onClick={() => handleDeleteEntry(entry)}
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          </>
        )}
      </div>
    );
  };

  const activeLang = LANG_DISPLAY[languagePreferences?.preferredExplanationLanguage || 'en-IN'] || 'English';
  const activeReminder = coachPreferences?.reminderFrequency || 'daily';

  return (
    <div className="page-container memory-simple-shell">
      {/* Clean Header — One Unmistakable Purpose */}
      <section style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ maxInlineSize: '580px' }}>
          <h1 className="today-display-h1" style={{ margin: 0, fontFamily: 'var(--font-serif)', fontWeight: 600 }}>
            Memory
          </h1>
          <p style={{ margin: '0.28rem 0 0', fontSize: '0.92rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
            What Mempa knows about you — your current priorities, when you finish vs. drop off, and how you like to work — so it can prioritize your reading and help you follow through.
          </p>
        </div>

        {onRefreshPersonalization && (
          <button
            type="button"
            className="btn btn-soft btn-sm"
            disabled={refreshingPersonalization}
            onClick={onRefreshPersonalization}
          >
            {refreshingPersonalization ? (
              <>
                <Loader2 size={13} className="spin" /> Learning…
              </>
            ) : (
              <>
                <RefreshCw size={13} /> Refresh from activity
              </>
            )}
          </button>
        )}
      </section>

      {/* 1. Current Priorities & Goals */}
      <section className="memory-pillar-card" aria-label="Current priorities and goals">
        <div className="memory-pillar-head">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.55rem' }}>
            <Target size={17} style={{ color: 'var(--brand-coral)', marginBlockStart: '0.15rem', flexShrink: 0 }} />
            <div>
              <h2 className="memory-pillar-title">Current priorities &amp; goals</h2>
              <p className="memory-pillar-sub">
                Mempa uses these to rank which books and articles deserve your time right now.
              </p>
            </div>
          </div>

          {onAskMempaPrioritize && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ flexShrink: 0 }}
              onClick={handlePrioritizeWithMempa}
            >
              <Compass size={13} /> Prioritize my reads
            </button>
          )}
        </div>

        {profile.priorities.length === 0 ? (
          <p className="memory-pillar-empty">
            No priorities set yet. Add what you’re focusing on this month — or tell Mempa below by voice.
          </p>
        ) : (
          <div className="memory-pref-list">
            {profile.priorities.map(renderEntryRow)}
          </div>
        )}

        <form
          className="memory-inline-add"
          onSubmit={(e) => {
            e.preventDefault();
            handleAddFacetItem('priority', priorityDraft, () => setPriorityDraft(''));
          }}
        >
          <input
            type="text"
            value={priorityDraft}
            onChange={(e) => setPriorityDraft(e.target.value)}
            placeholder="Add a current priority (e.g., Build AI agent intuition, ship product roadmap)…"
            aria-label="Add a current priority"
          />
          <button type="submit" className="btn btn-soft btn-sm" disabled={!priorityDraft.trim()}>
            <Plus size={13} /> Add
          </button>
        </form>
      </section>

      {/* 2. When You Finish vs. Drop Off */}
      <section className="memory-pillar-card" aria-label="Reading completion and drop-off patterns">
        <div className="memory-pillar-head">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.55rem' }}>
            <TrendingUp size={17} style={{ color: 'var(--brand-forest)', marginBlockStart: '0.15rem', flexShrink: 0 }} />
            <div>
              <h2 className="memory-pillar-title">When you finish vs. drop off</h2>
              <p className="memory-pillar-sub">
                Honest patterns observed from your real reading activity, plus blockers you’ve shared.
              </p>
            </div>
          </div>
        </div>

        {profile.observedPatterns.length > 0 && (
          <div className="memory-observed-grid">
            {profile.observedPatterns.map((obs) => (
              <div key={obs.id} className="memory-observed-tile" data-tone={OBS_TONE[obs.kind]}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                  <span className="font-mono-sm" style={{ color: OBS_TONE[obs.kind] === 'coral' ? 'var(--brand-coral)' : 'var(--brand-forest)', textTransform: 'uppercase' }}>
                    {obs.label}
                  </span>
                  <span className="font-mono-sm" style={{ color: 'var(--ink-muted)', fontSize: '0.66rem' }}>
                    {obs.evidence}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '0.86rem', lineHeight: 1.5, color: 'var(--ink-primary)' }}>
                  {obs.detail}
                </p>
              </div>
            ))}
          </div>
        )}

        {profile.patterns.length > 0 && (
          <div className="memory-pref-list">
            {profile.patterns.map(renderEntryRow)}
          </div>
        )}

        <form
          className="memory-inline-add"
          onSubmit={(e) => {
            e.preventDefault();
            handleAddFacetItem('pattern', patternDraft, () => setPatternDraft(''));
          }}
        >
          <input
            type="text"
            value={patternDraft}
            onChange={(e) => setPatternDraft(e.target.value)}
            placeholder="Add a reading pattern or blocker (e.g., I drop long PDFs after 9 PM)…"
            aria-label="Add a reading pattern or blocker"
          />
          <button type="submit" className="btn btn-soft btn-sm" disabled={!patternDraft.trim()}>
            <Plus size={13} /> Add
          </button>
        </form>
      </section>

      {/* 3. Ways of Working & Preferences */}
      <section className="memory-pillar-card" aria-label="Ways of working and preferences">
        <div className="memory-pillar-head">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.55rem' }}>
            <SlidersHorizontal size={17} style={{ color: 'var(--brand-forest)', marginBlockStart: '0.15rem', flexShrink: 0 }} />
            <div>
              <h2 className="memory-pillar-title">Ways of working &amp; preferences</h2>
              <p className="memory-pillar-sub">
                Your background, pace, and how you want Mempa to explain ideas and check in.
              </p>
            </div>
          </div>

          {onOpenSettings && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenSettings}>
              <Settings size={13} /> Settings
            </button>
          )}
        </div>

        {/* Live active rhythm preferences at a glance */}
        <div className="memory-active-prefs-strip">
          <span className="memory-pref-pill">Daily target · {goal.dailyGoalMinutes} min</span>
          <span className="memory-pref-pill">Language · {activeLang}</span>
          <span className="memory-pref-pill">Check-ins · {activeReminder}</span>
          {coachPreferences?.style && (
            <span className="memory-pref-pill">Coaching · {coachPreferences.style}</span>
          )}
        </div>

        {profile.workingStyles.length === 0 ? (
          <p className="memory-pillar-empty">
            Tell Mempa about your background or how you like to learn — e.g., “Engineering background, skip basics” or “Split long articles into 5-minute parts”.
          </p>
        ) : (
          <div className="memory-pref-list">
            {profile.workingStyles.map(renderEntryRow)}
          </div>
        )}

        <form
          className="memory-inline-add"
          onSubmit={(e) => {
            e.preventDefault();
            handleAddFacetItem('working_style', styleDraft, () => setStyleDraft(''));
          }}
        >
          <input
            type="text"
            value={styleDraft}
            onChange={(e) => setStyleDraft(e.target.value)}
            placeholder="Add a preference (e.g., ML background — focus on trade-offs, keep replies concise)…"
            aria-label="Add a way of working or preference"
          />
          <button type="submit" className="btn btn-soft btn-sm" disabled={!styleDraft.trim()}>
            <Plus size={13} /> Add
          </button>
        </form>
      </section>

      {/* Quiet Collapsible Footer: Raw Book Notes & Highlights Archive (out of the way by default) */}
      <section className="memory-notes-footer" aria-label="Reading notes and highlights">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <button
            type="button"
            className="memory-archive-toggle"
            aria-expanded={notesDrawerOpen}
            onClick={() => setNotesDrawerOpen((v) => !v)}
          >
            {notesDrawerOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            <span className="font-mono-sm" style={{ color: 'var(--ink-secondary)', letterSpacing: '0.07em' }}>
              READING NOTES &amp; HIGHLIGHTS · {readingNotes.length}
            </span>
          </button>

          {readingNotes.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ fontSize: '0.74rem' }}
              onClick={handleExportMarkdown}
            >
              <Download size={12} /> Export .md
            </button>
          )}
        </div>

        {notesDrawerOpen && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', paddingBlockStart: '0.65rem' }}>
            <div style={{ position: 'relative' }}>
              <Search
                size={13}
                style={{
                  position: 'absolute',
                  insetInlineStart: '0.7rem',
                  insetBlockStart: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--ink-muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="search"
                value={noteQuery}
                onChange={(e) => setNoteQuery(e.target.value)}
                placeholder="Filter saved book notes…"
                aria-label="Filter saved book notes"
                className="commitment-date-input"
                style={{ paddingInlineStart: '2rem', inlineSize: '100%' }}
              />
            </div>

            {readingNotes.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                No saved book notes yet — highlight or save ideas while reading.
              </p>
            ) : (
              readingNotes.slice(0, 12).map((note) => (
                <div key={note.id} className="memory-simple-card">
                  <p style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '0.98rem', lineHeight: 1.5, color: 'var(--ink-primary)' }}>
                    {note.content}
                  </p>
                  {note.sourceBookId && note.sourceBookTitle && (
                    <div>
                      <button
                        type="button"
                        className="voice-citation-chip"
                        onClick={() => onOpenBook(note.sourceBookId!)}
                      >
                        <BookOpen size={11} /> {note.sourceBookTitle}
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </section>
    </div>
  );
}
