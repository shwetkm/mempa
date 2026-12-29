import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowUp, Mic, MicOff, Phone, PhoneOff } from 'lucide-react';
import { AlwaysOnVoiceMonitor, type RecordedAudio } from '../lib/audioRecorder';
import { saveWish } from '../lib/landingWish';
import { startRinging } from '../lib/ringtone';
import { SpeechPlayer } from '../lib/speechPlayer';
import { useT, useUiLang, voiceLangOf } from '../lib/uiText';
import { landingHello } from '../lib/landingHello';
import { spokenTime } from '../lib/mempaCall';
import { CalendarButtons } from './CalendarButtons';
import { MempaBookmarkLogo } from './MempaCompanionVisuals';

type Turn = { role: 'mempa' | 'user'; text: string };
type Phase = 'ringing' | 'talking' | 'ended';
type Reply = {
  transcript?: string;
  reply?: string;
  book?: string | null;
  time?: string | null;
  done?: boolean;
  audioBase64?: string | null;
  error?: string;
};

/** Someone who wanders off should not leave a mic open on a homepage. */
const MAX_CALL_MS = 100_000;

/** The homepage explains itself by calling you. */
export function LandingCall({ startButton }: { startButton: ReactNode }) {
  const t = useT();
  const lang = useUiLang();
  const [phase, setPhase] = useState<Phase>('ringing');
  const [status, setStatus] = useState<'speaking' | 'listening' | 'thinking' | 'typing'>('speaking');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [wish, setWish] = useState<{ book: string | null; time: string | null }>({ book: null, time: null });
  const [problem, setProblem] = useState('');
  const [draft, setDraft] = useState('');
  const turnsRef = useRef<Turn[]>([]);
  const wishRef = useRef(wish);
  const monitorRef = useRef<AlwaysOnVoiceMonitor | null>(null);
  const playerRef = useRef<SpeechPlayer | null>(null);
  const liveRef = useRef(false);
  const logRef = useRef<HTMLDivElement>(null);

  const add = (turn: Turn) => {
    turnsRef.current = [...turnsRef.current, turn];
    setTurns(turnsRef.current);
  };

  const release = useCallback(() => {
    liveRef.current = false;
    playerRef.current?.stop();
    playerRef.current = null;
    const monitor = monitorRef.current;
    monitorRef.current = null;
    void monitor?.destroy();
  }, []);

  const end = useCallback(() => {
    release();
    saveWish(wishRef.current);
    setPhase('ended');
  }, [release]);

  useEffect(() => release, [release]);
  useEffect(() => {
    if (phase !== 'talking') return;
    const timer = window.setTimeout(end, MAX_CALL_MS);
    return () => window.clearTimeout(timer);
  }, [phase, end]);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [turns, status]);

  const listen = () => {
    if (monitorRef.current) {
      monitorRef.current.setMode('listening');
      setStatus('listening');
    } else setStatus('typing');
  };

  const speak = async (audioBase64: string) => {
    setStatus('speaking');
    monitorRef.current?.setMode('muted');
    const player = new SpeechPlayer(audioBase64);
    playerRef.current = player;
    await new Promise<void>((resolve) => {
      player.onended = resolve;
      player.play().catch(() => resolve());
    });
  };

  const send = async (input: { audioBase64?: string; text?: string }) => {
    monitorRef.current?.setMode('muted');
    setStatus('thinking');
    setProblem('');
    const before = turnsRef.current;
    if (input.text) add({ role: 'user', text: input.text });
    let data: Reply = {};
    try {
      const resp = await fetch('/api/landing/call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...input, turns: before }),
      });
      data = await resp.json().catch(() => ({ error: 'failed' }));
    } catch {
      data = { error: 'failed' };
    }
    if (!liveRef.current) return;

    if (data.error) {
      setProblem(
        data.error === 'limit' || data.error === 'unavailable'
          ? t('That is all the calls for today. The full app is open, though.', 'Aaj ke calls ho gaye. Par poori app khuli hai.')
          : t('I lost you for a moment. Say that again?', 'Ek second awaaz chali gayi. Phir se bolenge?'),
      );
      if (data.error === 'limit' || data.error === 'unavailable') end();
      else listen();
      return;
    }
    if (!data.reply) {
      listen();
      return;
    }
    if (!input.text && data.transcript) add({ role: 'user', text: data.transcript });
    add({ role: 'mempa', text: data.reply });
    wishRef.current = { book: data.book || wishRef.current.book, time: data.time || wishRef.current.time };
    setWish(wishRef.current);
    // Kept as they go, in case they leave before the goodbye.
    saveWish(wishRef.current);
    if (data.audioBase64) await speak(data.audioBase64);
    if (!liveRef.current) return;
    if (data.done) end();
    else listen();
  };
  const sendRef = useRef(send);
  sendRef.current = send;

  const answer = async () => {
    liveRef.current = true;
    setPhase('talking');
    setStatus('speaking');
    const hello = landingHello(voiceLangOf(lang));
    add({ role: 'mempa', text: hello.text });

    const greeting = fetch(`${import.meta.env.BASE_URL}landing/${hello.file}`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('missing'))))
      .then((buffer) => {
        let binary = '';
        for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
        return speak(btoa(binary));
      })
      .catch(() => undefined);

    const monitor = new AlwaysOnVoiceMonitor();
    const mic = monitor
      .start(
        {
          isAwaitingAnswer: () => true,
          onSpeechEnd: (audio: RecordedAudio) => void sendRef.current({ audioBase64: audio.base64 }),
          onShortSound: (audio: RecordedAudio) => void sendRef.current({ audioBase64: audio.base64 }),
        },
        { silenceMs: 1100, minSpeechMs: 180 },
      )
      .then(() => {
        if (!liveRef.current) return void monitor.destroy();
        monitor.setMode('muted');
        monitorRef.current = monitor;
      })
      .catch(() => undefined);
    await Promise.all([greeting, mic]);
    if (liveRef.current) listen();
  };

  // Browsers keep this silent until the visitor has touched the page, which is the polite default anyway.
  useEffect(() => {
    if (phase !== 'ringing') return;
    let stop: (() => void) | null = null;
    const ring = () => {
      stop ??= startRinging();
      window.setTimeout(() => stop?.(), 6000);
    };
    window.addEventListener('pointerdown', ring, { once: true });
    return () => {
      window.removeEventListener('pointerdown', ring);
      stop?.();
    };
  }, [phase]);

  if (phase === 'ringing') {
    return (
      <section className="lp-call" data-phase="ringing" aria-labelledby="lp-call-title">
        <span className="lp-call-logo">
          <MempaBookmarkLogo size={52} />
        </span>
        <h2 id="lp-call-title">{t('Mempa is calling', 'Mempa ka call')}</h2>
        <p>{t('Tell Mempa what you have been meaning to read.', 'Mempa ko batao, kya padhna reh gaya hai.')}</p>
        <button type="button" className="call-answer" onClick={() => void answer()}>
          <Phone size={20} aria-hidden="true" /> {t('Answer', 'Uthao')}
        </button>
        <small>{t('A one-minute demo on this page, not a phone call. Speak or type.', 'Isi page par ek minute ka demo, phone call nahi. Bolo ya type karo.')}</small>
      </section>
    );
  }

  const label =
    phase === 'ended'
      ? t('Call ended', 'Call khatam')
      : {
          speaking: t('Mempa is speaking', 'Mempa bol rahi hai'),
          listening: t('Your turn, just speak', 'Ab aap boliye'),
          thinking: t('One moment…', 'Ek second…'),
          typing: t('Mic is off, type below', 'Mic band hai, neeche type karo'),
        }[status];

  return (
    <section className="lp-call" data-phase={phase} aria-label={t('Call with Mempa', 'Mempa ke saath call')}>
      <header>
        <span role="status">
          {phase === 'talking' && (status === 'typing' ? <MicOff size={15} aria-hidden="true" /> : <Mic size={15} aria-hidden="true" />)}
          {label}
        </span>
        {phase === 'talking' && (
          <button type="button" onClick={end} aria-label={t('End the call', 'Call band karo')}>
            <PhoneOff size={18} />
          </button>
        )}
      </header>
      <div ref={logRef} className="lp-call-log" aria-live="polite">
        {turns.map((turn, i) => (
          <p key={i} data-role={turn.role}>
            {turn.text}
          </p>
        ))}
      </div>
      {problem && <p className="lp-call-problem">{problem}</p>}
      {phase === 'ended' ? (
        <div className="lp-call-next">
          {wish.book && (
            <p>
              <b>{wish.book}</b>
              {wish.time && ` · ${t(
                  `every day at ${spokenTime(wish.time, lang === 'hinglish' ? 'en' : lang)}`,
                  `roz ${spokenTime(wish.time, 'en')}`,
                )}`}
            </p>
          )}
          {wish.time && <CalendarButtons times={[wish.time]} />}
          {startButton}
        </div>
      ) : (
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            const text = draft.trim();
            if (!text || status === 'thinking') return;
            playerRef.current?.stop();
            setDraft('');
            void send({ text });
          }}
        >
          <input
            value={draft}
            maxLength={300}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t('Or type here', 'Ya yahan type karo')}
            aria-label={t('Message Mempa', 'Mempa ko likho')}
          />
          <button type="submit" aria-label={t('Send', 'Bhejo')} disabled={!draft.trim()}>
            <ArrowUp size={18} />
          </button>
        </form>
      )}
    </section>
  );
}
