import { useMemo, useState } from 'react';
import { Phone } from 'lucide-react';
import type { CallLogEntry, GuidedSession, VoiceChatSession } from '../types/mempa';
import { tellCalls, type CallStory } from '../lib/callLog';
import { shortTitle } from '../lib/mempaCall';
import { detectIndicScriptClass } from '../lib/indicTypography';
import { useT, useUiLang } from '../lib/uiText';

const FIRST = 5;

type CallLogProps = { calls: CallLogEntry[]; sittings: GuidedSession[]; conversations: VoiceChatSession[]; onClear: () => void };

/** Folded away at the end of Today: each call, what came of it, and what was said. */
export function CallLog({ calls, sittings, conversations, onClear }: CallLogProps) {
  const t = useT();
  const lang = useUiLang();
  const locale = `${lang === 'hinglish' ? 'en' : lang === 'od' ? 'or' : lang}-IN`;
  const [isAll, setIsAll] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const stories = useMemo(() => tellCalls(calls, sittings, conversations), [calls, sittings, conversations]);
  if (!stories.length) return null;

  const when = (iso: string) => new Date(iso).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const answer = ({ outcome }: CallStory) =>
    outcome === 'yes'
      ? t('You said yes', 'Aapne haan kaha')
      : outcome === 'later'
        ? t('You asked for later', 'Aapne baad mein kaha')
        : outcome === 'no'
          ? t('You said not today', 'Aapne aaj ke liye mana kiya')
          : outcome === 'answered'
            ? t('You picked up', 'Aapne phone uthaya')
            : t('You did not pick up', 'Aapne nahi uthaya');
  const read = ({ minutesRead }: CallStory) => {
    const minutes = Math.round(minutesRead);
    if (!minutes) return t('No reading after it', 'Uske baad padha nahi');
    return minutes === 1 ? t('You read for 1 minute after it', 'Uske baad 1 minute padha') : t(`You read for ${minutes} minutes after it`, `Uske baad ${minutes} minute padha`);
  };

  return (
    <details className="today-more call-log">
      <summary>{t('Your calls with Mempa', 'Mempa ke saath aapki calls')}</summary>
      <ol>
        {(isAll ? stories : stories.slice(0, FIRST)).map((call) => (
          <li key={call.id}>
            <p>
              <time dateTime={call.at}>{when(call.at)}</time>
              {call.where === 'phone' && (
                <span>
                  <Phone size={13} aria-hidden="true" /> {t('On your phone', 'Aapke phone par')}
                </span>
              )}
            </p>
            <strong className={detectIndicScriptClass(call.title)}>{shortTitle(call.title)}</strong>
            <p>
              {answer(call)} · <span data-read={call.minutesRead > 0}>{read(call)}</span>
            </p>
            {call.words.length > 0 && (
              <details>
                <summary>{t('What was said', 'Kya baat hui')}</summary>
                <dl>
                  {call.words.map((w) => (
                    <div key={w.id}>
                      <dt>{w.role === 'user' ? t('You', 'Aap') : 'Mempa'}</dt>
                      <dd className={detectIndicScriptClass(w.text)}>{w.text}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
          </li>
        ))}
      </ol>
      <div className="call-log-foot">
        {!isAll && stories.length > FIRST && (
          <button type="button" className="recall-link" onClick={() => setIsAll(true)}>
            {t('Show all calls', 'Saari calls dikhao')}
          </button>
        )}
        <button type="button" className="recall-link" onClick={() => (isClearing ? onClear() : setIsClearing(true))} onBlur={() => setIsClearing(false)}>
          {isClearing ? t('Tap again to clear', 'Hatane ke liye dobara tap karo') : t('Clear this list', 'Yeh list hatao')}
        </button>
      </div>
    </details>
  );
}
