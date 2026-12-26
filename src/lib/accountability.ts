import type {
  AccountabilityCheckInRecord,
  AccountabilityTriggerReason,
  Book,
  CoachPreferences,
  DailyLogEntry,
  ReadingCommitment,
  ReadingSessionRecord,
} from '../types/mempa';
import { daysUntilDate, formatCommitmentDate, localDateIso } from './commitments';

export type AccountabilityCheckInPrompt = {
  commitment: ReadingCommitment;
  book: Book;
  triggerReason: AccountabilityTriggerReason;
  headline: string;
  body: string;
  missedDate?: string;
};

function wasDateScheduledForCommitment(commitment: ReadingCommitment, isoDate: string): boolean {
  const d = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return false;
  const dow = d.getDay(); // 0=Sun..6=Sat
  if (commitment.cadence === 'daily') return true;
  if (commitment.cadence === 'weekdays') return dow >= 1 && dow <= 5;
  if (commitment.cadence === 'weekends') return dow === 0 || dow === 6;
  if (commitment.cadence === 'three_per_week') return dow === 1 || dow === 3 || dow === 5;
  if (commitment.cadence === 'custom' && commitment.scheduleDays && commitment.scheduleDays.length > 0) {
    return commitment.scheduleDays.includes(dow);
  }
  return false;
}

/**
 * Computes genuine, evidence-based accountability check-ins from actual commitments
 * and actual logged reading activity. Respects user-approved schedules and pauses.
 * Never fabricates missed sessions for commitments created today or when check-ins are off.
 */
export function detectDueAccountabilityCheckIns(params: {
  commitments: ReadingCommitment[];
  books: Book[];
  dailyLog: Record<string, DailyLogEntry>;
  readingSessions: ReadingSessionRecord[];
  checkIns: AccountabilityCheckInRecord[];
  coachPreferences: CoachPreferences;
  knownPatterns?: string[];
}): AccountabilityCheckInPrompt[] {
  const { commitments, books, dailyLog, readingSessions, checkIns, coachPreferences, knownPatterns = [] } = params;
  if (coachPreferences.reminderFrequency === 'off') return [];

  const patternHint = knownPatterns.find((p) =>
    /\b(night|evening|busy|tired|energy|long|pdf|stall|drop|distract|tab|work)\b/i.test(p),
  );

  const today = localDateIso(0);
  const yesterday = localDateIso(-1);
  const skippedSet = new Set(coachPreferences.skippedDates || []);
  const bookMap = new Map(books.map((b) => [b.id, b]));
  const resolvedTodayCommitmentIds = new Set(
    checkIns.filter((ci) => ci.checkinDate === today).map((ci) => ci.commitmentId),
  );

  const prompts: AccountabilityCheckInPrompt[] = [];

  for (const commitment of commitments) {
    if (commitment.status !== 'active' || !commitment.checkInEnabled) continue;
    if (resolvedTodayCommitmentIds.has(commitment.id)) continue;

    const book = bookMap.get(commitment.bookId);
    if (!book || book.archived || book.finished) continue;

    const createdLocalDate = commitment.createdAt ? commitment.createdAt.slice(0, 10) : today;

    // 1. Check if yesterday was a scheduled day AND commitment already existed yesterday
    if (
      createdLocalDate <= yesterday &&
      wasDateScheduledForCommitment(commitment, yesterday) &&
      !skippedSet.has(yesterday)
    ) {
      const readYesterdayLog = (dailyLog[yesterday]?.minutes || 0) > 0;
      const readYesterdaySession = readingSessions.some(
        (s) => s.localDate === yesterday && s.bookId === book.id && s.durationSeconds >= 60,
      );
      if (!readYesterdayLog && !readYesterdaySession) {
        prompts.push({
          commitment,
          book,
          triggerReason: 'missed_session',
          missedDate: yesterday,
          headline: `We didn’t get to “${book.title}” yesterday`,
          body: commitment.obstacle
            ? `Was it a busy day (${commitment.obstacle.toLowerCase()}), or should we make today’s plan a little easier?`
            : patternHint
              ? `Keeping your pattern in mind — “${patternHint.slice(0, 95).replace(/\.$/, '')}” — want to try a calm 5-minute start now or shift the plan?`
              : 'Was it a busy day, or should we make the plan a little easier? No guilt — we can start with 5 quiet minutes or move the date.',
        });
        continue;
      }
    }

    // 2. Check if target completion date is within 2 days and substantial reading remains
    const deltaDays = daysUntilDate(commitment.targetDate);
    if (deltaDays !== null && deltaDays <= 2 && book.progressPct < 85) {
      prompts.push({
        commitment,
        book,
        triggerReason: 'approaching_target',
        headline:
          deltaDays < 0
            ? `Your target date for “${book.title}” passed (${formatCommitmentDate(commitment.targetDate)})`
            : `You planned to finish “${book.title}” by ${formatCommitmentDate(commitment.targetDate)}`,
        body:
          deltaDays < 0
            ? 'Want to pick a calmer new target date together, or pause this commitment for now?'
            : `Shall we make ${Math.min(15, commitment.targetMinutesPerSession)} minutes of progress today, or shift the target date so it stays relaxed?`,
      });
    }
  }

  return prompts;
}
