import { limitCodeOf } from '../lib/sarvamApi';
import { useT } from '../lib/uiText';

/** What went wrong with the voice, in the reader's language when it is the daily limit. */
export function useProblemText() {
  const t = useT();
  return (message: string) => {
    const code = limitCodeOf(message);
    if (code === 'guest')
      return t('That is all the free voice for today. Sign in with Google for more, or keep reading.', 'Aaj ki free voice khatam. Google se sign in karo, ya padhte raho.');
    if (code === 'person') return t('That is all the voice for today. You can keep reading.', 'Aaj ki voice khatam. Padhna jaari rakh sakte ho.');
    if (code === 'site')
      return t('Mempa has talked a lot today and is resting until tomorrow. You can keep reading.', 'Mempa ne aaj bahut baat ki, ab kal baat karegi. Padhna jaari rakh sakte ho.');
    return message;
  };
}
