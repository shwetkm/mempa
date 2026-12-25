import { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Compass,
  FolderTree,
  Globe,
  GraduationCap,
  Languages,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { OrganicThreadMark } from './BrandMarks';
import type {
  Book,
  Collection,
  LanguagePreferences,
  ReaderProfile,
  ReaderType,
  ReadingMode,
  SupportedLanguageCode,
} from '../types/mempa';
import {
  designPersonalizedCollections,
  type DesignedCollectionGroup,
} from '../lib/sarvamApi';

type CollectionOnboardingDialogProps = {
  open: boolean;
  mode: 'onboarding' | 'personalize';
  initialProfile?: ReaderProfile;
  languagePreferences?: LanguagePreferences;
  existingCollections: Collection[];
  isSampleShelf: boolean;
  onClose: (skipped?: boolean) => void;
  onApply: (payload: {
    profile: ReaderProfile;
    groups: DesignedCollectionGroup[];
    mergeStrategy: 'merge' | 'replace';
    recommendedReadingMode: ReadingMode;
    recommendedDailyMinutes: number;
    preferredExplainAudioLanguage?: SupportedLanguageCode;
  }) => void;
};

// Decoupled strictly to reading styles (languages live in their own section below)
const READER_ARCHETYPES: Array<{
  id: ReaderType;
  title: string;
  desc: string;
  effectTag: string;
  icon: typeof BookOpen;
}> = [
  {
    id: 'deep-learner',
    title: 'Deep Learner',
    desc: 'Non-fiction, biographies, & ideas I want to retain long-term.',
    effectTag: 'Spaced recall',
    icon: Compass,
  },
  {
    id: 'essay-collector',
    title: 'Article & Essay Collector',
    desc: 'Substacks, web essays, and PDFs alongside books.',
    effectTag: 'Light reflection + web queue',
    icon: Globe,
  },
  {
    id: 'researcher',
    title: 'Study & Research',
    desc: 'Textbooks, research papers, dense PDFs, and structured notes.',
    effectTag: 'Study sub-folders + recall',
    icon: GraduationCap,
  },
  {
    id: 'leisure',
    title: 'Calm & Story Reader',
    desc: 'Fiction, poetry, memoirs, and unhurried evening reading.',
    effectTag: 'Just Enjoy · zero quizzes',
    icon: BookOpen,
  },
];

const LANGUAGE_CHOICES: Array<{ code: SupportedLanguageCode; label: string }> = [
  { code: 'en-IN', label: 'English' },
  { code: 'hi-IN', label: 'Hindi (हिन्दी)' },
  { code: 'kn-IN', label: 'Kannada (ಕನ್ನಡ)' },
  { code: 'ta-IN', label: 'Tamil (தமிழ்)' },
  { code: 'te-IN', label: 'Telugu (తెలుగు)' },
  { code: 'bn-IN', label: 'Bengali (বাংলা)' },
  { code: 'mr-IN', label: 'Marathi (मराठी)' },
];

const MODE_LABEL: Record<ReadingMode, string> = {
  remember: 'Remember',
  reflect: 'Reflect',
  leisure: 'Just Enjoy',
};

const MODE_CYCLE: ReadingMode[] = ['remember', 'reflect', 'leisure'];

function nextReadingMode(curr?: ReadingMode): ReadingMode {
  const idx = MODE_CYCLE.indexOf(curr || 'remember');
  return MODE_CYCLE[(idx + 1) % MODE_CYCLE.length];
}

const TOPIC_OPTIONS = [
  'Fiction & Novels',
  'Biographies & Memoirs',
  'Textbooks & Study',
  'History & Culture',
  'Poetry & Literature',
  'Indian Classics',
  'AI & Tech',
  'Psychology & Mind',
  'Finance & Investing',
  'Business & Strategy',
  'Science & Health',
  'Philosophy',
  'Productivity & Craft',
  'Design & Art',
];

const FORMAT_OPTIONS = [
  'Physical Books',
  'Digital Books & EPUBs',
  'PDFs & Research Papers',
  'Web Articles & Newsletters',
  'Textbooks & Study Notes',
];

const IMPORT_SOURCE_OPTIONS = [
  'Camera Page Scans',
  'Kindle Highlights',
  'Goodreads CSV',
  'Web Links',
  'Local PDFs / EPUBs',
];

const TONE_DOT: Record<Book['coverTone'], string> = {
  forest: '#176B53',
  amber: '#D9822B',
  terracotta: '#D45B43',
  indigo: '#38558C',
  plum: '#894579',
};

const TONE_CYCLE: Book['coverTone'][] = ['forest', 'amber', 'terracotta', 'indigo', 'plum'];

export function CollectionOnboardingDialog({
  open,
  mode,
  initialProfile,
  languagePreferences,
  existingCollections,
  onClose,
  onApply,
}: CollectionOnboardingDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  const resolveInitialTypes = (): ReaderType[] => {
    const validIds = new Set(READER_ARCHETYPES.map((a) => a.id));
    const raw = initialProfile?.readerTypes?.length
      ? initialProfile.readerTypes
      : initialProfile?.readerType
        ? [initialProfile.readerType]
        : ['deep-learner' as ReaderType];
    const filtered = raw.filter((t) => validIds.has(t));
    return filtered.length > 0 ? filtered : ['deep-learner'];
  };

  const [step, setStep] = useState<'profile' | 'preview'>('profile');
  const [readerTypes, setReaderTypes] = useState<ReaderType[]>(resolveInitialTypes);
  const [readingLanguages, setReadingLanguages] = useState<SupportedLanguageCode[]>(
    initialProfile?.readingLanguages?.length ? initialProfile.readingLanguages : ['en-IN'],
  );
  const [explainAudioLang, setExplainAudioLang] = useState<SupportedLanguageCode>(
    initialProfile?.preferredExplainAudioLanguage ||
      languagePreferences?.preferredExplanationLanguage ||
      'en-IN',
  );
  const [topics, setTopics] = useState<string[]>(initialProfile?.topics || []);
  const [customTopics, setCustomTopics] = useState(initialProfile?.customTopics || '');
  const [formats, setFormats] = useState<string[]>(
    initialProfile?.formats?.length
      ? initialProfile.formats
      : ['Physical Books', 'Web Articles & Newsletters'],
  );
  const [importSources, setImportSources] = useState<string[]>(
    initialProfile?.importSources || [],
  );
  // Always default to 'merge' (Add alongside existing) and never delete reads
  const [mergeStrategy, setMergeStrategy] = useState<'merge' | 'replace'>('merge');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState('');
  const [recommendedMode, setRecommendedMode] = useState<ReadingMode>('remember');
  const [recommendedMins, setRecommendedMins] = useState(15);
  const [groups, setGroups] = useState<DesignedCollectionGroup[]>([]);
  const [addingChildTo, setAddingChildTo] = useState<string | null>(null);
  const [childDraft, setChildDraft] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setStep('profile');
      setReaderTypes(resolveInitialTypes());
      setReadingLanguages(
        initialProfile?.readingLanguages?.length ? initialProfile.readingLanguages : ['en-IN'],
      );
      setExplainAudioLang(
        initialProfile?.preferredExplainAudioLanguage ||
          languagePreferences?.preferredExplanationLanguage ||
          'en-IN',
      );
      setTopics(initialProfile?.topics?.length ? initialProfile.topics : []);
      setCustomTopics(initialProfile?.customTopics || '');
      setFormats(
        initialProfile?.formats?.length
          ? initialProfile.formats
          : ['Physical Books', 'Web Articles & Newsletters'],
      );
      setImportSources(initialProfile?.importSources || []);
      setMergeStrategy('merge');
      setError('');
      setGroups([]);
      setSummary('');
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, mode, initialProfile, languagePreferences]);

  // Safari fallback for closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const toggleReaderType = (id: ReaderType) => {
    setReaderTypes((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id],
    );
  };

  const toggleReadingLanguage = (code: SupportedLanguageCode) => {
    setReadingLanguages((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((x) => x !== code)
          : prev
        : [...prev, code],
    );
  };

  const toggleTopic = (t: string) => {
    setTopics((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  const toggleFormat = (f: string) => {
    setFormats((prev) =>
      prev.includes(f) ? (prev.length > 1 ? prev.filter((x) => x !== f) : prev) : [...prev, f],
    );
  };

  const toggleImportSource = (src: string) => {
    setImportSources((prev) =>
      prev.includes(src) ? prev.filter((x) => x !== src) : [...prev, src],
    );
  };

  const handleGenerate = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await designPersonalizedCollections({
        readerTypes,
        topics: topics.length > 0 ? topics : ['Psychology & Mind', 'History & Culture'],
        customTopics,
        formats,
        existingCollections: mergeStrategy === 'merge' ? existingCollections : [],
      });
      setSummary(res.summary);
      setRecommendedMode(res.recommendedReadingMode);
      setRecommendedMins(res.recommendedDailyMinutes);
      setGroups(res.collections);
      setStep('preview');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not design collections right now.');
    } finally {
      setBusy(false);
    }
  };

  const renameParent = (tempId: string, name: string) => {
    setGroups((prev) => prev.map((g) => (g.tempId === tempId ? { ...g, name } : g)));
  };

  const cycleParentMode = (tempId: string) => {
    setGroups((prev) =>
      prev.map((g) =>
        g.tempId === tempId ? { ...g, defaultReadingMode: nextReadingMode(g.defaultReadingMode) } : g,
      ),
    );
  };

  const removeParent = (tempId: string) => {
    setGroups((prev) => prev.filter((g) => g.tempId !== tempId));
  };

  const renameChild = (parentId: string, childId: string, name: string) => {
    setGroups((prev) =>
      prev.map((g) =>
        g.tempId === parentId
          ? { ...g, children: g.children.map((c) => (c.tempId === childId ? { ...c, name } : c)) }
          : g,
      ),
    );
  };

  const cycleChildMode = (parentId: string, childId: string) => {
    setGroups((prev) =>
      prev.map((g) =>
        g.tempId === parentId
          ? {
              ...g,
              children: g.children.map((c) =>
                c.tempId === childId
                  ? { ...c, defaultReadingMode: nextReadingMode(c.defaultReadingMode || g.defaultReadingMode) }
                  : c,
              ),
            }
          : g,
      ),
    );
  };

  const removeChild = (parentId: string, childId: string) => {
    setGroups((prev) =>
      prev.map((g) =>
        g.tempId === parentId
          ? { ...g, children: g.children.filter((c) => c.tempId !== childId) }
          : g,
      ),
    );
  };

  const addChildToGroup = (parentId: string) => {
    const cleaned = childDraft.trim();
    if (!cleaned) return;
    setGroups((prev) =>
      prev.map((g, idx) =>
        g.tempId === parentId
          ? {
              ...g,
              children: [
                ...g.children,
                {
                  tempId: `${parentId}-custom-${Date.now()}`,
                  name: cleaned,
                  tone: TONE_CYCLE[(idx + g.children.length + 1) % TONE_CYCLE.length],
                },
              ],
            }
          : g,
      ),
    );
    setChildDraft('');
    setAddingChildTo(null);
  };

  const addEmptyGroup = () => {
    const idx = groups.length;
    setGroups((prev) => [
      ...prev,
      {
        tempId: `custom-p-${Date.now()}`,
        name: 'New Collection',
        tone: TONE_CYCLE[idx % TONE_CYCLE.length],
        defaultReadingMode: recommendedMode,
        children: [],
      },
    ]);
  };

  const handleConfirmApply = () => {
    const validGroups = groups
      .map((g) => ({
        ...g,
        name: g.name.trim(),
        children: g.children
          .map((c) => ({ ...c, name: c.name.trim() }))
          .filter((c) => c.name.length > 0),
      }))
      .filter((g) => g.name.length > 0);

    onApply({
      profile: {
        readerTypes,
        readerType: readerTypes[0],
        topics,
        customTopics: customTopics.trim() || undefined,
        formats,
        importSources,
        readingLanguages,
        preferredExplainAudioLanguage: explainAudioLang,
        onboardingCompleted: true,
        updatedAt: new Date().toISOString(),
      },
      groups: validGroups,
      mergeStrategy,
      recommendedReadingMode: recommendedMode,
      recommendedDailyMinutes: recommendedMins,
      preferredExplainAudioLanguage: explainAudioLang,
    });
  };

  const totalCount = groups.reduce((sum, g) => sum + 1 + g.children.length, 0);

  return (
    <dialog
      ref={dialogRef}
      className="mempa-dialog"
      aria-labelledby={titleId}
      onClose={() => onClose(true)}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <div>
          <div className="section-kicker">
            {mode === 'onboarding' ? 'Welcome to Mempa' : 'Dynamic Library Setup'}
          </div>
          <h1 id={titleId} className="dialog-title">
            {step === 'profile'
              ? mode === 'onboarding'
                ? 'Let’s shape your reading space'
                : 'Personalize Your Library'
              : 'Preview Proposed Collections'}
          </h1>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => onClose(true)}
          aria-label="Close personalization dialog"
        >
          <X size={16} />
        </button>
      </div>

      <div className="dialog-body">
        {step === 'profile' ? (
          <>
            {/* 1. Reading Styles (Decoupled from Languages) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                  1. How do you like to read?{' '}
                  <span style={{ fontWeight: 400, color: 'var(--ink-muted)', fontSize: '0.75rem' }}>
                    (Pick all that fit)
                  </span>
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', marginBlockStart: '0.12rem' }}>
                  Sets folder defaults for spaced recall, light reflection, or zero-quiz reading.
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '0.5rem' }}>
                {READER_ARCHETYPES.map((item) => {
                  const Icon = item.icon;
                  const active = readerTypes.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleReaderType(item.id)}
                      style={{
                        padding: '0.7rem 0.8rem',
                        borderRadius: '11px',
                        border: active ? '1.5px solid var(--brand-forest)' : '1px solid var(--border-hairline)',
                        background: active ? 'var(--bg-sage-soft)' : 'var(--bg-paper)',
                        textAlign: 'left',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.28rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, fontSize: '0.82rem', color: active ? 'var(--brand-forest)' : 'var(--ink-primary)' }}>
                          <Icon size={14} /> {item.title}
                        </span>
                        {active && <Check size={14} color="var(--brand-forest)" />}
                      </div>
                      <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', lineHeight: 1.35 }}>
                        {item.desc}
                      </span>
                      <span
                        style={{
                          marginBlockStart: '0.12rem',
                          alignSelf: 'flex-start',
                          fontSize: '0.66rem',
                          fontWeight: 600,
                          padding: '0.12rem 0.45rem',
                          borderRadius: '999px',
                          background: active ? 'rgba(23, 107, 83, 0.14)' : 'var(--bg-subtle)',
                          color: active ? 'var(--brand-forest)' : 'var(--ink-secondary)',
                        }}
                      >
                        {item.effectTag}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Decoupled Language Preferences */}
            <div
              className="surface-card"
              style={{
                padding: '0.8rem 0.95rem',
                background: 'var(--bg-paper)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink-primary)', display: 'inline-flex', alignItems: 'center', gap: '0.38rem' }}>
                  <Languages size={14} color="var(--brand-forest)" /> 2. Language Preferences
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.74rem', fontWeight: 600, color: 'var(--ink-secondary)' }}>
                  Explain &amp; Audio Language:
                  <select
                    value={explainAudioLang}
                    onChange={(e) => setExplainAudioLang(e.target.value as SupportedLanguageCode)}
                    style={{
                      padding: '0.28rem 0.5rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border-strong)',
                      background: 'var(--bg-card)',
                      fontSize: '0.76rem',
                    }}
                  >
                    {LANGUAGE_CHOICES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
                Languages you read in (you can read in English and reflect or listen in any Indian language):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {LANGUAGE_CHOICES.map((lang) => {
                  const selected = readingLanguages.includes(lang.code);
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      className={`btn btn-sm ${selected ? 'btn-primary' : ''}`}
                      style={{ borderRadius: '999px', fontSize: '0.74rem' }}
                      onClick={() => toggleReadingLanguage(lang.code)}
                    >
                      {selected && <Check size={11} />} {lang.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Topics & Genres */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                3. Topics &amp; genres you read{' '}
                <span style={{ fontWeight: 400, color: 'var(--ink-muted)', fontSize: '0.75rem' }}>
                  (Fiction, biographies, textbooks, history, poetry, Indian classics &amp; more)
                </span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.38rem' }}>
                {TOPIC_OPTIONS.map((topic) => {
                  const selected = topics.includes(topic);
                  return (
                    <button
                      key={topic}
                      type="button"
                      className={`btn btn-sm ${selected ? 'btn-primary' : ''}`}
                      onClick={() => toggleTopic(topic)}
                      style={{ borderRadius: '999px' }}
                    >
                      {selected && <Check size={12} />} {topic}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                placeholder="Or add specific topics (e.g., UPSC Polity, Kannada literature, Biotech, World War II)…"
                value={customTopics}
                onChange={(e) => setCustomTopics(e.target.value)}
                style={{
                  marginBlockStart: '0.2rem',
                  padding: '0.52rem 0.78rem',
                  borderRadius: '10px',
                  border: '1px solid var(--border-strong)',
                  background: 'var(--bg-card)',
                  fontSize: '0.83rem',
                }}
              />
            </div>

            {/* 4. Formats you read (separated from Import sources) */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.38rem' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                  4. Formats you read
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                  {FORMAT_OPTIONS.map((fmt) => {
                    const selected = formats.includes(fmt);
                    return (
                      <button
                        key={fmt}
                        type="button"
                        className={`btn btn-sm ${selected ? 'btn-primary' : ''}`}
                        onClick={() => toggleFormat(fmt)}
                      >
                        {selected && <Check size={12} />} {fmt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.38rem' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                  5. Import sources{' '}
                  <span style={{ fontWeight: 400, color: 'var(--ink-muted)', fontSize: '0.73rem' }}>(optional)</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                  {IMPORT_SOURCE_OPTIONS.map((src) => {
                    const selected = importSources.includes(src);
                    return (
                      <button
                        key={src}
                        type="button"
                        className={`btn btn-sm ${selected ? 'btn-primary' : ''}`}
                        onClick={() => toggleImportSource(src)}
                      >
                        {selected && <Check size={12} />} {src}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Safe combination strategy (Add alongside existing is default; never deletes reads) */}
            {existingCollections.length > 0 && (
              <div
                className="surface-card"
                style={{
                  padding: '0.72rem 0.9rem',
                  background: 'var(--bg-paper)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <span style={{ fontSize: '0.77rem', fontWeight: 600, color: 'var(--ink-secondary)' }}>
                  Combine with your {existingCollections.length} existing folders (all reads are always kept):
                </span>
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${mergeStrategy === 'merge' ? 'btn-primary' : ''}`}
                    onClick={() => setMergeStrategy('merge')}
                  >
                    Add alongside existing
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${mergeStrategy === 'replace' ? 'btn-primary' : ''}`}
                    onClick={() => setMergeStrategy('replace')}
                  >
                    Replace folders only
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div style={{ padding: '0.6rem 0.85rem', borderRadius: '10px', background: '#fcebe8', color: '#992d1f', fontSize: '0.82rem' }}>
                {error}
              </div>
            )}
          </>
        ) : (
          <>
            {/* Step 2: Editable Preview Proposed Collections */}
            <div
              className="surface-card"
              style={{
                padding: '0.8rem 1rem',
                background: 'var(--bg-sage-soft)',
                borderColor: 'rgba(23, 107, 83, 0.2)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.3rem',
              }}
            >
              <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--brand-forest)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <FolderTree size={15} /> {summary}
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--ink-secondary)' }}>
                Click any mode pill to switch between <strong>Remember</strong>, <strong>Reflect</strong>, or <strong>Just Enjoy</strong>. All existing reads stay untouched, and you can undo right after saving.
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {groups.map((group) => (
                <div
                  key={group.tempId}
                  className="surface-card"
                  style={{ padding: '0.75rem 0.9rem', background: 'var(--bg-paper)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span className="book-dot" style={{ background: TONE_DOT[group.tone], inlineSize: '9px', blockSize: '9px' }} />
                    <input
                      type="text"
                      aria-label="Collection name"
                      value={group.name}
                      onChange={(e) => renameParent(group.tempId, e.target.value)}
                      style={{
                        flex: 1,
                        border: '1px solid transparent',
                        borderRadius: '7px',
                        padding: '0.25rem 0.45rem',
                        background: 'transparent',
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        color: 'var(--ink-primary)',
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      title="Click to switch default reading style for items saved in this collection"
                      style={{ padding: '0.16rem 0.5rem', fontSize: '0.68rem', borderRadius: '999px' }}
                      onClick={() => cycleParentMode(group.tempId)}
                    >
                      {MODE_LABEL[group.defaultReadingMode || recommendedMode]}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '0.2rem 0.45rem', fontSize: '0.72rem' }}
                      onClick={() => {
                        setAddingChildTo(addingChildTo === group.tempId ? null : group.tempId);
                        setChildDraft('');
                      }}
                    >
                      <Plus size={12} /> Sub-folder
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={`Remove ${group.name}`}
                      style={{ padding: '0.25rem', color: '#a33223' }}
                      onClick={() => removeParent(group.tempId)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  {/* Nested children */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem', paddingInlineStart: '1.25rem' }}>
                    {group.children.map((ch) => (
                      <div key={ch.tempId} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <span className="book-dot" style={{ background: TONE_DOT[ch.tone], inlineSize: '7px', blockSize: '7px' }} />
                        <input
                          type="text"
                          aria-label="Sub-collection name"
                          value={ch.name}
                          onChange={(e) => renameChild(group.tempId, ch.tempId, e.target.value)}
                          style={{
                            flex: 1,
                            border: '1px solid var(--border-hairline)',
                            borderRadius: '7px',
                            padding: '0.22rem 0.5rem',
                            background: 'var(--bg-card)',
                            fontSize: '0.8rem',
                            color: 'var(--ink-secondary)',
                          }}
                        />
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          title="Click to switch default reading style for this sub-collection"
                          style={{ padding: '0.14rem 0.45rem', fontSize: '0.67rem', borderRadius: '999px', border: '1px solid var(--border-hairline)' }}
                          onClick={() => cycleChildMode(group.tempId, ch.tempId)}
                        >
                          {MODE_LABEL[ch.defaultReadingMode || group.defaultReadingMode || recommendedMode]}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          aria-label={`Remove ${ch.name}`}
                          style={{ padding: '0.2rem', color: 'var(--ink-muted)' }}
                          onClick={() => removeChild(group.tempId, ch.tempId)}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}

                    {addingChildTo === group.tempId && (
                      <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                        <input
                          type="text"
                          autoFocus
                          placeholder="Sub-collection name…"
                          value={childDraft}
                          onChange={(e) => setChildDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') addChildToGroup(group.tempId);
                            if (e.key === 'Escape') setAddingChildTo(null);
                          }}
                          style={{
                            flex: 1,
                            padding: '0.28rem 0.55rem',
                            borderRadius: '7px',
                            border: '1px solid var(--brand-forest)',
                            background: 'var(--bg-card)',
                            fontSize: '0.8rem',
                          }}
                        />
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => addChildToGroup(group.tempId)}>
                          Add
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={addEmptyGroup}
              >
                <Plus size={13} /> Add another top-level collection
              </button>
            </div>
          </>
        )}
      </div>

      <div className="dialog-footer">
        {step === 'profile' ? (
          <>
            <button type="button" className="btn btn-ghost" onClick={() => onClose(true)}>
              {mode === 'onboarding' ? 'Skip for now' : 'Cancel'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleGenerate}
              disabled={busy || (topics.length === 0 && !customTopics.trim())}
            >
              {busy ? (
                <>
                  <Loader2 size={14} className="spin" /> Preparing preview…
                </>
              ) : (
                <>
                  <OrganicThreadMark state="connected" size="sm" /> Preview Proposed Collections
                </>
              )}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setStep('profile')}>
              <ArrowLeft size={14} /> Back
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleConfirmApply}
              disabled={totalCount === 0}
            >
              <Check size={14} /> Apply {totalCount} Collection{totalCount === 1 ? '' : 's'}
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
