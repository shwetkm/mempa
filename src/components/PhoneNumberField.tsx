import { useT } from '../lib/uiText';

/** Typing the number and choosing calls is the agreement, so it is spelled out right here. */
export function PhoneNumberField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const t = useT();
  return (
    <div className="phone-call-field">
      <label>
        {t('Your mobile number', 'Aapka mobile number')}
        <span className="phone-call-number">
          <span aria-hidden="true">+91</span>
          <input type="tel" inputMode="tel" autoComplete="tel-national" required value={value} onChange={(e) => onChange(e.target.value)} />
        </span>
      </label>
      <small>
        {t(
          'Mempa will call this number about your reading. If you miss a call, it tries once more after 5 minutes. Stop any time.',
          'Mempa padhne ke liye is number par call karegi. Call miss hua toh 5 minute baad ek baar aur. Jab chaho band karo.',
        )}
      </small>
    </div>
  );
}
