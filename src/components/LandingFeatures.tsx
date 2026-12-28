import { CalendarDays, Phone } from 'lucide-react';
import { useT } from '../lib/uiText';

/** What follows each answer on the phone, the calendar for everyone else, and what Mempa learns over time. */
export function LandingFeatures() {
  const t = useT();
  const replies = [
    [t('“Yes”', '“Haan”'), t('Open Mempa in your browser. Your page is ready, and Mempa is there with you.', 'Browser mein Mempa kholo. Page ready hai, aur Mempa aapke saath hai.')],
    [t('“Call me in 20 minutes”', '“20 minute baad”'), t('It calls again when you asked.', 'Jab bola, tab phir call.')],
    [t('“Not today”', '“Aaj nahi”'), t('No guilt. It calls at your usual time tomorrow.', 'Koi baat nahi. Kal apne time par call.')],
    [t('You miss the call', 'Call miss ho gaya'), t('It tries once more after 5 minutes, then leaves you alone.', '5 minute baad ek baar aur, phir pareshan nahi karti.')],
  ];
  const learns = [
    [t('The right length', 'Sahi time'), t('Starts at 8 minutes. Grows when you do well, shrinks when you are tired.', '8 minute se shuru. Achha chale toh badhta hai, thake ho toh ghat-ta hai.')],
    [t('The right book', 'Sahi book'), t('Picks one from your books that fits your goals. Boring? Say so, and it offers another.', 'Aapki books mein se goal ke hisaab se ek chunti hai. Boring lagi? Bolo, doosri degi.')],
    [t('Your questions', 'Aapke sawaal'), t('Ask what a line means while you read. It answers from your book.', 'Padhte hue kisi line ka matlab poochho. Jawab aapki book se aata hai.')],
    [t('Your words', 'Aapki baatein'), t('Remembers what you said about each book, and asks again before you forget.', 'Har book par aapne kya kaha, yaad rakhti hai, aur bhoolne se pehle phir poochhti hai.')],
  ];
  return (
    <>
      <section className="lp-replies" aria-labelledby="lp-replies">
        <div>
          <h2 id="lp-replies">{t('You decide how the call goes', 'Call par marzi aapki')}</h2>
          <p>
            <Phone size={18} aria-hidden="true" />
            {t('Phone calls reach invited numbers for now. More soon.', 'Phone call abhi chune hue numbers par hi aate hain. Jaldi sabke liye.')}
          </p>
          <p>
            <CalendarDays size={18} aria-hidden="true" />
            {t('Do not want calls? Use a daily calendar reminder instead. It works for everyone today.', 'Call nahi chahiye? Roz ka calendar reminder lagao. Woh abhi sabke liye chalta hai.')}
          </p>
        </div>
        <dl>
          {replies.map(([said, then]) => (
            <div key={said}>
              <dt>{said}</dt>
              <dd>{then}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="lp-learns" aria-labelledby="lp-learns">
        <h2 id="lp-learns">{t('It gets to know how you read', 'Dheere dheere aapko samajhti hai')}</h2>
        <dl>
          {learns.map(([name, what]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
