import type { FocusState } from './focusWatch';

type Say = (en: string, hi: string) => string;

/** What Mempa says when a reader drifts off. After changing a line, run `npm run record`, or it goes back to the paid live voice. */
export const nudgeLine = (focus: FocusState, say: Say) =>
  focus === 'phone'
    ? say('Looks like you are on your phone. I have paused the timer, and your page is waiting.', 'लगता है phone हाथ में है। मैंने timer रोक दिया है, आपका page इंतज़ार कर रहा है।')
    : focus === 'turned' || focus === 'down'
      ? say('Your eyes left the page, so I have paused the timer. Come back whenever you like.', 'नज़र page से हट गई, तो मैंने timer रोक दिया है। जब मन हो, वापस आइए।')
      : focus === 'asleep'
        ? say('Your eyes look closed, so I have paused the timer. It is fine to stop for today.', 'लगता है आँखें बंद हैं, तो मैंने timer रोक दिया है। आज यहीं रुकना भी ठीक है।')
        : say('I have paused the timer. Come back whenever you like.', 'मैंने timer रोक दिया है। जब मन हो, वापस आइए।');

/** The first visit's own test of the camera */
export const tryNudgeLine = (say: Say) => say('Now try to get distracted. I will notice.', 'अब ध्यान भटकाकर देखिए। मुझे पता चल जाएगा।');

export const everyNudgeLine = (say: Say) => [...(['phone', 'turned', 'asleep', 'away'] as const).map((focus) => nudgeLine(focus, say)), tryNudgeLine(say)];

/** Named after the exact words and voice, so a recording can never play for a line that has changed. */
export function clipName(languageCode: string, voice: string, text: string) {
  let hash = 2166136261;
  for (const char of `${voice}|${text}`) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
  return `${languageCode.slice(0, 2)}-${(hash >>> 0).toString(36)}`;
}
