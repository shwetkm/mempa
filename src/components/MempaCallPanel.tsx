import { useProblemText } from './LimitNote';
import { useEffect, useRef, useState, type FormEvent, type MutableRefObject } from 'react';
import { ArrowUp, ChevronDown, ChevronUp, Loader2, Mic, MicOff, Minus, PhoneOff, Plus, Quote, Square, Video, VideoOff, X } from 'lucide-react';
import type { Book, VoiceCompanionTurn } from '../types/mempa';
import type { MempaCall } from '../lib/mempaCall';
import { shortTitle } from '../lib/mempaCall';
import { detectIndicScriptClass } from '../lib/indicTypography';
import type { SessionPlan } from '../lib/sessionPlan';
import { fewerMinutes, moreMinutes } from '../lib/moreTime';
import { playChime } from '../lib/ringtone';
import { hasMetCamera, markCameraMet, type CameraAnswer } from '../lib/cameraChoice';
import { useT } from '../lib/uiText';
import { useOtherWindow, useTabWatch } from '../hooks/useTabWatch';
import { useFocusCamera, type CameraStatus } from '../hooks/useFocusCamera';
import { MempaBookmarkLogo, type CompanionVoiceState } from './MempaCompanionVisuals';
import type { FocusState } from '../lib/focusWatch';
import { CameraTile } from './CameraTile';
import { HIGHLIGHT_EVENT } from '../lib/voiceAgentTools';
import { DailyCall, type DailyCallProps } from './DailyCall';

export type ActiveSession = {
  id: string;
  bookId: string;
  userId: string;
  startedAt: string;
  plannedMinutes: number;
  /** Minutes added on top of the plan while reading */
  extraMinutes: number;
  startPages: number;
  viaCall: boolean;
};

export const ACTIVE_SESSION_KEY = 'mempa_active_session_v1';
/** A dense page can take a while, so only a long silence counts as having stopped. */
const IDLE_MS = 3 * 60_000;
/** Long enough for the gap between Mempa starting to think of a line and saying it */
const INTRO_PAUSE_MS = 4000;
/** Unanswered, "off" means this session only */
const CAMERA_ASK_MS = 30_000;

/** Counts real reading time, and only while the book is in front of the reader. */
function useReadingClock(
  session: ActiveSession | null,
  secondsRef: MutableRefObject<number>,
  isRunning: boolean,
  /** The camera can see someone reading, so a long still page is not absence */
  isSeen: boolean,
  onTimeUp: (readMinutes: number) => void,
) {
  const [seconds, setSeconds] = useState(0);
  const [idle, setIdle] = useState(false);
  const lastActiveRef = useRef(Date.now());
  const announcedRef = useRef('');
  const isSeenRef = useRef(isSeen);
  isSeenRef.current = isSeen;
  const target = session ? (session.plannedMinutes + session.extraMinutes) * 60 : 0;

  useEffect(() => {
    setSeconds(secondsRef.current);
    if (!isRunning || !session) return;
    lastActiveRef.current = Date.now();
    const markActive = () => {
      lastActiveRef.current = Date.now();
      setIdle(false);
    };
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove'] as const;
    events.forEach((e) => window.addEventListener(e, markActive, { passive: true }));
    let previous = Date.now();
    // The first seconds go to finding the line, not reading it.
    const settledAt = secondsRef.current === 0 ? previous + 3000 : previous;
    const timer = window.setInterval(() => {
      const now = Date.now();
      // Browsers slow timers down, so count real time, but never a long sleep.
      const elapsed = Math.min(5, (now - previous) / 1000);
      previous = now;
      if (document.visibilityState !== 'visible' || now < settledAt) return;
      if (isSeenRef.current) {
        lastActiveRef.current = now;
        setIdle(false);
      }
      if (now - lastActiveRef.current > IDLE_MS) {
        setIdle(true);
        return;
      }
      secondsRef.current += elapsed;
      setSeconds(secondsRef.current);
      try {
        window.localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify({ session, seconds: secondsRef.current }));
      } catch {
        // Private mode: a closed tab simply loses this sitting.
      }
    }, 1000);
    return () => {
      window.clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, markActive));
    };
  }, [isRunning, session, secondsRef]);

  const isUp = Boolean(session) && seconds >= target;
  const mark = `${session?.id}:${target}`;
  useEffect(() => {
    if (!isUp || !isRunning || announcedRef.current === mark) return;
    announcedRef.current = mark;
    playChime();
    onTimeUp(Math.round(secondsRef.current / 60));
  }, [isUp, isRunning, mark, onTimeUp, secondsRef]);

  return { seconds, left: Math.max(0, Math.ceil(target - seconds)), idle, isUp };
}

export type CameraSeen = { status: CameraStatus; focus: FocusState; isSettled: boolean };

type MempaCallPanelProps = {
  call: MempaCall;
  book: Book | null;
  session: ActiveSession | null;
  secondsRef: MutableRefObject<number>;
  isBookOpen: boolean;
  isShelfEmpty: boolean;
  extraStep: number;
  turns: VoiceCompanionTurn[];
  voiceState: CompanionVoiceState;
  isMicOn: boolean;
  isSpeechHeard: boolean;
  /** The reader left the page, or has not touched anything for a while */
  onAway: (isAway: boolean) => void;
  micLevel: number;
  partialText: string;
  errorMsg: string | null;
  passage: string;
  onClearPassage: () => void;
  previousWords?: string;
  nextPlan: SessionPlan | null;
  weeklyMinutes: number;
  dailyCall: DailyCallProps;
  onTimeUp: (readMinutes: number) => void;
  /** The camera, or leaving the tab, showed they drifted off */
  onNudge: (focus: FocusState) => void;
  /** What the camera is doing, for the first visit's own steps */
  onCamera?: (seen: CameraSeen) => void;
  /** First time only: say what the camera is for before it starts */
  onCameraIntro: () => void;
  onCameraOff: () => void;
  onCameraChoice: (answer: CameraAnswer) => void;
  onMic: () => void;
  onSend: (text: string) => void;
  /** "Yes, start" */
  onBegin: () => void;
  onMore: (minutes: number) => void;
  onNext: () => void;
  onAnotherQuestion: () => void;
  onNeverAsk: () => void;
  onSwitchBook: () => void;
  onReturn: () => void;
  onHangUp: () => void;
};

/** The whole call in one place. Small while reading, open while talking. */
export function MempaCallPanel(props: MempaCallPanelProps) {
  const { call, book, session, voiceState, isMicOn, turns, passage } = props;
  const t = useT();
  const problemText = useProblemText();
  const [draft, setDraft] = useState('');
  const [showHint, setShowHint] = useState(false);
  /** What the reader picked with − and +, until they add it */
  const [picked, setPicked] = useState<number | null>(null);
  const extra = picked ?? props.extraStep;
  const logRef = useRef<HTMLDivElement>(null);
  const isReading = call.phase === 'reading';
  const isElsewhere = useOtherWindow();
  const [isHidden, setIsHidden] = useState(false);
  useEffect(() => {
    const check = () => setIsHidden(document.visibilityState !== 'visible');
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);

  const [intro, setIntro] = useState<'due' | 'said' | 'done'>(() => 
    // The first visit's ringing screen has already said what the camera is for.
    (hasMetCamera() || call.isTry ? 'done' : 'due'));
  const [cameraNote, setCameraNote] = useState<'blocked' | 'failed' | null>(null);
  const isAskingCamera = call.camera === 'asking';
  const cameraWanted = call.camera === 'on';
  const camera = useFocusCamera(cameraWanted && intro === 'done' && isReading && props.isBookOpen && !isHidden, props.book?.format === 'physical_book', ({ nudge, lostSeconds, focus }) => {
    // Another window is in use: the timer has already stopped, and that has its own reminder.
    if (isElsewhere && !call.isTesting) return;
    // Those seconds were counted before the camera was sure.
    props.secondsRef.current = Math.max(0, props.secondsRef.current - lostSeconds);
    // Someone testing it on purpose should hear it every time.
    if (nudge || call.isTesting) props.onNudge(focus);
  });
  const { onCamera } = props;
  useEffect(() => {
    onCamera?.({ status: camera.status, focus: camera.focus, isSettled: camera.isSettled });
  }, [onCamera, camera.status, camera.focus, camera.isSettled]);
  const isDistracted = camera.status === 'on' && camera.focus !== 'here';
  const [isLongGone, setIsLongGone] = useState(false);
  useEffect(() => {
    setIsLongGone(false);
    if (!isDistracted) return;
    const timer = window.setTimeout(() => setIsLongGone(true), IDLE_MS);
    return () => window.clearTimeout(timer);
  }, [isDistracted]);
  const { onCameraChoice } = props;
  useEffect(() => {
    if (camera.status !== 'blocked' && camera.status !== 'failed') return;
    setCameraNote(camera.status);
    // Saying no to the browser is a no. Asking again every session would be nagging.
    onCameraChoice(camera.status === 'blocked' && !call.isTry ? 'always' : 'session');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera.status]);
  useEffect(() => {
    if (!isAskingCamera) return;
    const timer = window.setTimeout(() => onCameraChoice('session'), CAMERA_ASK_MS + (voiceState === 'speaking' ? CAMERA_ASK_MS : 0));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAskingCamera, voiceState]);
  const toggleCamera = () => {
    setCameraNote(null);
    if (cameraWanted) props.onCameraOff();
    else {
      markCameraMet();
      setIntro('done');
      onCameraChoice('keep');
    }
  };
  const cameraProblem =
    cameraNote === 'blocked'
      ? t('The camera is blocked, so Mempa will read along without it. To use it, allow it in the address bar.', 'Camera blocked hai, toh Mempa uske bina saath rahegi. Chahiye toh address bar mein allow karo.')
      : cameraNote === 'failed'
        ? t('Camera mode could not start here. Reading works the same without it.', 'Camera mode yahan shuru nahi hua. Padhna waise hi chalega.')
        : '';

  const isBusy = voiceState === 'thinking';
  const isMempaBusy = isBusy || voiceState === 'speaking';
  // An open mic alone should not cover the page. The answer stays up a little, to be read.
  const [isLingering, setIsLingering] = useState(false);
  useEffect(() => {
    if (isMempaBusy) {
      setIsLingering(true);
      return;
    }
    const timer = window.setTimeout(() => setIsLingering(false), call.isTesting ? 1500 : 8000);
    return () => window.clearTimeout(timer);
  }, [isMempaBusy, call.isTesting]);
  const canIntroduce = isReading && props.isBookOpen && cameraWanted && !isMempaBusy;
  const { onCameraIntro } = props;
  useEffect(() => {
    if (!canIntroduce || intro === 'done') return;
    const timer = window.setTimeout(
      () => {
        if (intro === 'due') {
          onCameraIntro();
          setIntro('said');
        } else {
          markCameraMet();
          setIntro('done');
        }
      },
      intro === 'due' ? 1200 : INTRO_PAUSE_MS,
    );
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canIntroduce, intro]);
  // Talking is not reading, so the clock waits until the answer is over.
  const isConversing = isMempaBusy || isLingering;
  const heardAtRef = useRef(0);
  useEffect(() => {
    if (props.isSpeechHeard) heardAtRef.current = Date.now();
  }, [props.isSpeechHeard]);
  const { secondsRef } = props;
  useEffect(() => {
    // Real words, so the seconds spent saying them come off too. Room noise never gets this far.
    if (!isBusy || !heardAtRef.current) return;
    const spoken = Math.min(30, (Date.now() - heardAtRef.current) / 1000);
    heardAtRef.current = 0;
    if (isReading) secondsRef.current = Math.max(0, secondsRef.current - spoken);
  }, [isBusy, isReading, secondsRef]);
  useEffect(() => {
    document.documentElement.toggleAttribute('data-mempa-talking', isConversing);
    return () => document.documentElement.removeAttribute('data-mempa-talking');
  }, [isConversing]);

  const clock = useReadingClock(
    session,
    props.secondsRef,
    isReading && props.isBookOpen && !isElsewhere && !isDistracted && !isConversing && !isAskingCamera && intro !== 'said',
    camera.status === 'on',
    props.onTimeUp,
  );

  useTabWatch(
    // The camera's own permission question also takes the focus away.
    (isHidden || (isElsewhere && camera.status !== 'loading')) && isReading && Boolean(session) && props.isBookOpen && !clock.isUp,
    t('Paused. Come back when you like', 'Ruka hua hai. Jab mann ho, aa jaana'),
    () => props.onNudge('away'),
  );

  const isWaitingForReply = /[?？]\s*["”’)]*\s*$/.test([...turns].reverse().find((x) => x.role === 'mempa')?.text.trim() || '');
  const isTalking = isMempaBusy || isLingering || (isMicOn && isWaitingForReply);

  // After marking a line by voice, step aside so the reader can see it. The next thing said opens the panel again.
  const [markedAt, setMarkedAt] = useState(0);
  useEffect(() => {
    const onMarked = () => setMarkedAt(Date.now());
    window.addEventListener(HIGHLIGHT_EVENT, onMarked);
    return () => window.removeEventListener(HIGHLIGHT_EVENT, onMarked);
  }, []);
  const isShowingMark = markedAt > 0 && !turns.some((x) => x.role !== 'mempa' && Date.parse(x.createdAt) > markedAt);

  const isAway = isReading && (isHidden || isElsewhere || clock.idle || isLongGone || !props.isBookOpen);
  const wasAwayRef = useRef(false);
  useEffect(() => {
    if (wasAwayRef.current === isAway) return;
    wasAwayRef.current = isAway;
    props.onAway(isAway);
  }, [isAway, props]);
  const wantsOpen = !isReading || (isTalking && !isShowingMark) || (clock.isUp && !call.isTry) || Boolean(passage) || isAskingCamera || (intro === 'said' && cameraWanted) || Boolean(cameraProblem);
  // Folded by hand, it stays small until they open it again or something new needs an answer.
  const step = [call.phase, clock.isUp, isAskingCamera, cameraProblem, props.errorMsg, passage].join('|');
  const [foldedStep, setFoldedStep] = useState<string | null>(null);
  const isFolded = wantsOpen && foldedStep === step;
  const isOpen = wantsOpen && !isFolded;
  const callTurns = turns.filter((turn) => turn.createdAt >= call.openedAt).slice(call.phase === 'done' ? -2 : -4);
  const lastId = callTurns[callTurns.length - 1]?.id;

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [lastId, isOpen, props.partialText]);
  useEffect(() => setShowHint(false), [call.question]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    props.onSend(text);
  };

  const clockText = `${Math.floor(clock.left / 60)}:${String(clock.left % 60).padStart(2, '0')}`;
  const readMinutes = Math.max(1, Math.round((call.record?.readMinutes ?? clock.seconds / 60) || 0));
  const status =
    voiceState === 'speaking'
      ? t('Mempa is speaking', 'Mempa bol rahi hai')
      : isBusy
        ? call.phase === 'recall'
          ? t('Checking with the book…', 'Book se mila rahi hoon…')
          : t('One moment…', 'Ek second…')
        : isMicOn && !isDistracted && (!isReading || isTalking)
          ? t('Listening', 'Sun rahi hoon')
          : call.phase === 'chat'
            ? t('Ask me anything', 'Kuch bhi poochho')
          : call.phase === 'recall'
            ? t('Your turn', 'Ab aap bataiye')
            : call.phase === 'done'
              ? t('Finished', 'Ho gaya')
              : !props.isBookOpen
                ? t('Paused', 'Ruka hua hai')
                : isAskingCamera
                  ? t('Camera is off', 'Camera band hai')
                : isElsewhere && !clock.isUp
                  ? t('Paused. Come back when you like', 'Ruka hua hai. Jab mann ho, aa jaana')
                : isDistracted
                  ? camera.focus === 'phone'
                    ? t('Paused. Phone in hand?', 'Ruka hua hai. Phone haath mein hai?')
                    : camera.focus === 'away'
                      ? t('Paused. Come back when you like', 'Ruka hua hai. Jab mann ho, aa jaana')
                      : camera.focus === 'asleep'
                        ? t('Paused. Eyes closed?', 'Ruka hua hai. Aankhein band hain?')
                        : t('Paused. Eyes off the page?', 'Ruka hua hai. Nazar page se hati?')
                : clock.isUp
                  ? t(`${readMinutes} minutes done`, `${readMinutes} minute ho gaye`)
                  : clock.idle
                    ? t('Paused. Still reading?', 'Ruka hua hai. Padh rahe ho?')
                    : t(`${clockText} left`, `${clockText} baaki`);

  const { outcome } = call;
  const suggestions = props.isShelfEmpty
    ? [t('I want to add a book', 'Mujhe ek book add karni hai'), t('How does this work?', 'Yeh kaise kaam karta hai?')]
    : [
        t('What should I read now?', 'Abhi kya padhun?'),
        t('Call me every day to read', 'Mujhe roz padhne ke liye call karo'),
        t('Ask me what I remember', 'Mujhse poochho kya yaad hai'),
      ];
  return (
    <>
    <section
      className="call-panel"
      data-open={isOpen}
      data-folded={isFolded}
      data-reader={props.isBookOpen}
      aria-label={t('Call with Mempa', 'Mempa ke saath call')}
    >
      <header>
        {/* Showing the picture is the honest way to say the camera is on. */}
        <CameraTile videoRef={camera.videoRef} isOn={camera.status === 'on'} />
        <span className="call-panel-logo" hidden={camera.status === 'on'} data-live={isTalking} aria-hidden="true">
          {camera.status === 'loading' ? <Loader2 size={18} className="spin" /> : <MempaBookmarkLogo size={22} />}
        </span>
        <span className="call-panel-status" role="status">
          {status}
        </span>
        {!isOpen && (!isReading || props.isBookOpen) && (
          <button type="button" className="call-panel-mic"
            data-live={isMicOn}
            aria-pressed={isMicOn}
            aria-label={isFolded ? (isMicOn ? t('Turn the mic off', 'Mic band karo') : t('Talk to Mempa', 'Mempa se bolo')) : undefined}
            title={isMicOn ? t('Mempa can hear you. Tap to turn the mic off.', 'Mempa sun sakti hai. Mic band karne ke liye tap karo.') : undefined}
            onClick={props.onMic}
          >
            {props.isMicOn ? (
              <>
                <Mic size={16} aria-hidden="true" /> {props.isSpeechHeard ? t('Hearing you', 'Sun rahi hoon') : t('Mic on', 'Mic on')}
              </>
            ) : (
              <>
                <MicOff size={16} aria-hidden="true" /> {t('Ask', 'Poochho')}
              </>
            )}
          </button>
        )}
        {isReading && props.isBookOpen && (
          <button
            type="button"
            className="call-panel-end"
            aria-pressed={cameraWanted}
            onClick={toggleCamera}
            aria-label={cameraWanted ? t('Turn the camera off', 'Camera band karo') : t('Let Mempa see when I drift off', 'Dhyan bhatke toh Mempa dekhe')}
            title={cameraWanted ? t('Turn the camera off', 'Camera band karo') : t('Let Mempa see when I drift off', 'Dhyan bhatke toh Mempa dekhe')}
          >
            {cameraWanted ? <Video size={18} /> : <VideoOff size={18} />}
          </button>
        )}
        {!props.isBookOpen && isReading && (
          <button type="button" className="btn btn-sm" onClick={props.onReturn}>
            {t('Back to the book', 'Book par wapas')}
          </button>
        )}
        {isReading && !clock.isUp && !call.isTry && (
          <button type="button" className="btn btn-sm call-panel-stop" onClick={props.onNext}>
            {t('Stop here', 'Bas yahin')}
          </button>
        )}
        {wantsOpen && (
          <button
            type="button"
            className="call-panel-end"
            aria-expanded={isOpen}
            onClick={() => setFoldedStep(isFolded ? null : step)}
            aria-label={isFolded ? t('Open Mempa', 'Mempa ko kholo') : t('Make Mempa small', 'Mempa ko chhota karo')}
            title={isFolded ? t('Open Mempa', 'Mempa ko kholo') : t('Make Mempa small', 'Mempa ko chhota karo')}
          >
            {isFolded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
        )}
        {!isReading && (
          <button type="button" className="call-panel-end" onClick={props.onHangUp} aria-label={call.phase === 'chat' ? t('Close', 'Band karo') : t('End the call', 'Call band karo')}>
            {call.phase === 'done' || call.phase === 'chat' ? <X size={18} /> : <PhoneOff size={17} />}
          </button>
        )}
      </header>

      {isOpen && (
        <>
          {cameraProblem && (
            <p className="recall-error" role="alert">
              {cameraProblem}{' '}
              <button type="button" className="recall-link" onClick={() => setCameraNote(null)}>
                {t('Okay', 'Theek hai')}
              </button>
            </p>
          )}
          {call.phase === 'chat' && callTurns.length === 0 && !isBusy && (
            <div className="call-panel-links">
              {suggestions.map((line) => (
                <button key={line} type="button" className="btn btn-sm" onClick={() => props.onSend(line)}>
                  {line}
                </button>
              ))}
            </div>
          )}
          <div ref={logRef} className="call-panel-log" aria-live="polite">
            {callTurns.map((turn) => (
              <p key={turn.id} data-role={turn.role} className={detectIndicScriptClass(turn.text)}>
                {turn.text}
              </p>
            ))}
            {props.partialText && <p data-role="user">{props.partialText}…</p>}
          </div>

          {outcome && outcome.verdict !== 'incorrect' && (
            <p className="call-panel-saved">
              {outcome.nextReviewDays === 1
                ? t('Saved in your words. Mempa will ask again tomorrow.', 'Aapke shabdon mein save. Mempa kal phir poochhegi.')
                : t(
                    `Saved in your words. Mempa will ask again in ${outcome.nextReviewDays} days.`,
                    `Aapke shabdon mein save. Mempa ${outcome.nextReviewDays} din baad phir poochhegi.`,
                  )}
            </p>
          )}

          {call.phase === 'done' && call.record && props.nextPlan && (
            <div className="call-panel-summary">
              <p>
                <b>
                  {t(`${readMinutes} ${readMinutes === 1 ? 'minute' : 'minutes'} today`, `Aaj ${readMinutes} minute`)}
                  {call.record.pagesRead > 0 && t(`, ${call.record.pagesRead} pages`, `, ${call.record.pagesRead} page`)}
                </b>
                {'. '}
                {t(`${props.weeklyMinutes} this week.`, `Is hafte ${props.weeklyMinutes}.`)}
              </p>
              <p>
                <b>{t(`Next time: ${props.nextPlan.minutes} minutes.`, `Agli baar: ${props.nextPlan.minutes} minute.`)}</b>{' '}
                {t(...props.nextPlan.reason)}
              </p>
              {props.nextPlan.suggestSwitch && (
                <p>
                  {t('This book keeps losing you. That is fine.', 'Yeh book baar baar chhoot rahi hai. Koi baat nahi.')}{' '}
                  <button type="button" className="recall-link" onClick={props.onSwitchBook}>
                    {t('Pick another one', 'Doosri chuno')}
                  </button>
                </p>
              )}
              <DailyCall {...props.dailyCall} />
            </div>
          )}

          {isAskingCamera && (
            <div className="call-panel-choices">
              <button type="button" className="btn" onClick={() => onCameraChoice('session')}>
                {t('Off for this session', 'Sirf is session mein band')}
              </button>
              <button type="button" className="btn" onClick={() => onCameraChoice('always')}>
                {t('Off until I turn it on', 'Jab tak main on na karun')}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => onCameraChoice('keep')}>
                {t('Keep it on', 'On rehne do')}
              </button>
            </div>
          )}

          {props.errorMsg && (
            <p className="recall-error" role="alert">
              {problemText(props.errorMsg)}
            </p>
          )}

          {passage && (
            <p className="call-panel-passage">
              <Quote size={13} aria-hidden="true" />
              <span>{passage.length > 120 ? `${passage.slice(0, 120)}…` : passage}</span>
              <button type="button" className="call-panel-end" onClick={props.onClearPassage} aria-label={t('Remove this passage', 'Yeh hissa hatao')}>
                <X size={14} />
              </button>
            </p>
          )}

          {call.phase === 'recall' && (
            <div className="call-panel-links">
              {props.previousWords &&
                (showHint ? (
                  <p>
                    {t('Last time you said:', 'Pichhli baar aapne kaha tha:')} “{props.previousWords}”
                  </p>
                ) : (
                  <button type="button" className="recall-link" onClick={() => setShowHint(true)}>
                    {t('What did I say last time?', 'Pichhli baar kya kaha tha?')}
                  </button>
                ))}
              <button type="button" className="recall-link" onClick={props.onAnotherQuestion} disabled={isBusy}>
                {t('Another question', 'Doosra sawaal')}
              </button>
              <button type="button" className="recall-link" onClick={props.onNext}>
                {t('Skip', 'Rehne do')}
              </button>
              {!call.isTry && (
                <button type="button" className="recall-link" onClick={props.onNeverAsk}>
                  {t(`Never ask about ${book ? shortTitle(book.title) : 'this book'}`, 'Is book par kabhi mat poochho')}
                </button>
              )}
            </div>
          )}

          {(call.phase === 'opening' || (call.phase === 'done' && call.offeredTime)) && !isBusy && (
            <div className="call-panel-choices">
              {!call.isTry && (
                <button type="button" className="btn" onClick={() => props.onSend(call.phase === 'opening' ? 'Later' : 'No')}>
                  {call.phase === 'opening' ? t('Later', 'Baad mein') : t('No', 'Nahi')}
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={() => (call.phase === 'opening' ? props.onBegin() : props.onSend('Yes'))}>
                {call.phase === 'opening' ? t('Yes, start', 'Haan, shuru karo') : t('Yes, every day', 'Haan, roz')}
              </button>
            </div>
          )}

          {isReading && clock.isUp && !call.isTry && !isBusy && !isAskingCamera && (
            <div className="call-panel-choices">
              <div className="call-panel-more">
                <button
                  type="button"
                  disabled={fewerMinutes(extra) === extra}
                  onClick={() => setPicked(fewerMinutes(extra))}
                  aria-label={`− ${t(`${fewerMinutes(extra)} more minutes`, `${fewerMinutes(extra)} minute aur`)}`}
                >
                  <Minus size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPicked(null);
                    props.onMore(extra);
                  }}
                >
                  {t(`${extra} more minutes`, `${extra} minute aur`)}
                </button>
                <button
                  type="button"
                  disabled={moreMinutes(extra) === extra}
                  onClick={() => setPicked(moreMinutes(extra))}
                  aria-label={`+ ${t(`${moreMinutes(extra)} more minutes`, `${moreMinutes(extra)} minute aur`)}`}
                >
                  <Plus size={18} aria-hidden="true" />
                </button>
              </div>
              <button type="button" className="btn btn-primary" onClick={props.onNext}>
                {t('Done for today', 'Aaj ke liye bas')}
              </button>
            </div>
          )}

          <form onSubmit={submit}>
            <button
              type="button"
              className="call-panel-talk"
              data-live={isMicOn}
              onClick={props.onMic}
              aria-label={
                voiceState === 'speaking' || isBusy
                  ? t('Stop Mempa', 'Mempa ko roko')
                  : isMicOn
                    ? t('Turn the mic off', 'Mic band karo')
                    : t('Talk to Mempa', 'Mempa se bolo')
              }
              style={isMicOn ? { boxShadow: `0 0 0 ${Math.round(3 + props.micLevel * 12)}px rgba(253, 111, 73, 0.3)` } : undefined}
            >
              {isBusy ? <Loader2 size={20} className="spin" /> : voiceState === 'speaking' ? <Square size={16} /> : <Mic size={20} />}
            </button>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                call.phase === 'recall' ? t('Say it, or type it', 'Bolo, ya type karo') : t('Or type here', 'Ya yahan type karo')
              }
              aria-label={t('Message Mempa', 'Mempa ko likho')}
            />
            {draft.trim() && (
              <button type="submit" className="call-panel-send" aria-label={t('Send', 'Bhejo')}>
                <ArrowUp size={17} />
              </button>
            )}
          </form>
        </>
      )}
    </section>
    </>
  );
}
