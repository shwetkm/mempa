import { limitCodeOf } from '../lib/sarvamApi';
import { useT } from '../lib/uiText';

/** What went wrong with the voice, in the reader's language when it is a daily limit or the AI is off. */
export function useProblemText() {
  const t = useT();
  return (message: string) => {
    const code = limitCodeOf(message);
    if (code === 'off')
      return t('Mempa’s voice and answers are not switched on here yet. You can still read, plan and tick off chapters.', 'Mempa ki awaaz aur jawab yahan abhi chalu nahi hain. Aap padh sakte ho, plan bana sakte ho aur chapters tick kar sakte ho.');
    if (code === 'plus') return t('This is part of Plus. You can see your plan in Settings.', 'Yeh Plus mein milta hai. Apna plan Settings mein dekho.');
    if (code === 'trial')
      return t('You have used your free talks with Mempa. Reading, your plan and distraction detection stay free. Join Plus in Settings to keep talking.', 'Mempa se free baatcheet khatam. Padhna, plan aur distraction detection free rahenge. Baat jaari rakhne ke liye Settings mein Plus join karo.');
    if (code === 'month') return t('You have used this month’s talks with Mempa. They start again on the 1st.', 'Is mahine ki baatcheet khatam. 1 tareekh se phir shuru.');
    if (code === 'guest')
      return t('That is all the free voice for today. Sign in with Google for more, or keep reading.', 'Aaj ki free voice khatam. Google se sign in karo, ya padhte raho.');
    if (code === 'person') return t('That is all the voice for today. You can keep reading.', 'Aaj ki voice khatam. Padhna jaari rakh sakte ho.');
    if (code === 'site')
      return t('Mempa has talked a lot today and is resting until tomorrow. You can keep reading.', 'Mempa ne aaj bahut baat ki, ab kal baat karegi. Padhna jaari rakh sakte ho.');
    return message;
  };
}
