import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useT, useUiLang } from '../lib/uiText';

const START_VOLUME = 0.5;

/** The film that explains Mempa. It plays with sound where the browser allows it, and otherwise from the first tap on the page. */
export function LandingFilm({ startButton }: { startButton: ReactNode }) {
  const t = useT();
  const lang = useUiLang();
  const film = `${import.meta.env.BASE_URL}landing/film-${lang === 'hi' || lang === 'hinglish' ? 'hi' : 'en'}`;
  const videoRef = useRef<HTMLVideoElement>(null);
  const pausedByReader = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [silent, setSilent] = useState(false);
  const [volume, setVolume] = useState(START_VOLUME);
  const [canSetVolume, setCanSetVolume] = useState(true);
  const [mutedByChoice, setMutedByChoice] = useState(false);
  const wantsSound = useRef(true);
  const [ended, setEnded] = useState(false);

  const start = async (video: HTMLVideoElement, withSound: boolean) => {
    video.muted = !withSound;
    try {
      await video.play();
    } catch (err) {
      // Refused only because of the sound: show it silently until the visitor touches the page.
      if (!withSound || (err as Error).name !== 'NotAllowedError') return;
      video.muted = true;
      await video.play().catch(() => undefined);
    }
    setSilent(video.muted);
  };

  // Plays only while it can be seen, and never by itself for someone who asked for less motion.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setEnded(false);
    video.volume = START_VOLUME;
    setVolume(START_VOLUME);
    // iPhones keep volume on the side buttons and ignore this, so the slider would do nothing there.
    setCanSetVolume(Math.abs(video.volume - START_VOLUME) < 0.01);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) video.pause();
        else if (!calm && !pausedByReader.current && !video.ended) void start(video, wantsSound.current);
      },
      { threshold: 0.4 },
    );
    watcher.observe(video);

    const onFirstTouch = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('.lp-film-bar, .lp-cta')) return stop();
      if (!navigator.userActivation?.hasBeenActive && event.type === 'keydown') return;
      stop();
      if (!wantsSound.current || !video.muted || video.paused) return;
      if (video.currentTime < 20) video.currentTime = 0;
      void start(video, true);
    };
    const events = ['pointerup', 'keydown'];
    const stop = () => events.forEach((name) => window.removeEventListener(name, onFirstTouch));
    events.forEach((name) => window.addEventListener(name, onFirstTouch));
    return () => {
      watcher.disconnect();
      stop();
    };
  }, [film]);

  const play = (fromStart: boolean) => {
    const video = videoRef.current;
    if (!video) return;
    pausedByReader.current = false;
    if (fromStart) video.currentTime = 0;
    setEnded(false);
    void start(video, wantsSound.current);
  };

  const setSound = (on: boolean, level = volume || START_VOLUME) => {
    const video = videoRef.current;
    if (!video) return;
    wantsSound.current = on;
    setMutedByChoice(!on);
    video.volume = level;
    video.muted = !on;
    setVolume(level);
    setSilent(!on);
  };

  const blocked = silent && !mutedByChoice;

  return (
    <section className="lp-film" aria-label={t('A short film about Mempa', 'Mempa ke baare mein chhoti si film')}>
      <video
        key={film}
        ref={videoRef}
        src={`${film}.mp4`}
        poster={`${film}.jpg`}
        width={1080}
        height={1200}
        playsInline
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setEnded(true)}
      />
      {ended && <div className="lp-film-end">{startButton}</div>}
      <div className="lp-film-bar">
        {ended ? (
          <button type="button" className="lp-film-btn" onClick={() => play(true)}>
            <RotateCcw size={18} aria-hidden="true" /> {t('Watch again', 'Phir se dekho')}
          </button>
        ) : (
          <div className="lp-film-volume">
            <button
              type="button"
              className={blocked ? 'lp-film-btn lp-film-sound' : 'lp-film-btn'}
              aria-label={silent ? t('Turn sound on', 'Awaaz chalu karo') : t('Mute', 'Awaaz band karo')}
              onClick={() => setSound(silent)}
            >
              {silent ? <VolumeX size={19} aria-hidden="true" /> : <Volume2 size={19} aria-hidden="true" />}
              {blocked && t('Turn sound on', 'Awaaz chalu karo')}
            </button>
            {canSetVolume && !blocked && (
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={silent ? 0 : Math.round(volume * 100)}
                aria-label={t('Volume', 'Volume')}
                style={{ '--level': `${silent ? 0 : volume * 100}%` } as CSSProperties}
                onChange={(e) => {
                  const level = Number(e.target.value) / 100;
                  if (level) setSound(true, level);
                  else setSound(false, START_VOLUME);
                }}
              />
            )}
          </div>
        )}
        {!ended && (
          <button
            type="button"
            className="lp-film-btn"
            aria-label={playing ? t('Pause', 'Roko') : t('Play', 'Chalao')}
            onClick={() => {
              if (!playing) return play(false);
              pausedByReader.current = true;
              videoRef.current?.pause();
            }}
          >
            {playing ? <Pause size={19} aria-hidden="true" /> : <Play size={19} aria-hidden="true" />}
          </button>
        )}
      </div>
    </section>
  );
}
