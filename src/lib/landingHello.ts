import { callLine } from './mempaCall';
import type { Lang } from './languages';

/** The first line of the homepage call. Recorded once per language, so a ringing homepage costs nothing until someone replies. */
export const landingHello = (lang: Lang) => ({
  text: callLine(
    'Hello! This is Mempa. Which book do you keep meaning to finish?',
    'नमस्ते! मैं Mempa हूँ। ऐसी कौन सी book है जो बार बार अधूरी रह जाती है?',
    lang,
  ),
  file: `hello-${lang}.wav`,
});
