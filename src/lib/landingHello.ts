import { callLine } from './mempaCall';
import type { Lang } from './languages';

/** The first line of the homepage call. Recorded once per language, so a ringing homepage costs nothing until someone replies. */
export const landingHello = (lang: Lang) => ({
  text: callLine(
    'Hello! This is Mempa. What have you been meaning to read?',
    'नमस्ते! मैं Mempa हूँ। ऐसा क्या है जो पढ़ना कब से बाकी है?',
    lang,
  ),
  file: `hello-${lang}.wav`,
});
