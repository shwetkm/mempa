/**
 * The time someone said, as "HH:MM", in any of Mempa's languages. The model usually fills this in, but not always.
 * Without a word for the part of the day, an hour is taken as evening, which is when people ask to be called.
 */
export const MORNING = /\bam\b|\ba\.m|morning|subah|सुबह|सकाळ|সকাল|સવાર|ਸਵੇਰ|ସକାଳ|காலை|ఉదయ|ಬೆಳಿಗ್ಗೆ|ಬೆಳಗ್ಗೆ|രാവിലെ/iu;
const CLOCK = /(?<![\d:])(\d{1,2})(?::([0-5]\d))?(?![\d:])/u;

export function spokenClockTime(text) {
  // Only a short reply is a time. "I read 10 pages" is not.
  const said = String(text || '');
  if (said.trim().split(/\s+/).length > 8) return null;
  if (/minute|मिनट|page|पेज|chapter/iu.test(said)) return null;
  const found = said.match(CLOCK);
  if (!found) return null;
  let hour = Number(found[1]);
  if (hour > 23) return null;
  if (hour >= 1 && hour <= 11 && !MORNING.test(said)) hour += 12;
  if (hour === 12 && /\bam\b|night|रात|raat/iu.test(said)) hour = 0;
  return `${String(hour).padStart(2, '0')}:${found[2] || '00'}`;
}
