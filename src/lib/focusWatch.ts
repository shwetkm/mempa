/** What one look through the camera found. No image is kept, only these few facts. */
export type Look = {
  face: boolean;
  person: boolean;
  phone: boolean;
  /** Where head and eyes point together, in degrees; 0 is straight at the camera. Right and up are positive. */
  across: number;
  up: number;
  eyesClosed: boolean;
};
export type FocusState = 'here' | 'away' | 'turned' | 'down' | 'asleep' | 'phone';
/** What else is known at that moment */
export type Setting = {
  /** A printed book lies below the camera, so looking down is reading */
  isPaper: boolean;
  /** They scrolled, typed or moved the pointer moments ago, so they are at the page whatever the camera thinks */
  isTouching: boolean;
};

/** With the time between looks, this lands at about 2 seconds in all. */
const PATIENCE_MS = 1500;
export const NUDGE_GAP_MS = 60_000;
export const MAX_NUDGES = 5;
/** Phones are small and often half hidden by a hand, so they score low and flicker. */
const PHONE_SCORE = 0.3;
const PHONE_MEMORY_MS = 4000;
/** One or two low-scoring sightings may be a wallet or a remote. */
const PHONE_SIGHTINGS = 3;

/** Cameras sit above, below or beside the page, so directions are judged against how this reader sits. */
const LOOKS_TO_LEARN = 5;
const ASIDE_DEG = 26;
const ABOVE_DEG = 24;
const BELOW_DEG = 30;
/** Before that is learned, only an unmistakable turn counts. */
const CLEARLY_ASIDE_DEG = 45;

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** Turns single looks into a calm answer. A glance out of the window is not a distraction. */
export class FocusWatch {
  state: FocusState = 'here';
  private phoneSeen: number[] = [];
  private firstLooks: Look[] = [];
  private usual: { across: number; up: number } | null = null;
  private lostSince: number | null = null;
  private backLooks = 0;
  private nudges = 0;
  private lastNudge = -Infinity;

  /** It knows how this reader sits, so small turns count too */
  get isSettled() {
    return this.usual !== null;
  }

  /** True while something looks off but it is too early to say so */
  get isUnsure() {
    return this.state === 'here' && (this.lostSince !== null || this.phoneSeen.length > 0);
  }

  /** Talking to Mempa or listening to the book needs no eyes on the page. */
  rest() {
    this.lostSince = null;
    this.phoneSeen = [];
  }

  update(look: Look, now: number, setting: Setting): { changed: boolean; nudge: boolean; lostMs: number } {
    if (look.phone) this.phoneSeen.push(now);
    this.phoneSeen = this.phoneSeen.filter((at) => now - at < PHONE_MEMORY_MS);
    const seen = this.read(look, setting);
    if (seen === 'here') {
      this.learn(look);
      this.lostSince = null;
      if (this.state === 'here') return { changed: false, nudge: false, lostMs: 0 };
      this.backLooks += 1;
      if (this.backLooks < 2) return { changed: false, nudge: false, lostMs: 0 };
      this.state = 'here';
      return { changed: true, nudge: false, lostMs: 0 };
    }
    this.backLooks = 0;
    // The sightings that made sure it is a phone count towards the wait.
    this.lostSince ??= seen === 'phone' ? this.phoneSeen[0] : now;
    const lostMs = now - this.lostSince;
    // A phone just put down is remembered for a moment, but only one still in view counts.
    const isGone = seen === 'phone' && !look.phone;
    if (this.state !== 'here' || lostMs < PATIENCE_MS || isGone) return { changed: false, nudge: false, lostMs };
    this.state = seen;
    const nudge = this.nudges < MAX_NUDGES && now - this.lastNudge >= NUDGE_GAP_MS;
    if (nudge) {
      this.nudges += 1;
      this.lastNudge = now;
    }
    return { changed: true, nudge, lostMs };
  }

  private read(look: Look, { isPaper, isTouching }: Setting): FocusState {
    if (this.phoneSeen.length >= PHONE_SIGHTINGS) return 'phone';
    if (isTouching) return 'here';
    if (!look.face && !look.person) return 'away';
    if (!look.face) {
      // Bent over a printed book, the face is hidden. On a screen it means they turned away,
      // unless the camera never managed to find their face at all.
      return isPaper || !this.usual ? 'here' : 'turned';
    }
    if (!this.usual) return Math.abs(look.across) > CLEARLY_ASIDE_DEG ? 'turned' : 'here';
    const across = Math.abs(look.across - this.usual.across);
    const up = look.up - this.usual.up;
    if (across > ASIDE_DEG || up > ABOVE_DEG) return 'turned';
    if (isPaper) return 'here';
    if (up < -BELOW_DEG) return 'down';
    return look.eyesClosed ? 'asleep' : 'here';
  }

  private learn(look: Look) {
    if (!look.face || look.eyesClosed) return;
    if (this.usual) {
      // People shift in their chair, so follow slowly.
      this.usual.across = clamp(this.usual.across + clamp(look.across - this.usual.across, 10) * 0.03, 35);
      this.usual.up = clamp(this.usual.up + clamp(look.up - this.usual.up, 10) * 0.03, 35);
      return;
    }
    this.firstLooks.push(look);
    if (this.firstLooks.length < LOOKS_TO_LEARN) return;
    this.usual = {
      across: clamp(middle(this.firstLooks.map((l) => l.across)), 35),
      up: clamp(middle(this.firstLooks.map((l) => l.up)), 35),
    };
  }
}

/** Eyes swing about this far at full stretch */
const EYE_DEG = 30;
type Shapes = { categoryName: string; score: number }[];

/** Adds where the eyes point to where the head points. */
export function gazeOf(matrix: ArrayLike<number> | undefined, shapes: Shapes): Pick<Look, 'across' | 'up' | 'eyesClosed'> {
  const of = (name: string) => shapes.find((s) => s.categoryName === name)?.score ?? 0;
  const deg = 180 / Math.PI;
  const headAcross = matrix ? Math.atan2(matrix[8], matrix[10]) * deg : 0;
  const headUp = matrix ? Math.asin(clamp(matrix[9], 1)) * deg : 0;
  const eyesAcross = (of('eyeLookOutLeft') - of('eyeLookInLeft') + of('eyeLookInRight') - of('eyeLookOutRight')) / 2;
  const eyesUp = (of('eyeLookUpLeft') + of('eyeLookUpRight') - of('eyeLookDownLeft') - of('eyeLookDownRight')) / 2;
  const lids = Math.min(of('eyeBlinkLeft'), of('eyeBlinkRight'));
  return { across: headAcross + eyesAcross * EYE_DEG, up: headUp + eyesUp * EYE_DEG, eyesClosed: lids > 0.65 };
}

export type Looker = { look: (video: HTMLVideoElement, now: number) => Look; close: () => void };

/** Loads the models from this site and runs them in this browser. Nothing goes over the network after that. */
export async function createLooker(): Promise<Looker> {
  const { FaceLandmarker, FilesetResolver, ObjectDetector } = await import('@mediapipe/tasks-vision');
  const base = `${import.meta.env.BASE_URL}focus`;
  const files = await FilesetResolver.forVisionTasks(base);
  // Pinned to 0.10.32 in package.json: later releases (1.5.0 for one) send usage logs to Google,
  // and camera mode promises that nothing leaves the device.
  const [faces, objects] = await Promise.all([
    FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${base}/face_landmarker.task`, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFacialTransformationMatrixes: true,
      outputFaceBlendshapes: true,
    }),
    ObjectDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${base}/efficientdet_lite0.tflite`, delegate: 'CPU' },
      runningMode: 'VIDEO',
      scoreThreshold: PHONE_SCORE,
      categoryAllowlist: ['person', 'cell phone'],
    }),
  ]);
  return {
    look(video, now) {
      const face = faces.detectForVideo(video, now);
      const found = objects.detectForVideo(video, now).detections.flatMap((d) => d.categories);
      const sees = (name: string, score: number) => found.some((c) => c.categoryName === name && c.score >= score);
      return {
        face: face.faceLandmarks.length > 0,
        person: sees('person', 0.4),
        phone: sees('cell phone', PHONE_SCORE),
        ...gazeOf(face.facialTransformationMatrixes?.[0]?.data, face.faceBlendshapes?.[0]?.categories ?? []),
      };
    },
    close() {
      faces.close();
      objects.close();
    },
  };
}
