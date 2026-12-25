import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarPlus,
  Camera,
  Check,
  Download,
  FolderTree,
  Globe,
  Languages,
  Loader2,
  Mic,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Tablet,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { OrganicThreadMark } from './BrandMarks';
import type {
  CoachPreferences,
  CoachStyle,
  ExplanationStyle,
  LanguagePreferences,
  MempaReadState,
  ReadingGoal,
  ReadingMode,
  SupportedLanguageCode,
  UserMemory,
  UserMemoryCategory,
} from '../types/mempa';
import type { ImportSourceTab } from './AddBookDialog';
import { exportMempaBackup } from '../lib/storage';
import { downloadReadingRitualIcs } from '../lib/gamification';
import {
  computeWeeklyRhythmAndObservations,
  DEFAULT_COACH_PREFERENCES,
  isInQuietHours,
} from '../lib/coach';
import {
  fetchCloudStatus,
  getLastSyncedAt,
  getSyncUserId,
  pullCloudSnapshot,
  pushCloudSnapshot,
  setSyncUserId,
  type CloudSyncStatus,
} from '../lib/cloudSync';
import {
  buildCalmReminderCopy,
  getNotificationPermission,
  requestNotificationPermission,
  sendReadingReminderNotification,
} from '../lib/notifications';
import {
  capturePersonalMemory,
  extractUserMemories,
  transcribeRecallWithSaaras,
} from '../lib/sarvamApi';
import { WavVoiceRecorder } from '../lib/audioRecorder';

type GoalSettingsDialogProps = {
  open: boolean;
  state: MempaReadState;
  onClose: () => void;
  onSaveGoal: (goalPatch: Partial<ReadingGoal>) => void;
  onSaveCoachPreferences: (patch: Partial<CoachPreferences>) => void;
  onSaveLanguagePreferences: (patch: Partial<LanguagePreferences>) => void;
  onToggleAutoLearnMemory: (enabled: boolean) => void;
  onAddUserMemories: (
    incoming: Array<Omit<UserMemory, 'id' | 'createdAt' | 'updatedAt'>>,
    showToast?: boolean,
  ) => void;
  onUpdateUserMemory: (memoryId: string, patch: Partial<UserMemory>) => void;
  onDeleteUserMemory: (memoryId: string) => void;
  onLogFeedback: (rating: 'helpful' | 'okay' | 'friction', note?: string) => void;
  onImportBackup: (next: MempaReadState) => void;
  onResetStarter: () => void;
  onLaunchConnector: (mode: ImportSourceTab) => void;
  onOpenPersonalize: () => void;
};

type SettingsTab = 'coach' | 'memory' | 'preferences';

const HABIT_CUE_PRESETS = [
  { label: 'Morning coffee', cue: 'With morning coffee, read for 10 minutes', time: '07:30' },
  { label: 'Commute', cue: 'During my commute, read one section', time: '09:00' },
  { label: 'After lunch', cue: 'After lunch, read for 10 minutes', time: '14:00' },
  { label: 'After dinner', cue: 'After dinner, read for 10 minutes', time: '21:00' },
];

const COACH_STYLES: Array<{ id: CoachStyle; title: string; desc: string }> = [
  {
    id: 'gentle',
    title: 'Gentle (Default)',
    desc: 'Calm encouragement with zero pressure. Skipping days is always guilt-free.',
  },
  {
    id: 'balanced',
    title: 'Balanced',
    desc: 'Clear weekly rhythm updates and light check-in prompts matched to your pace.',
  },
  {
    id: 'accountable',
    title: 'Accountable',
    desc: 'Structured intention tracking and direct next-step suggestions — still never shame-based.',
  },
];

const CATEGORY_LABELS: Record<UserMemoryCategory, string> = {
  goal: 'Goal',
  taste: 'Interest / Taste',
  style: 'Reading Style',
  fact: 'Knowledge Context',
  tension: 'Open Tension',
};

export function GoalSettingsDialog({
  open,
  state,
  onClose,
  onSaveGoal,
  onSaveCoachPreferences,
  onSaveLanguagePreferences,
  onToggleAutoLearnMemory,
  onAddUserMemories,
  onUpdateUserMemory,
  onDeleteUserMemory,
  onLogFeedback,
  onImportBackup,
  onResetStarter,
  onLaunchConnector,
  onOpenPersonalize,
}: GoalSettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const voiceRecRef = useRef<WavVoiceRecorder | null>(null);
  const titleId = useId();

  const [tab, setTab] = useState<SettingsTab>('coach');

  // Goal & Adaptive Coach state
  const [targetBooks, setTargetBooks] = useState(state.goal.targetBooks);
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(state.goal.dailyGoalMinutes);
  const [ritualTime, setRitualTime] = useState(state.goal.ritualTime || '21:00');
  const [ritualLabel, setRitualLabel] = useState(state.goal.ritualLabel || 'After dinner');
  const [defaultReadingMode, setDefaultReadingMode] = useState<ReadingMode>(
    state.goal.defaultReadingMode || 'remember',
  );

  const coachInit = state.coachPreferences || DEFAULT_COACH_PREFERENCES;
  const [coachStyle, setCoachStyle] = useState<CoachStyle>(coachInit.style || 'gentle');
  const [habitCue, setHabitCue] = useState(coachInit.habitCue || 'After dinner, read for 10 minutes');
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(coachInit.quietHoursEnabled !== false);
  const [quietHoursStart, setQuietHoursStart] = useState(coachInit.quietHoursStart || '22:30');
  const [quietHoursEnd, setQuietHoursEnd] = useState(coachInit.quietHoursEnd || '07:00');
  const [reminderFrequency, setReminderFrequency] = useState<
    NonNullable<CoachPreferences['reminderFrequency']>
  >(coachInit.reminderFrequency || 'daily');
  const [notificationsEnabled, setNotificationsEnabled] = useState(Boolean(coachInit.notificationsEnabled));
  const [personalizationEnabled, setPersonalizationEnabled] = useState(
    coachInit.personalizationEnabled !== false,
  );

  // Language preferences
  const [prefExpLang, setPrefExpLang] = useState<SupportedLanguageCode>(
    state.languagePreferences?.preferredExplanationLanguage || 'hi-IN',
  );
  const [prefExpStyle, setPrefExpStyle] = useState<ExplanationStyle>(
    state.languagePreferences?.preferredExplanationStyle || 'code-mixed',
  );
  const [prefAudioLang, setPrefAudioLang] = useState<SupportedLanguageCode>(
    state.languagePreferences?.preferredAudioLanguage || 'en-IN',
  );
  const [prefSpeaker, setPrefSpeaker] = useState<string>(
    state.languagePreferences?.preferredTtsSpeaker || 'simran_en_customer',
  );

  // Personal Memory controls ("What mempa knows about me")
  const [newMemoryDraft, setNewMemoryDraft] = useState('');
  const [newMemoryCategory, setNewMemoryCategory] = useState<UserMemoryCategory>('goal');
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureRecording, setCaptureRecording] = useState(false);
  const [syncingMemories, setSyncingMemories] = useState(false);
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editingMemText, setEditingMemText] = useState('');
  const [feedbackSent, setFeedbackSent] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>({
    configured: false,
    storageMode: 'browser-local',
    schema: 'mempa',
    vectorEnabled: false,
    embeddingProvider: 'local-hybrid',
    webSearchProvider: 'Open Web (Wikipedia + OpenAlex)',
    checked: false,
  });
  const [syncIdDraft, setSyncIdDraft] = useState<string>(() => getSyncUserId());
  const [syncBusy, setSyncBusy] = useState<'push' | 'pull' | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => getLastSyncedAt());
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      const cp = state.coachPreferences || DEFAULT_COACH_PREFERENCES;
      setTargetBooks(state.goal.targetBooks);
      setDailyGoalMinutes(state.goal.dailyGoalMinutes);
      setRitualTime(state.goal.ritualTime || '21:00');
      setRitualLabel(state.goal.ritualLabel || 'After dinner');
      setDefaultReadingMode(state.goal.defaultReadingMode || 'remember');
      setCoachStyle(cp.style || 'gentle');
      setHabitCue(cp.habitCue || 'After dinner, read for 10 minutes');
      setQuietHoursEnabled(cp.quietHoursEnabled !== false);
      setQuietHoursStart(cp.quietHoursStart || '22:30');
      setQuietHoursEnd(cp.quietHoursEnd || '07:00');
      setReminderFrequency(cp.reminderFrequency || 'daily');
      setNotificationsEnabled(Boolean(cp.notificationsEnabled));
      setPersonalizationEnabled(cp.personalizationEnabled !== false);
      setPrefExpLang(state.languagePreferences?.preferredExplanationLanguage || 'hi-IN');
      setPrefExpStyle(state.languagePreferences?.preferredExplanationStyle || 'code-mixed');
      setPrefAudioLang(state.languagePreferences?.preferredAudioLanguage || 'en-IN');
      setPrefSpeaker(state.languagePreferences?.preferredTtsSpeaker || 'simran_en_customer');
      setNotice('');
      setFeedbackSent(null);
      setSyncIdDraft(getSyncUserId());
      setLastSyncedAt(getLastSyncedAt());
      setNotifPerm(getNotificationPermission());
      dialog.showModal();
      void fetchCloudStatus().then((st) => setCloudStatus(st));
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, state.goal, state.coachPreferences, state.languagePreferences]);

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

  const rhythmObservations = useMemo(
    () =>
      computeWeeklyRhythmAndObservations({
        dailyLog: state.dailyLog || {},
        readingSessions: state.readingSessions || [],
        books: state.books.filter((b) => !b.archived),
        minutesToday: state.gamification.dailyQuests.minutesLogged,
        recallsToday: state.gamification.dailyQuests.recallsPassed,
        coachPreferences: state.coachPreferences,
      }).observations,
    [state.dailyLog, state.readingSessions, state.books, state.gamification.dailyQuests, state.coachPreferences],
  );

  const allMemories = state.userMemories || [];
  const explicitMemories = allMemories.filter(
    (m) => (m.provenanceType || (m.autoLearned ? 'inferred' : 'explicit')) === 'explicit' && m.confirmationStatus !== 'dismissed',
  );
  const inferredMemories = allMemories.filter(
    (m) => (m.provenanceType || (m.autoLearned ? 'inferred' : 'explicit')) !== 'explicit' && m.confirmationStatus !== 'dismissed',
  );
  const pendingCount = inferredMemories.filter((m) => m.confirmationStatus === 'pending_confirmation').length;

  const handleAddExplicitMemory = async () => {
    const cleaned = newMemoryDraft.trim();
    if (!cleaned || captureBusy) return;
    setCaptureBusy(true);
    try {
      const res = await capturePersonalMemory({ thought: cleaned, books: state.books });
      onAddUserMemories(
        [
          {
            ...res.memory,
            category: newMemoryCategory,
            content: cleaned,
            evidence: 'Explicitly shared by you',
            sourceExplanation: 'Added directly in Settings → What mempa knows about me.',
            provenanceType: 'explicit',
            confirmationStatus: 'confirmed',
            autoLearned: false,
            pinned: true,
            confidence: 1,
          },
        ],
        false,
      );
      setNewMemoryDraft('');
      setNotice('Saved to your explicit personal context.');
    } finally {
      setCaptureBusy(false);
    }
  };

  const handleToggleMemoryVoice = async () => {
    if (captureRecording) {
      setCaptureRecording(false);
      setCaptureBusy(true);
      try {
        const rec = voiceRecRef.current;
        if (!rec) return;
        const recorded = await rec.stop();
        const stt = await transcribeRecallWithSaaras({
          audioBase64: recorded.base64,
          mimeType: recorded.mimeType,
          languageCode: 'auto',
          mode: 'codemix',
          keyterms: state.books.flatMap((b) => b.keyterms || []).slice(0, 12),
          bookTitle: 'Personal Context',
        });
        if (stt.transcript?.trim()) setNewMemoryDraft(stt.transcript.trim());
      } finally {
        setCaptureBusy(false);
      }
      return;
    }

    try {
      const rec = new WavVoiceRecorder();
      await rec.start();
      voiceRecRef.current = rec;
      setCaptureRecording(true);
    } catch {
      setNotice('Microphone unavailable — type your preference directly.');
    }
  };

  const handleRefreshInferredPatterns = async () => {
    setSyncingMemories(true);
    try {
      const res = await extractUserMemories({
        books: state.books,
        recalls: state.recalls,
        existingMemories: allMemories,
        goal: state.goal,
        languagePreferences: state.languagePreferences,
      });
      if (res.memories.length > 0) {
        onAddUserMemories(
          res.memories.map((m) => ({
            ...m,
            autoLearned: true,
            provenanceType: 'inferred',
            confirmationStatus: 'pending_confirmation',
            sourceExplanation: m.evidence,
          })),
          false,
        );
        setNotice(`Found ${res.memories.length} new pattern${res.memories.length === 1 ? '' : 's'} awaiting your confirmation below.`);
      } else {
        setNotice('No new patterns detected beyond what you already have.');
      }
    } finally {
      setSyncingMemories(false);
    }
  };

  const handleTestNotification = async () => {
    const perm = notifPerm === 'granted' ? 'granted' : await requestNotificationPermission();
    setNotifPerm(perm);
    if (perm === 'unsupported') {
      setNotice('Browser notifications are not supported on this device — use Calendar (.ics) instead.');
      return;
    }
    if (perm !== 'granted') {
      setNotice('Notification permission is disabled in your browser settings.');
      return;
    }
    setNotificationsEnabled(true);
    const topBook = state.books.find((b) => !b.archived);
    const copy = buildCalmReminderCopy({
      coachPreferences: {
        ...DEFAULT_COACH_PREFERENCES,
        style: coachStyle,
        habitCue,
        quietHoursEnabled,
        quietHoursStart,
        quietHoursEnd,
        reminderFrequency,
        notificationsEnabled: true,
      },
      goal: { ...state.goal, dailyGoalMinutes, ritualTime },
      activeBookTitle: topBook?.title,
    });
    const sent = sendReadingReminderNotification({ title: copy.title, body: copy.body, tag: 'mempa-test-alert' });
    setNotice(sent ? 'Sent a calm sample reading reminder notification.' : 'Notifications enabled.');
  };

  const handleSyncNow = async () => {
    const uid = setSyncUserId(syncIdDraft);
    setSyncIdDraft(uid);
    setSyncBusy('push');
    try {
      const res = await pushCloudSnapshot(state, uid);
      if (res.synced) {
        setLastSyncedAt(res.syncedAt || new Date().toISOString());
        const embCount = res.counts?.embeddingsIndexed ?? 0;
        setNotice(
          `Synced to Neon Postgres (${res.counts?.items ?? state.books.length} items${embCount > 0 ? ` · ${embCount} semantic vectors indexed` : ''}).`,
        );
      } else {
        setNotice(res.error || 'Neon DATABASE_URL not configured on server — data remains safely saved in this browser.');
      }
    } finally {
      setSyncBusy(null);
    }
  };

  const handlePullFromCloud = async () => {
    const uid = setSyncUserId(syncIdDraft);
    setSyncIdDraft(uid);
    setSyncBusy('pull');
    try {
      const res = await pullCloudSnapshot(uid);
      if (!res.configured) {
        setNotice('Neon DATABASE_URL is not configured on this deployment yet.');
      } else if (!res.found || !res.snapshot) {
        setNotice(`No cloud snapshot found yet for Reader ID “${uid}”.`);
      } else {
        onImportBackup(res.snapshot);
        setLastSyncedAt(res.updatedAt || new Date().toISOString());
        setNotice(`Restored library from Neon Postgres for “${uid}”.`);
      }
    } finally {
      setSyncBusy(null);
    }
  };

  const handleImportJson = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as MempaReadState;
        if (!parsed || !Array.isArray(parsed.books)) throw new Error('Invalid backup format.');
        onImportBackup(parsed);
        setNotice(`Restored ${parsed.books.length} items and ${parsed.recalls?.length || 0} saved takeaways.`);
      } catch {
        setNotice('Could not read that backup file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <dialog
      ref={dialogRef}
      className="mempa-dialog"
      style={{ inlineSize: 'min(740px, calc(100dvw - 1.5rem))' }}
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <div>
          <div className="section-kicker">mempa Settings</div>
          <h1 id={titleId} className="dialog-title">
            Reading Rhythm, Personal Memory &amp; Preferences
          </h1>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close settings">
          <X size={16} />
        </button>
      </div>

      <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {/* Settings Section Underline Switcher (Stitch Direction A) */}
        <div className="underline-tabs" role="tablist" aria-label="Settings sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'coach'}
            className={`underline-tab ${tab === 'coach' ? 'active' : ''}`}
            onClick={() => setTab('coach')}
          >
            Reading Rhythm &amp; Coach
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'memory'}
            className={`underline-tab ${tab === 'memory' ? 'active' : ''}`}
            onClick={() => setTab('memory')}
          >
            What mempa knows about me
            {pendingCount > 0 && (
              <span className="pill pill-amber" style={{ fontSize: '0.64rem', padding: '0.02rem 0.36rem', marginInlineStart: '0.35rem' }}>
                {pendingCount} to review
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'preferences'}
            className={`underline-tab ${tab === 'preferences' ? 'active' : ''}`}
            onClick={() => setTab('preferences')}
          >
            Languages, Sources &amp; Backup
          </button>
        </div>

        {/* TAB 1: READING RHYTHM & ADAPTIVE COACH */}
        {tab === 'coach' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            {/* Reading Goals (Intention, not streak contract) */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem', fontSize: '0.8rem', fontWeight: 600 }}>
                Daily Reading Intention (Minutes)
                <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                  {[5, 10, 20, 30].map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`btn btn-sm ${dailyGoalMinutes === m ? 'btn-primary' : ''}`}
                      style={{ padding: '0.2rem 0.52rem', fontSize: '0.74rem' }}
                      onClick={() => setDailyGoalMinutes(m)}
                    >
                      {m}m
                    </button>
                  ))}
                  <input
                    type="number"
                    min={5}
                    max={180}
                    aria-label="Custom daily reading minutes"
                    value={dailyGoalMinutes}
                    onChange={(e) => setDailyGoalMinutes(Math.max(5, Number(e.target.value) || 10))}
                    style={{ inlineSize: '68px', padding: '0.24rem 0.45rem', borderRadius: '8px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
                  />
                </div>
                <span style={{ fontSize: '0.72rem', fontWeight: 400, color: 'var(--ink-muted)' }}>
                  An intention, not a streak contract — skipping days is always allowed.
                </span>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem', fontSize: '0.8rem', fontWeight: 600 }}>
                Yearly Reading Intention (Books / Major Reads)
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={targetBooks}
                  onChange={(e) => setTargetBooks(Math.max(1, Number(e.target.value) || 12))}
                  style={{ padding: '0.48rem 0.7rem', borderRadius: '9px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)' }}
                />
                <span style={{ fontSize: '0.72rem', fontWeight: 400, color: 'var(--ink-muted)' }}>
                  {state.goal.booksFinished} finished so far.
                </span>
              </label>
            </div>

            {/* Adaptive Reading Coach Style */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>Adaptive Reading Coach Style</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '0.5rem' }}>
                {COACH_STYLES.map((cs) => (
                  <button
                    key={cs.id}
                    type="button"
                    aria-pressed={coachStyle === cs.id}
                    onClick={() => setCoachStyle(cs.id)}
                    style={{
                      padding: '0.65rem 0.78rem',
                      borderRadius: '10px',
                      border: coachStyle === cs.id ? '1.5px solid var(--brand-forest)' : '1px solid var(--border-hairline)',
                      background: coachStyle === cs.id ? 'var(--bg-sage-soft)' : 'var(--bg-paper)',
                      textAlign: 'left',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.2rem',
                    }}
                  >
                    <strong style={{ fontSize: '0.82rem', color: coachStyle === cs.id ? 'var(--brand-forest)' : 'var(--ink-primary)' }}>
                      {cs.title}
                    </strong>
                    <span style={{ fontSize: '0.71rem', color: 'var(--ink-muted)', lineHeight: 1.4 }}>{cs.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Implementation Intention Cue + Quiet Hours + Calendar Invite */}
            <div className="surface-card" style={{ padding: '0.95rem 1.05rem', background: 'var(--bg-paper)', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <CalendarPlus size={15} color="var(--brand-forest)" /> Habit Cue &amp; Quiet Hours
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                    Anchor reading to a realistic everyday cue, and set quiet hours when reminders stay silent.
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    downloadReadingRitualIcs({
                      timeHHMM: ritualTime,
                      ritualLabel,
                      dailyMinutes: dailyGoalMinutes,
                      bookTitle: state.books.find((b) => !b.archived)?.title,
                    });
                    setNotice('Downloaded recurring calendar invite (.ics).');
                  }}
                >
                  <CalendarPlus size={13} /> Calendar (.ics)
                </button>
              </div>

              <input
                type="text"
                aria-label="Reading habit cue"
                placeholder="e.g., After dinner, read for 10 minutes"
                value={habitCue}
                onChange={(e) => setHabitCue(e.target.value)}
                style={{ padding: '0.46rem 0.68rem', borderRadius: '8px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.84rem' }}
              />

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                {HABIT_CUE_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className={`btn btn-sm ${ritualLabel === p.label ? 'btn-primary' : ''}`}
                    style={{ fontSize: '0.72rem', padding: '0.18rem 0.5rem' }}
                    onClick={() => {
                      setRitualLabel(p.label);
                      setRitualTime(p.time);
                      setHabitCue(p.cue);
                    }}
                  >
                    {p.label} ({p.time})
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', paddingTop: '0.4rem', borderBlockStart: '1px solid var(--border-hairline)', fontSize: '0.78rem' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={quietHoursEnabled}
                    onChange={(e) => setQuietHoursEnabled(e.target.checked)}
                  />
                  <Moon size={13} /> Quiet hours
                </label>
                {quietHoursEnabled && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <input type="time" aria-label="Quiet hours start" value={quietHoursStart} onChange={(e) => setQuietHoursStart(e.target.value)} style={{ padding: '0.24rem 0.42rem', borderRadius: '7px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)' }} />
                    <span>to</span>
                    <input type="time" aria-label="Quiet hours end" value={quietHoursEnd} onChange={(e) => setQuietHoursEnd(e.target.value)} style={{ padding: '0.24rem 0.42rem', borderRadius: '7px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)' }} />
                  </div>
                )}
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', marginInlineStart: 'auto' }}>
                  Reminders:
                  <select
                    value={reminderFrequency}
                    onChange={(e) => setReminderFrequency(e.target.value as NonNullable<CoachPreferences['reminderFrequency']>)}
                    style={{ padding: '0.25rem 0.45rem', borderRadius: '7px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.76rem' }}
                  >
                    <option value="daily">Daily</option>
                    <option value="weekdays">Weekdays</option>
                    <option value="weekly">Weekly</option>
                    <option value="off">Off</option>
                  </select>
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.32rem' }}>
                  <input
                    type="checkbox"
                    checked={notificationsEnabled}
                    onChange={async (e) => {
                      const wantOn = e.target.checked;
                      if (!wantOn) {
                        setNotificationsEnabled(false);
                        return;
                      }
                      const perm = await requestNotificationPermission();
                      setNotifPerm(perm);
                      if (perm === 'granted') {
                        setNotificationsEnabled(true);
                        setNotice('Calm browser reminders enabled (always muted during quiet hours & rest days).');
                      } else {
                        setNotificationsEnabled(false);
                        setNotice('Browser notification permission was not granted.');
                      }
                    }}
                  />
                  Browser alerts
                </label>
                <button type="button" className="btn btn-ghost btn-sm" onClick={handleTestNotification}>
                  <Bell size={12} /> {notifPerm === 'granted' && notificationsEnabled ? 'Test Alert' : 'Enable & Test'}
                </button>
              </div>
              {quietHoursEnabled &&
                isInQuietHours({
                  ...DEFAULT_COACH_PREFERENCES,
                  quietHoursEnabled,
                  quietHoursStart,
                  quietHoursEnd,
                }) && (
                  <div style={{ fontSize: '0.72rem', color: 'var(--brand-forest)' }}>
                    Quiet hours are active right now ({quietHoursStart}–{quietHoursEnd}) — reminders stay silent.
                  </div>
                )}
            </div>

            {/* Default Recall Preference */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>Default Recall Preference for New Reads</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.45rem' }}>
                {(
                  [
                    ['remember', 'Remember Key Ideas', 'Optional spaced recall prompts'],
                    ['reflect', 'Light Reflection', 'Open reflection notes, no schedules'],
                    ['leisure', 'Just Enjoy', 'Pure reading, zero recall prompts'],
                  ] as const
                ).map(([mode, label, sub]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setDefaultReadingMode(mode)}
                    style={{
                      padding: '0.58rem 0.72rem',
                      borderRadius: '10px',
                      border: defaultReadingMode === mode ? '1.5px solid var(--brand-forest)' : '1px solid var(--border-hairline)',
                      background: defaultReadingMode === mode ? 'var(--bg-sage-soft)' : 'var(--bg-paper)',
                      textAlign: 'left',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.15rem',
                    }}
                  >
                    <strong style={{ fontSize: '0.79rem', color: defaultReadingMode === mode ? 'var(--brand-forest)' : 'var(--ink-primary)' }}>{label}</strong>
                    <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>{sub}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: WHAT MEMPA KNOWS ABOUT ME (Transparency, Explicit vs Observed vs Inferred, Confirmation Controls) */}
        {tab === 'memory' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            {/* Transparency & Control Header */}
            <div className="surface-card" style={{ padding: '0.85rem 1rem', background: 'var(--bg-paper)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
              <div style={{ flex: '1 1 250px' }}>
                <div style={{ fontWeight: 700, fontSize: '0.86rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: 'var(--brand-forest)' }}>
                  <ShieldCheck size={15} /> Personal Context Control
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--ink-secondary)', marginBlockStart: '0.15rem', lineHeight: 1.45 }}>
                  Explicit goals are separated from observed reading behavior and inferred patterns. Edit, confirm, delete, or turn off personalization anytime.
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.77rem', fontWeight: 600, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={personalizationEnabled}
                    onChange={(e) => {
                      setPersonalizationEnabled(e.target.checked);
                      onSaveCoachPreferences({ personalizationEnabled: e.target.checked });
                    }}
                  />
                  Personalization {personalizationEnabled ? 'On' : 'Off'}
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.75rem', color: 'var(--ink-secondary)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={state.autoLearnMemory !== false}
                    onChange={(e) => onToggleAutoLearnMemory(e.target.checked)}
                  />
                  Suggest patterns
                </label>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={syncingMemories}
                  onClick={handleRefreshInferredPatterns}
                >
                  {syncingMemories ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />}
                  Check Patterns
                </button>
              </div>
            </div>

            {/* Add Explicitly Shared Memory */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700 }}>Share an explicit goal or preference</div>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                <select
                  aria-label="Memory category"
                  value={newMemoryCategory}
                  onChange={(e) => setNewMemoryCategory(e.target.value as UserMemoryCategory)}
                  style={{ padding: '0.42rem 0.55rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', fontSize: '0.78rem' }}
                >
                  {(Object.keys(CATEGORY_LABELS) as UserMemoryCategory[]).map((cat) => (
                    <option key={cat} value={cat}>{CATEGORY_LABELS[cat]}</option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="e.g., “I want to improve critical thinking” or “I prefer reading in the evening”"
                  value={newMemoryDraft}
                  onChange={(e) => setNewMemoryDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') void handleAddExplicitMemory(); }}
                  style={{ flex: '1 1 220px', padding: '0.44rem 0.68rem', borderRadius: '8px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.82rem' }}
                />
                <button type="button" className={`btn btn-sm ${captureRecording ? 'btn-amber' : ''}`} onClick={handleToggleMemoryVoice} disabled={captureBusy} title="Optional voice capture">
                  {captureRecording ? <Square size={12} /> : <Mic size={13} />}
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleAddExplicitMemory()} disabled={captureBusy || !newMemoryDraft.trim()}>
                  <Plus size={13} /> Add
                </button>
              </div>
            </div>

            {/* Section 1: Explicitly Shared Memories */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--brand-forest)' }}>
                1 · Explicitly Shared by You ({explicitMemories.length})
              </div>
              {explicitMemories.length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', padding: '0.65rem 0.8rem', borderRadius: '9px', background: 'var(--bg-paper)' }}>
                  No explicit goals or preferences saved yet. Add one above so mempa knows what matters to you.
                </div>
              ) : (
                explicitMemories.map((mem) => (
                  <div key={mem.id} style={{ padding: '0.72rem 0.88rem', borderRadius: '10px', background: 'var(--bg-sage-soft)', border: '1px solid rgba(23, 107, 83, 0.2)', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                      <span className="pill pill-sage" style={{ fontSize: '0.66rem' }}>
                        Explicit · {CATEGORY_LABELS[mem.category]}
                      </span>
                      <div style={{ display: 'flex', gap: '0.2rem' }}>
                        <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '0.16rem' }} aria-label="Edit memory" onClick={() => { setEditingMemId(mem.id); setEditingMemText(mem.content); }}>
                          <Pencil size={12} />
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '0.16rem', color: '#a33223' }} aria-label="Delete memory" onClick={() => onDeleteUserMemory(mem.id)}>
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                    {editingMemId === mem.id ? (
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <input
                          type="text"
                          autoFocus
                          value={editingMemText}
                          onChange={(e) => setEditingMemText(e.target.value)}
                          style={{ flex: 1, padding: '0.34rem 0.55rem', borderRadius: '7px', border: '1px solid var(--brand-forest)', background: 'var(--bg-card)', fontSize: '0.82rem' }}
                        />
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => { if (editingMemText.trim()) onUpdateUserMemory(mem.id, { content: editingMemText.trim() }); setEditingMemId(null); }}>
                          Save
                        </button>
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--ink-primary)' }}>{mem.content}</div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Section 2: Observed Reading Behavior (Observations, not personality facts) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--ink-muted)' }}>
                2 · Observed Behavior (Non-Personality Observations · {rhythmObservations.length})
              </div>
              {rhythmObservations.length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', padding: '0.65rem 0.8rem', borderRadius: '9px', background: 'var(--bg-paper)' }}>
                  No behavioral observations yet — after a few reading sessions, mempa summarizes session length, active reading windows, and format patterns here.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.45rem' }}>
                  {rhythmObservations.map((obs) => (
                    <div key={obs.id} style={{ padding: '0.68rem 0.82rem', borderRadius: '9px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)' }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>{obs.label}</div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', marginBlockStart: '0.15rem' }}>{obs.detail}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Section 3: Inferred Patterns (Confidence + Reason + Confirm / Edit / Dismiss) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#824b17' }}>
                3 · Inferred Patterns ({inferredMemories.length})
              </div>
              {inferredMemories.length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', padding: '0.65rem 0.8rem', borderRadius: '9px', background: 'var(--bg-paper)' }}>
                  No inferred patterns right now.
                </div>
              ) : (
                inferredMemories.map((mem) => {
                  const isPending = mem.confirmationStatus === 'pending_confirmation';
                  const confPct = mem.confidence ? `${Math.round(mem.confidence * 100)}% confidence` : 'Inference';
                  return (
                    <div
                      key={mem.id}
                      style={{
                        padding: '0.75rem 0.9rem',
                        borderRadius: '10px',
                        background: isPending ? 'var(--bg-amber-soft)' : 'var(--bg-paper)',
                        border: isPending ? '1px solid rgba(217, 130, 43, 0.34)' : '1px solid var(--border-hairline)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.35rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                        <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
                          <span className={`pill ${isPending ? 'pill-amber' : 'pill-sage'}`} style={{ fontSize: '0.66rem' }}>
                            {isPending ? 'Needs confirmation' : 'Confirmed inference'} · {confPct}
                          </span>
                          <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                            {CATEGORY_LABELS[mem.category]}
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: '0.28rem', alignItems: 'center' }}>
                          {isPending && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              style={{ padding: '0.16rem 0.5rem', fontSize: '0.7rem' }}
                              onClick={() => onUpdateUserMemory(mem.id, { confirmationStatus: 'confirmed' })}
                            >
                              <Check size={11} /> Confirm
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '0.16rem' }}
                            aria-label="Edit inferred pattern"
                            onClick={() => { setEditingMemId(mem.id); setEditingMemText(mem.content); }}
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '0.16rem 0.42rem', fontSize: '0.7rem', color: '#a33223' }}
                            onClick={() => onDeleteUserMemory(mem.id)}
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>

                      {editingMemId === mem.id ? (
                        <div style={{ display: 'flex', gap: '0.35rem' }}>
                          <input
                            type="text"
                            autoFocus
                            value={editingMemText}
                            onChange={(e) => setEditingMemText(e.target.value)}
                            style={{ flex: 1, padding: '0.34rem 0.55rem', borderRadius: '7px', border: '1px solid var(--brand-forest)', background: 'var(--bg-card)', fontSize: '0.82rem' }}
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              if (editingMemText.trim()) {
                                onUpdateUserMemory(mem.id, {
                                  content: editingMemText.trim(),
                                  confirmationStatus: 'confirmed',
                                  provenanceType: 'explicit',
                                });
                              }
                              setEditingMemId(null);
                            }}
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <div style={{ fontSize: '0.85rem', color: 'var(--ink-primary)', lineHeight: 1.48 }}>{mem.content}</div>
                      )}

                      <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                        Why suggested: {mem.sourceExplanation || mem.evidence || 'Pattern detected across recent activity.'}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 3: LANGUAGES, CONNECTED SOURCES, FEEDBACK & BACKUP */}
        {tab === 'preferences' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            {/* Language & Voice Narration Preferences */}
            <div className="surface-card" style={{ padding: '0.9rem 1rem', background: 'var(--bg-paper)', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <div style={{ fontWeight: 600, fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Languages size={15} color="var(--brand-forest)" /> Explanation &amp; Audio Language Preferences
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '0.55rem' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', fontSize: '0.74rem', fontWeight: 600 }}>
                  Explanation / Assistant Language
                  <select value={prefExpLang} onChange={(e) => setPrefExpLang(e.target.value as SupportedLanguageCode)} style={{ padding: '0.4rem 0.5rem', borderRadius: '8px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.8rem' }}>
                    <option value="en-IN">English (Indian)</option>
                    <option value="hi-IN">Hindi / Hinglish</option>
                    <option value="kn-IN">Kannada (ಕನ್ನಡ)</option>
                    <option value="ta-IN">Tamil (தமிழ்)</option>
                    <option value="te-IN">Telugu (తెలుగు)</option>
                    <option value="bn-IN">Bengali (বাংলা)</option>
                    <option value="mr-IN">Marathi (मराठी)</option>
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', fontSize: '0.74rem', fontWeight: 600 }}>
                  Explanation Tone
                  <select value={prefExpStyle} onChange={(e) => setPrefExpStyle(e.target.value as ExplanationStyle)} style={{ padding: '0.4rem 0.5rem', borderRadius: '8px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.8rem' }}>
                    <option value="code-mixed">Everyday / Hinglish</option>
                    <option value="modern-colloquial">Simple Conversational</option>
                    <option value="formal">Literary / Formal</option>
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', fontSize: '0.74rem', fontWeight: 600 }}>
                  Read-Aloud Language
                  <select value={prefAudioLang} onChange={(e) => setPrefAudioLang(e.target.value as SupportedLanguageCode)} style={{ padding: '0.4rem 0.5rem', borderRadius: '8px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.8rem' }}>
                    <option value="en-IN">English (Indian)</option>
                    <option value="hi-IN">Hindi (हिन्दी)</option>
                    <option value="kn-IN">Kannada (ಕನ್ನಡ)</option>
                    <option value="ta-IN">Tamil (தமிழ்)</option>
                    <option value="te-IN">Telugu (తెలుగు)</option>
                    <option value="bn-IN">Bengali (বাংলা)</option>
                    <option value="mr-IN">Marathi (मराठी)</option>
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', fontSize: '0.74rem', fontWeight: 600 }}>
                  Narrator Voice
                  <select value={prefSpeaker} onChange={(e) => setPrefSpeaker(e.target.value)} style={{ padding: '0.4rem 0.5rem', borderRadius: '8px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.8rem' }}>
                    <option value="simran_en_customer">Simran · Warm English</option>
                    <option value="shubh_enhi_ads">Shubh · Crisp English / Hindi</option>
                    <option value="kavya_hi_conversational">Kavya · Natural Hindi</option>
                    <option value="ishita_hi_devotional">Ishita · Calm Storyteller</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Dynamic Collections & Import Shortcuts (zero audiobook inputs) */}
            <div className="surface-card" style={{ padding: '0.85rem 1rem', background: 'var(--bg-paper)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <FolderTree size={15} color="var(--brand-forest)" /> Library Collections
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                  Design or update lightweight folders without duplicating or losing items.
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => { onClose(); onOpenPersonalize(); }}>
                <OrganicThreadMark state="connected" size="sm" /> Personalize Collections
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.5rem' }}>
              {(
                [
                  ['physical', BookOpen, 'Physical Books', 'Manual page & note tracking'],
                  ['pdf', Camera, 'PDFs & Scans', 'Research papers & page photos'],
                  ['url', Globe, 'Web Articles', 'Essays, Substacks & links'],
                  ['kindle', Tablet, 'Kindle & EPUB', 'Clippings, EPUBs & Goodreads'],
                ] as const
              ).map(([mode, Icon, label, sub]) => (
                <button
                  key={mode}
                  type="button"
                  className="surface-card"
                  onClick={() => { onClose(); onLaunchConnector(mode); }}
                  style={{ padding: '0.7rem', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '0.2rem', background: 'var(--bg-paper)' }}
                >
                  <Icon size={15} color="var(--brand-forest)" />
                  <strong style={{ fontSize: '0.8rem' }}>{label}</strong>
                  <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>{sub}</span>
                </button>
              ))}
            </div>

            {/* Optional Enjoyment & Perceived Usefulness Pulse */}
            <div className="surface-card" style={{ padding: '0.85rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>How is mempa helping your reading? (Optional)</div>
                <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
                  {feedbackSent ? `Thanks — logged “${feedbackSent}” locally.` : 'Helps ensure mempa stays calm and useful, never like homework.'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.35rem' }}>
                {(
                  [
                    ['helpful', 'Helpful & calm'],
                    ['okay', 'Okay'],
                    ['friction', 'Feels heavy'],
                  ] as const
                ).map(([rating, label]) => (
                  <button
                    key={rating}
                    type="button"
                    className={`btn btn-sm ${feedbackSent === label ? 'btn-primary' : ''}`}
                    style={{ fontSize: '0.73rem' }}
                    onClick={() => {
                      onLogFeedback(rating);
                      setFeedbackSent(label);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Cloud Sync (Neon Postgres + pgvector), Web Search & Offline Backup */}
            <div className="surface-card" style={{ padding: '0.9rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>Cloud Sync, Semantic Index &amp; Offline Backup</div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                    Local-first storage with automatic Neon Postgres sync &amp; pgvector indexing when configured.
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                  <span
                    className={`pill ${cloudStatus.configured ? 'pill-sage' : 'pill-muted'}`}
                    style={{ fontSize: '0.68rem' }}
                  >
                    {cloudStatus.configured
                      ? `Neon Postgres (${cloudStatus.vectorEnabled ? 'pgvector active' : 'JSON vectors'})`
                      : 'Browser-local (Private)'}
                  </span>
                  <span className="pill pill-muted" style={{ fontSize: '0.68rem' }}>
                    Web Search: {cloudStatus.webSearchProvider}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', padding: '0.55rem 0.7rem', borderRadius: '9px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.75rem', fontWeight: 600, flex: '1 1 200px' }}>
                  Reader Sync ID:
                  <input
                    type="text"
                    value={syncIdDraft}
                    onChange={(e) => setSyncIdDraft(e.target.value)}
                    placeholder="reader-id"
                    style={{ flex: 1, minInlineSize: '110px', padding: '0.26rem 0.5rem', borderRadius: '7px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.76rem' }}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={syncBusy !== null}
                  onClick={() => void handleSyncNow()}
                  title={cloudStatus.configured ? 'Push snapshot & update semantic embeddings in Neon Postgres' : 'Connect DATABASE_URL in Vercel to enable cloud sync'}
                >
                  {syncBusy === 'push' ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />} Sync Now
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={syncBusy !== null || !cloudStatus.configured}
                  onClick={() => void handlePullFromCloud()}
                  title="Restore latest snapshot for this Reader Sync ID from Neon Postgres"
                >
                  {syncBusy === 'pull' ? <Loader2 size={12} className="spin" /> : <Download size={12} />} Pull Cloud
                </button>
              </div>
              {lastSyncedAt && (
                <div style={{ fontSize: '0.71rem', color: 'var(--ink-muted)' }}>
                  Last cloud sync: {new Date(lastSyncedAt).toLocaleString()}
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-sm" onClick={() => exportMempaBackup(state)}>
                  <Download size={13} /> Export JSON
                </button>
                <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                  <Upload size={13} /> Restore
                  <input type="file" accept=".json,application/json" onChange={(e) => handleImportJson(e.target.files?.[0])} style={{ display: 'none' }} />
                </label>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    onResetStarter();
                    setNotice('Restored sample library.');
                  }}
                >
                  <RotateCcw size={13} /> Sample Library
                </button>
              </div>
            </div>
          </div>
        )}

        {notice && (
          <div style={{ padding: '0.58rem 0.82rem', borderRadius: '9px', background: 'var(--bg-sage-soft)', color: '#1b4735', fontSize: '0.8rem', fontWeight: 500 }}>
            {notice}
          </div>
        )}
      </div>

      <div className="dialog-footer">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            onSaveGoal({ targetBooks, dailyGoalMinutes, ritualTime, ritualLabel, defaultReadingMode });
            onSaveCoachPreferences({
              style: coachStyle,
              habitCue,
              quietHoursEnabled,
              quietHoursStart,
              quietHoursEnd,
              reminderFrequency,
              notificationsEnabled,
              personalizationEnabled,
            });
            onSaveLanguagePreferences({
              preferredExplanationLanguage: prefExpLang,
              preferredExplanationStyle: prefExpStyle,
              preferredAudioLanguage: prefAudioLang,
              preferredTtsSpeaker: prefSpeaker,
            });
            onClose();
          }}
        >
          <Save size={14} /> Save Settings
        </button>
      </div>
    </dialog>
  );
}
