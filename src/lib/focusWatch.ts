/** What one look through the camera found. No image is kept, only these few facts. */
export type Look = { face: boolean; person: boolean; phone: boolean; /** Head turn in degrees; 0 is facing the screen */ yaw: number };
export type FocusState = 'here' | 'away' | 'turned' | 'phone';

const PATIENCE_MS = 15_000;
const NUDGE_GAP_MS = 2 * 60_000;
const MAX_NUDGES = 3;
/** Phones are small and often half hidden by a hand, so they score low and flicker. */
const PHONE_SCORE = 0.3;
const PHONE_MEMORY_MS = 4000;

const read = (look: Look): FocusState => {
  if (look.phone) return 'phone';
  // Looking down at a printed book hides the face, so a person in view still counts as reading.
  if (!look.face && !look.person) return 'away';
  if (look.face && Math.abs(look.yaw) > 45) return 'turned';
  return 'here';
};

/** Turns single looks into a calm answer. A glance out of the window is not a distraction. */
export class FocusWatch {
  state: FocusState = 'here';
  private phoneSeenAt = -Infinity;
  private lostSince: number | null = null;
  private backLooks = 0;
  private nudges = 0;
  private lastNudge = -Infinity;

  update(look: Look, now: number): { changed: boolean; nudge: boolean; lostMs: number } {
    if (look.phone) this.phoneSeenAt = now;
    const seen = read({ ...look, phone: now - this.phoneSeenAt < PHONE_MEMORY_MS });
    if (seen === 'here') {
      this.lostSince = null;
      if (this.state === 'here') return { changed: false, nudge: false, lostMs: 0 };
      this.backLooks += 1;
      if (this.backLooks < 2) return { changed: false, nudge: false, lostMs: 0 };
      this.state = 'here';
      return { changed: true, nudge: false, lostMs: 0 };
    }
    this.backLooks = 0;
    this.lostSince ??= now;
    const lostMs = now - this.lostSince;
    if (this.state !== 'here' || lostMs < PATIENCE_MS) return { changed: false, nudge: false, lostMs };
    this.state = seen;
    const nudge = this.nudges < MAX_NUDGES && now - this.lastNudge >= NUDGE_GAP_MS;
    if (nudge) {
      this.nudges += 1;
      this.lastNudge = now;
    }
    return { changed: true, nudge, lostMs };
  }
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
      const m = face.facialTransformationMatrixes?.[0]?.data;
      return {
        face: face.faceLandmarks.length > 0,
        person: sees('person', 0.4),
        phone: sees('cell phone', PHONE_SCORE),
        yaw: m ? (Math.atan2(m[8], m[10]) * 180) / Math.PI : 0,
      };
    },
    close() {
      faces.close();
      objects.close();
    },
  };
}
