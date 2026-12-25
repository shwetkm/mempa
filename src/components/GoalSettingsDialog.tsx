import { useEffect, useId, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarPlus,
  Camera,
  Download,
  FolderTree,
  Globe,
  Languages,
  RotateCcw,
  Save,
  Sparkles,
  Tablet,
  Upload,
  X,
} from 'lucide-react';
import type {
  ExplanationStyle,
  LanguagePreferences,
  MempaReadState,
  ReadingGoal,
  ReadingMode,
  SupportedLanguageCode,
} from '../types/mempa';
import type { ImportSourceTab } from './AddBookDialog';
import { exportMempaBackup } from '../lib/storage';
import { downloadReadingRitualIcs } from '../lib/gamification';

type GoalSettingsDialogProps = {
  open: boolean;
  state: MempaReadState;
  onClose: () => void;
  onSaveGoal: (goalPatch: Partial<ReadingGoal>) => void;
  onSaveLanguagePreferences: (patch: Partial<LanguagePreferences>) => void;
  onImportBackup: (next: MempaReadState) => void;
  onResetStarter: () => void;
  onLaunchConnector: (mode: ImportSourceTab) => void;
  onOpenPersonalize: () => void;
};

const RITUAL_PRESETS = [
  { label: 'Morning chai', time: '07:30' },
  { label: 'Commute', time: '09:00' },
  { label: 'Afternoon break', time: '14:30' },
  { label: 'Before bed', time: '21:00' },
];

export function GoalSettingsDialog({
  open,
  state,
  onClose,
  onSaveGoal,
  onSaveLanguagePreferences,
  onImportBackup,
  onResetStarter,
  onLaunchConnector,
  onOpenPersonalize,
}: GoalSettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  const [targetBooks, setTargetBooks] = useState(state.goal.targetBooks);
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(state.goal.dailyGoalMinutes);
  const [ritualTime, setRitualTime] = useState(state.goal.ritualTime || '21:00');
  const [ritualLabel, setRitualLabel] = useState(state.goal.ritualLabel || 'Before bed');
  const [defaultReadingMode, setDefaultReadingMode] = useState<ReadingMode>(
    state.goal.defaultReadingMode || 'remember',
  );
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
  const [notifStatus, setNotifStatus] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setTargetBooks(state.goal.targetBooks);
      setDailyGoalMinutes(state.goal.dailyGoalMinutes);
      setRitualTime(state.goal.ritualTime || '21:00');
      setRitualLabel(state.goal.ritualLabel || 'Before bed');
      setDefaultReadingMode(state.goal.defaultReadingMode || 'remember');
      setPrefExpLang(state.languagePreferences?.preferredExplanationLanguage || 'hi-IN');
      setPrefExpStyle(state.languagePreferences?.preferredExplanationStyle || 'code-mixed');
      setPrefAudioLang(state.languagePreferences?.preferredAudioLanguage || 'en-IN');
      setPrefSpeaker(state.languagePreferences?.preferredTtsSpeaker || 'simran_en_customer');
      setNotice('');
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, state.goal.targetBooks, state.goal.dailyGoalMinutes, state.goal.ritualTime, state.goal.ritualLabel, state.goal.defaultReadingMode, state.languagePreferences]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => { pressedOutside = isOutside(e); };
    const onUp = (e: PointerEvent) => { if (pressedOutside && isOutside(e)) dialog.close(); };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const handleTestNotification = async () => {
    if (typeof Notification === 'undefined') {
      setNotice('Browser notifications are not supported on this device.');
      return;
    }
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    setNotifStatus(perm);
    if (perm === 'granted') {
      const topBook = state.books[0];
      new Notification(`Mempa Read · ${topBook?.title || 'Reading Reminder'}`, {
        body: topBook?.curiosityHook || 'Ready for 5 calm minutes of reading tonight?',
      });
      setNotice('Sent a sample Curiosity Reminder notification.');
    } else {
      setNotice('Notification permission is disabled in browser settings.');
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
        setNotice(`Restored ${parsed.books.length} books and ${parsed.recalls?.length || 0} saved takeaways!`);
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
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <div>
          <div className="section-kicker">Goals, Daily Ritual &amp; Backup</div>
          <h1 id={titleId} className="dialog-title">
            Reading Habit &amp; Connected Sources
          </h1>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close settings">
          <X size={16} />
        </button>
      </div>

      <div className="dialog-body">
        {/* Reading Goals */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.82rem', fontWeight: 600 }}>
            Yearly Book Goal
            <input
              type="number"
              min={1}
              max={200}
              value={targetBooks}
              onChange={(e) => setTargetBooks(Math.max(1, Number(e.target.value) || 12))}
              style={{ padding: '0.55rem 0.75rem', borderRadius: '10px', border: '1px solid var(--border-strong)' }}
            />
            <span style={{ fontSize: '0.73rem', fontWeight: 400, color: 'var(--ink-muted)' }}>
              {state.goal.booksFinished} books finished · {state.goal.streakFreezes} streak freezes available
            </span>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.82rem', fontWeight: 600 }}>
            Daily Reading Goal (Minutes)
            <input
              type="number"
              min={5}
              max={180}
              value={dailyGoalMinutes}
              onChange={(e) => setDailyGoalMinutes(Math.max(5, Number(e.target.value) || 15))}
              style={{ padding: '0.55rem 0.75rem', borderRadius: '10px', border: '1px solid var(--border-strong)' }}
            />
            <span style={{ fontSize: '0.73rem', fontWeight: 400, color: 'var(--ink-muted)' }}>
              5 active min or 1 recall keeps your daily streak alive
            </span>
          </label>
        </div>

        {/* Default Reading Style Preference */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>Default Recall Preference for New Books</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.5rem' }}>
            {(
              [
                ['remember', 'Remember Key Ideas', 'Spaced recall & intelligent questions'],
                ['reflect', 'Light Reflection', 'Open questions only, no scores'],
                ['leisure', 'Just Enjoy', 'No recall prompts — pure reading'],
              ] as const
            ).map(([mode, label, sub]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setDefaultReadingMode(mode)}
                style={{
                  padding: '0.62rem 0.75rem',
                  borderRadius: '10px',
                  border: defaultReadingMode === mode ? '1.5px solid var(--brand-forest)' : '1px solid var(--border-hairline)',
                  background: defaultReadingMode === mode ? 'var(--bg-sage-soft)' : 'var(--bg-paper)',
                  textAlign: 'left',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.18rem',
                }}
              >
                <strong style={{ fontSize: '0.8rem', color: defaultReadingMode === mode ? 'var(--brand-forest)' : 'var(--ink-primary)' }}>
                  {label}
                </strong>
                <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>{sub}</span>
              </button>
            ))}
          </div>
          <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
            You can always override this per book when adding it or inside the Reader menu.
          </span>
        </div>

        {/* Daily Reading Ritual + Real Calendar Invite (.ics) */}
        <div className="surface-card" style={{ padding: '0.95rem 1.05rem', background: 'var(--bg-paper)', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <CalendarPlus size={15} color="#235D46" /> Daily Reading Ritual
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                Anchor reading to one consistent moment — add a real daily calendar reminder that works even when Mempa is closed.
              </div>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                downloadReadingRitualIcs({
                  timeHHMM: ritualTime,
                  ritualLabel,
                  dailyMinutes: dailyGoalMinutes,
                  bookTitle: state.books[0]?.title,
                });
                setNotice('Downloaded recurring calendar invite (.ics) — open it to add to Apple, Google, or Outlook Calendar.');
              }}
            >
              <CalendarPlus size={13} /> Add to Calendar (.ics)
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            {RITUAL_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className={`btn btn-sm ${ritualLabel === p.label ? 'btn-primary' : ''}`}
                onClick={() => {
                  setRitualLabel(p.label);
                  setRitualTime(p.time);
                }}
              >
                {p.label} ({p.time})
              </button>
            ))}
            <input
              type="time"
              aria-label="Custom ritual time"
              value={ritualTime}
              onChange={(e) => setRitualTime(e.target.value)}
              style={{
                padding: '0.32rem 0.5rem',
                borderRadius: '8px',
                border: '1px solid var(--border-strong)',
                background: 'var(--bg-card)',
                fontSize: '0.78rem',
              }}
            />
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleTestNotification} title={`Browser alerts: ${notifStatus}`}>
              <Bell size={13} /> Test Browser Alert
            </button>
          </div>
        </div>

        {/* Language Preferences (Explanation & Audio Narration) */}
        <div
          className="surface-card"
          style={{
            padding: '0.9rem 1rem',
            background: 'var(--bg-paper)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}
        >
          <div style={{ fontWeight: 600, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Languages size={15} color="var(--brand-forest)" /> Reading &amp; Audio Language Preferences
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.6rem' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.75rem', fontWeight: 600 }}>
              Explanation / Translation Language
              <select
                value={prefExpLang}
                onChange={(e) => setPrefExpLang(e.target.value as SupportedLanguageCode)}
                style={{ padding: '0.42rem 0.55rem', borderRadius: '8px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
              >
                <option value="hi-IN">Hindi / Hinglish</option>
                <option value="en-IN">English (Indian)</option>
                <option value="kn-IN">Kannada (ಕನ್ನಡ)</option>
                <option value="ta-IN">Tamil (தமிழ்)</option>
                <option value="te-IN">Telugu (తెలుగు)</option>
                <option value="bn-IN">Bengali (বাংলা)</option>
                <option value="mr-IN">Marathi (मराठी)</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.75rem', fontWeight: 600 }}>
              Explanation Tone
              <select
                value={prefExpStyle}
                onChange={(e) => setPrefExpStyle(e.target.value as ExplanationStyle)}
                style={{ padding: '0.42rem 0.55rem', borderRadius: '8px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
              >
                <option value="code-mixed">Everyday / Hinglish</option>
                <option value="modern-colloquial">Simple Conversational</option>
                <option value="formal">Literary / Formal</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.75rem', fontWeight: 600 }}>
              Audio Narration Language
              <select
                value={prefAudioLang}
                onChange={(e) => setPrefAudioLang(e.target.value as SupportedLanguageCode)}
                style={{ padding: '0.42rem 0.55rem', borderRadius: '8px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
              >
                <option value="en-IN">English (Indian)</option>
                <option value="hi-IN">Hindi (हिन्दी)</option>
                <option value="kn-IN">Kannada (ಕನ್ನಡ)</option>
                <option value="ta-IN">Tamil (தமிழ்)</option>
                <option value="te-IN">Telugu (తెలుగు)</option>
                <option value="bn-IN">Bengali (বাংলা)</option>
                <option value="mr-IN">Marathi (मराठी)</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.75rem', fontWeight: 600 }}>
              Default Narrator Voice
              <select
                value={prefSpeaker}
                onChange={(e) => setPrefSpeaker(e.target.value)}
                style={{ padding: '0.42rem 0.55rem', borderRadius: '8px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', fontSize: '0.8rem' }}
              >
                <option value="simran_en_customer">Simran · Warm English</option>
                <option value="shubh_enhi_ads">Shubh · Crisp English / Hindi</option>
                <option value="kavya_hi_conversational">Kavya · Natural Hindi</option>
                <option value="ishita_hi_devotional">Ishita · Calm Storyteller</option>
              </select>
            </label>
          </div>
          <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
            You can also override source, explanation, and audio language per book inside the Reader.
          </span>
        </div>

        {/* Dynamic Reading Profile & Collections */}
        <div
          className="surface-card"
          style={{
            padding: '0.9rem 1rem',
            background: 'var(--bg-paper)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.65rem',
          }}
        >
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <FolderTree size={15} color="var(--brand-forest)" /> Reader Profile &amp; Dynamic Collections
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
              Update what kind of reader you are or add new topics anytime — Mempa generates fresh nested collections without losing any saved reads.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              onClose();
              onOpenPersonalize();
            }}
          >
            <Sparkles size={13} /> Personalize Collections
          </button>
        </div>

        {/* Connected Reading Sources */}
        <div>
          <div style={{ fontSize: '0.8rem', fontWeight: 700, marginBlockEnd: '0.5rem' }}>Import Reading Sources</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.55rem' }}>
            {(
              [
                ['kindle', Tablet, 'Amazon Kindle', 'Clippings & Notebook'],
                ['pdf', Camera, 'PDFs & Paperbacks', 'Upload PDF or scan page'],
                ['epub', BookOpen, 'EPUB & Goodreads', 'eBooks, Apple Books, CSV'],
                ['url', Globe, 'Web Articles', 'Substack, essays, blogs'],
              ] as const
            ).map(([mode, Icon, label, sub]) => (
              <button
                key={mode}
                type="button"
                className="surface-card"
                onClick={() => {
                  onClose();
                  onLaunchConnector(mode);
                }}
                style={{
                  padding: '0.75rem',
                  textAlign: 'left',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.25rem',
                  background: 'var(--bg-paper)',
                }}
              >
                <Icon size={16} color="#235D46" />
                <strong style={{ fontSize: '0.82rem' }}>{label}</strong>
                <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>{sub}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Backup */}
        <div className="surface-card" style={{ padding: '0.9rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>Offline Backup</div>
            <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
              Export or restore your shelf, highlights, reading history, and saved takeaways anytime.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => exportMempaBackup(state)}>
              <Download size={13} /> Export
            </button>
            <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={13} /> Restore
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => handleImportJson(e.target.files?.[0])}
                style={{ display: 'none' }}
              />
            </label>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                onResetStarter();
                setNotice('Restored sample shelf.');
              }}
            >
              <RotateCcw size={13} /> Sample Shelf
            </button>
          </div>
        </div>

        {notice && (
          <div style={{ padding: '0.6rem 0.85rem', borderRadius: '10px', background: 'var(--bg-sage-soft)', color: '#1b4735', fontSize: '0.82rem', fontWeight: 500 }}>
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
            onSaveLanguagePreferences({
              preferredExplanationLanguage: prefExpLang,
              preferredExplanationStyle: prefExpStyle,
              preferredAudioLanguage: prefAudioLang,
              preferredTtsSpeaker: prefSpeaker,
            });
            onClose();
          }}
        >
          <Save size={14} /> Save Habit Settings
        </button>
      </div>
    </dialog>
  );
}
