import { useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { Scaling } from 'lucide-react';
import { useT } from '../lib/uiText';

const SIZE_KEY = 'mempa_camera_size_v2';
const MIN = 44;
const START = window.innerWidth < 700 ? 44 : 52;
const LARGE = 220;
/** From here on it is a picture to look at, not a badge in the bar */
const ROOMY = 90;
const maxWidth = () => Math.max(MIN, Math.min(320, Math.round(window.innerWidth * 0.6)));
const clamp = (width: number) => Math.round(Math.min(maxWidth(), Math.max(MIN, width)));

/** The reader's own picture, at the start of Mempa's bar. Drag to resize, tap to switch between small and large. */
export function CameraTile({ videoRef, isOn }: { videoRef: RefObject<HTMLVideoElement | null>; isOn: boolean }) {
  const t = useT();
  const [width, setWidth] = useState(() => {
    try {
      return clamp(Number(window.localStorage.getItem(SIZE_KEY)) || START);
    } catch {
      return START;
    }
  });
  const drag = useRef<{ x: number; y: number; width: number; moved: boolean } | null>(null);

  const save = (next: number) => {
    const size = clamp(next);
    setWidth(size);
    try {
      window.localStorage.setItem(SIZE_KEY, String(size));
    } catch {
      // Private mode: the size lasts as long as the page does.
    }
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, width, moved: false };
  };
  const onPointerMove = (e: PointerEvent) => {
    const from = drag.current;
    if (!from) return;
    // The bar sits at the bottom, so up and right make it bigger.
    const across = e.clientX - from.x;
    const up = from.y - e.clientY;
    const by = Math.abs(across) > Math.abs(up) ? across : up;
    if (Math.abs(by) > 4) from.moved = true;
    if (from.moved) setWidth(clamp(from.width + by));
  };
  const onPointerUp = () => {
    const from = drag.current;
    drag.current = null;
    if (from) save(from.moved ? width : width < ROOMY ? LARGE : START);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowUp: 24, ArrowRight: 24, ArrowDown: -24, ArrowLeft: -24 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    save(width + step);
  };

  return (
    <div
      className="camera-tile"
      hidden={!isOn}
      data-large={width >= ROOMY}
      style={{ inlineSize: width }}
      role="slider"
      tabIndex={0}
      aria-label={t('Camera size', 'Camera ka size')}
      aria-valuemin={MIN}
      aria-valuemax={maxWidth()}
      aria-valuenow={width}
      title={t('Drag to resize. Tap for small or large.', 'Size badalne ke liye kheencho. Chhota ya bada karne ke liye tap karo.')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (drag.current = null)}
      onKeyDown={onKeyDown}
    >
      <video ref={videoRef} muted playsInline />
      <Scaling size={15} aria-hidden="true" />
    </div>
  );
}
