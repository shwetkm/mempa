import { setRegion, useRegion, type Region } from '../lib/region';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Download, Loader2, Trash2, Upload, X } from 'lucide-react';
import { chooseAmericanVoice, useAmericanVoice } from '../lib/americanVoice';
import { capturePersonalMemory } from '../lib/sarvamApi';
import { exportMempaBackup } from '../lib/storage';
import { VOICE_CHOICES, voiceChoice } from '../lib/languages';
import { MIN_SESSION } from '../lib/sessionPlan';
import { useT } from '../lib/uiText';
import type { MempaReadState, UserMemory } from '../types/mempa';
import { DailyCall, type DailyCallProps } from './DailyCall';
import { LangToggle } from './LangToggle';
import { PlanBox } from './PlanBox';

const LENGTHS = [5, 10, 20, 30];

type SettingsDialogProps = {
  open: boolean;
  state: MempaReadState;
  /** Guests are never backed up online */
  isGuest: boolean;
  dailyCall: DailyCallProps;
  onClose: () => void;
  /** Minutes a day. null lets Mempa choose. */
  onSetMinutes: (minutes: number | null) => void;
  onSetVoice: (speaker: string) => void;
  onSetAsking: (isOn: boolean) => void;
  onSetLearning: (isOn: boolean) => void;
  onAddUserMemories: (incoming: Array<Omit<UserMemory, 'id' | 'createdAt' | 'updatedAt'>>) => void;
  onUpdateUserMemory: (memoryId: string, patch: Partial<UserMemory>) => void;
  onDeleteUserMemory: (memoryId: string) => void;
  onImportBackup: (next: MempaReadState) => void;
  onDeleteConversations: () => void;
};

/** One short page. Every change counts at once, so there is nothing to save. */
export function SettingsDialog(props: SettingsDialogProps) {
  const { open, state, dailyCall, onClose } = props;
  const t = useT();
  const region = useRegion();
  const american = useAmericanVoice();
  const isAmerican = region === 'us' && american.state !== 'no' && american.state !== 'off';
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setNotice('');
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  const perDay = state.readingPlanner?.minutesPerDay ?? null;
  const sittings = dailyCall.enabled ? dailyCall.times.length : 1;
  const minutes = perDay === null ? null : Math.max(MIN_SESSION, Math.round(perDay / sittings));
  const lengths = minutes === null || LENGTHS.includes(minutes) ? LENGTHS : [...LENGTHS, minutes].sort((a, b) => a - b);
  const isLearning = state.coachPreferences?.personalizationEnabled !== false;
  const memories = (state.userMemories || []).filter((m) => m.confirmationStatus !== 'dismissed');

  const addMemory = async (e: FormEvent) => {
    e.preventDefault();
    const content = draft.trim();
    if (!content || isAdding) return;
    setIsAdding(true);
    // Mempa only sorts it. Without the service it is still worth keeping.
    const memory = await capturePersonalMemory({ thought: content, books: state.books })
      .then((res) => res.memory)
      .catch(() => ({ category: 'taste' as const }));
    props.onAddUserMemories([
      { ...memory, content, evidence: 'Told by the reader', provenanceType: 'explicit', confirmationStatus: 'confirmed', autoLearned: false, pinned: true, confidence: 1 },
    ]);
    setDraft('');
    setIsAdding(false);
  };

  const restore = async (file?: File) => {
    if (!file) return;
    try {
      const saved = JSON.parse(await file.text()) as MempaReadState;
      if (!Array.isArray(saved?.books)) throw new Error('not a backup');
      if (!window.confirm(t('Replace everything here with this copy?', 'Yahan ka sab kuch is copy se badal dein?'))) return;
      props.onImportBackup(saved);
      setNotice(t('Your books are back.', 'Aapki books wapas aa gayi.'));
    } catch {
      setNotice(t('This file is not a Mempa copy.', 'Yeh Mempa ki copy nahi hai.'));
    }
  };

  return (
    <dialog ref={ref} className="mempa-dialog settings" aria-labelledby="settings-title" onClose={onClose} {...({ closedby: 'any' } as Record<string, string>)}>
      <div className="dialog-header">
        <h1 id="settings-title" className="dialog-title">
          {t('Settings', 'Settings')}
        </h1>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t('Close', 'Band karo')}>
          <X size={18} />
        </button>
      </div>

      {open && (
        <div className="dialog-body">
          <PlanBox />
          <section>
            <DailyCall key={dailyCall.times.join()} {...dailyCall} />
          </section>

          <section>
            <h2 id="settings-length">{t('How long each time?', 'Har baar kitni der?')}</h2>
            <div className="settings-chips" role="group" aria-labelledby="settings-length">
              <button type="button" aria-pressed={minutes === null} onClick={() => props.onSetMinutes(null)}>
                {t('Mempa chooses', 'Mempa chune')}
              </button>
              {lengths.map((m) => (
                <button key={m} type="button" aria-pressed={minutes === m} onClick={() => props.onSetMinutes(m * sittings)}>
                  {t(`${m} min`, `${m} min`)}
                </button>
              ))}
            </div>
          </section>

          <section>
            <label>
              <h2>{t('Country', 'Desh')}</h2>
              <select value={region} onChange={(e) => setRegion(e.target.value as Region)}>
                <option value="in">{t('India', 'India')}</option>
                <option value="us">{t('United States', 'United States')}</option>
              </select>
              <small>{t('For dates, prices and phone calls.', 'Dates, prices aur phone calls ke liye.')}</small>
            </label>
          </section>

          <section className="settings-pair">
            <div>
              <h2>{t('Language', 'Bhasha')}</h2>
              <LangToggle />
            </div>
            <label>
              <h2>{t('Mempa’s voice', 'Mempa ki awaaz')}</h2>
              <select
                value={isAmerican ? 'american' : voiceChoice(state.languagePreferences?.preferredTtsSpeaker)}
                onChange={(e) => {
                  if (region === 'us') chooseAmericanVoice(e.target.value === 'american');
                  if (e.target.value !== 'american') props.onSetVoice(e.target.value);
                }}
              >
                {region === 'us' && american.state !== 'no' && <option value="american">{t('American', 'American')}</option>}
                {VOICE_CHOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
              {region === 'us' && (
                <small role="status">
                  {american.state === 'ready'
                    ? t('Ready. It runs on this computer.', 'Taiyaar hai. Isi computer par chalti hai.')
                    : american.state === 'loading'
                      ? t(`Getting ready: ${american.percent}%`, `Taiyaar ho rahi hai: ${american.percent}%`)
                      : american.state === 'waiting'
                        ? t('Downloads once, about 90 MB, when you first talk with Mempa.', 'Mempa se pehli baat par ek baar download hogi, kareeb 90 MB.')
                        : american.state === 'no'
                          ? t('The American voice is not available on this device.', 'American awaaz is device par nahi chalti.')
                          : null}
                </small>
              )}
            </label>
          </section>

          <section>
            <label className="settings-switch">
              <span>
                <b>{t('Ask me what I remember', 'Mujhse poochho kya yaad hai')}</b>
                <small>{t('For books you add from now on.', 'Ab se add ki gayi books ke liye.')}</small>
              </span>
              <input type="checkbox" role="switch" checked={(state.goal.defaultReadingMode || 'remember') === 'remember'} onChange={(e) => props.onSetAsking(e.target.checked)} />
            </label>
          </section>

          <details>
            <summary>{t('What Mempa knows about you', 'Mempa aapke baare mein kya jaanti hai')}</summary>
            <label className="settings-switch">
              <span>
                <b>{t('Let Mempa learn about me', 'Mempa ko mere baare mein seekhne do')}</b>
                <small>{t('It uses this to pick books and explain things your way.', 'Isse woh aapke liye book chunti hai aur aapke tareeke se samjhati hai.')}</small>
              </span>
              <input type="checkbox" role="switch" checked={isLearning} onChange={(e) => props.onSetLearning(e.target.checked)} />
            </label>
            {memories.length > 0 && (
              <ul className="settings-memories">
                {memories.map((m) => (
                  <li key={m.id}>
                    <span>{m.content}</span>
                    {m.confirmationStatus === 'pending_confirmation' && (
                      <button type="button" className="btn btn-sm" onClick={() => props.onUpdateUserMemory(m.id, { confirmationStatus: 'confirmed' })}>
                        <Check size={14} aria-hidden="true" /> {t('That is right', 'Sahi hai')}
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm" aria-label={t(`Forget: ${m.content}`, `Bhool jao: ${m.content}`)} onClick={() => props.onDeleteUserMemory(m.id)}>
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form className="settings-add" onSubmit={addMemory}>
              <input
                type="text"
                value={draft}
                maxLength={300}
                aria-label={t('Tell Mempa something about you', 'Mempa ko apne baare mein kuch batao')}
                placeholder={t('I like short chapters', 'Mujhe chhote chapter pasand hain')}
                onChange={(e) => setDraft(e.target.value)}
              />
              <button type="submit" className="btn" disabled={isAdding || !draft.trim()}>
                {isAdding && <Loader2 size={14} className="spin" />} {t('Add', 'Jodo')}
              </button>
            </form>
          </details>

          <details>
            <summary>{t('Your data', 'Aapka data')}</summary>
            <p>
              {props.isGuest
                ? t('Everything is saved in this browser only.', 'Sab kuch sirf is browser mein save hai.')
                : t('Everything is saved on this device and backed up to your account.', 'Sab kuch is device par save hai, aur aapke account mein backup hota hai.')}
            </p>
            <div className="settings-data">
              <button type="button" className="btn btn-sm" onClick={() => exportMempaBackup(state)}>
                <Download size={15} aria-hidden="true" /> {t('Download a copy', 'Copy download karo')}
              </button>
              <label className="btn btn-sm">
                <Upload size={15} aria-hidden="true" /> {t('Restore a copy', 'Copy wapas lao')}
                <input
                  type="file"
                  className="sr-only"
                  accept=".json,application/json"
                  onChange={(e) => {
                    void restore(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  if (!window.confirm(t('Delete everything you and Mempa have said to each other? What you remember is kept.', 'Aapki aur Mempa ki saari baatein delete karein? Jo yaad hai woh rahega.'))) return;
                  props.onDeleteConversations();
                  setNotice(t('Conversations deleted.', 'Baatein delete ho gayi.'));
                }}
              >
                <Trash2 size={15} aria-hidden="true" /> {t('Delete conversations', 'Baatein delete karo')}
              </button>
            </div>
          </details>
          <p role="status" className="settings-notice">
            {notice}
          </p>
        </div>
      )}
    </dialog>
  );
}
