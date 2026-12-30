import { withCredits } from '../_lib/creditGuard.js';
import { getSarvamConfig, handlePreflight, readJsonBody, sarvamFetchJson } from '../_lib/sarvamClient.js';

const PREVIEW_TRANSLATIONS = {
  'hi-IN:modern-colloquial':
    'सरल शब्दों में समझें: हमारा दिमाग दो स्पीड पर काम करता है — एक तेज़ और ऑटोमैटिक (System 1), और दूसरा धीमा लेकिन गहराई से सोचने वाला (System 2)। ज़्यादातर गलतियाँ तब होती हैं जब हम तेज़ अनुमान को ही आखिरी सच मान लेते हैं।',
  'hi-IN:code-mixed':
    'Simple language mein: hamara mind do modes mein chalta hai — System 1 jo fast aur automatic hai, aur System 2 jo slow aur analytical hai. Problem tab aati hai jab System 1 ka quick intuition bina check kiye final decision ban jata hai.',
  'hi-IN:formal':
    'मानव चिंतन दो प्रणालियों में विभाजित है: प्रणाली १ तीव्र, सहज और स्वचालित है, जबकि प्रणाली २ धीमी, विचारशील तथा तार्किक विश्लेषण पर आधारित है।',
  'en-IN:modern-colloquial':
    'In plain English: Knowledge is a friend even in unfamiliar lands, discipline protects clarity, and steady daily practice compounds faster than occasional bursts of effort.',
  'ta-IN:modern-colloquial':
    'எளிய விளக்கம்: நம் மனம் இரண்டு வேகங்களில் செயல்படுகிறது — உடனடி உள்ளுணர்வு (System 1) மற்றும் ஆழமான சிந்தனை (System 2).',
  'kn-IN:modern-colloquial':
    'ಸರಳ ವಿವರಣೆ: ನಮ್ಮ ಮನಸ್ಸು ಎರಡು ವೇಗಗಳಲ್ಲಿ ಕೆಲಸ ಮಾಡುತ್ತದೆ — ವೇಗದ ಸ್ವಯಂಚಾಲಿತ ಅಂದಾಜು (System 1) ಮತ್ತು ನಿಧಾನವಾದ ಆಳವಾದ ಚಿಂತನೆ (System 2).',
  'te-IN:modern-colloquial':
    'సులభంగా చెప్పాలంటే: మన మెదడు రెండు వేగాల్లో పనిచేస్తుంది — వేగవంతమైన ఆలోచన (System 1) మరియు లోతైన విశ్లేషణ (System 2).',
  'bn-IN:modern-colloquial':
    'সহজ কথায়: আমাদের মন দুটি গতিতে কাজ করে — দ্রুত স্বয়ংক্রিয় অনুমান (System 1) এবং ধীর, গভীর বিশ্লেষণ (System 2)।',
  'mr-IN:modern-colloquial':
    'सोप्या भाषेत: आपले मन दोन गतींनी काम करते — झटपट अंतःप्रेरणा (System 1) आणि शांत, सखोल विचार (System 2).',
};

async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const style = String(body.style || 'modern-colloquial');
  const isFormal = style === 'formal';
  const model = isFormal ? 'sarvam-translate:v1' : 'mayura:v1';
  const maxChars = isFormal ? 1950 : 950;
  const input = String(body.input || '').trim().slice(0, maxChars);
  const sourceLanguageCode = String(body.sourceLanguageCode || (isFormal ? 'en-IN' : 'auto'));
  const targetLanguageCode = String(body.targetLanguageCode || 'hi-IN');

  if (!input) {
    return res.status(400).json({ error: 'Missing input text for translation.' });
  }

  if (!cfg.hasKey) {
    const key = `${targetLanguageCode}:${style}`;
    const fallback =
      PREVIEW_TRANSLATIONS[key] ||
      PREVIEW_TRANSLATIONS[`${targetLanguageCode}:modern-colloquial`] ||
      `[Preview ${model} → ${targetLanguageCode}] ${input.slice(0, 180)}…`;
    return res.status(200).json({
      mode: 'preview',
      awaitingKey: true,
      model,
      endpoint: '/translate',
      latencyMs: 138,
      translatedText: fallback,
      sourceLanguageCode,
      targetLanguageCode,
      style,
      note: 'Preview translation shown while SARVAM_API_KEY is unset. Add your Sarvam API key for live Mayura / Sarvam-Translate output across 22 Indian languages.',
    });
  }

  const payload = {
    input,
    source_language_code: isFormal && sourceLanguageCode === 'auto' ? 'en-IN' : sourceLanguageCode,
    target_language_code: targetLanguageCode,
    model,
    mode: isFormal ? 'formal' : style,
    numerals_format: 'international',
  };

  const resp = await sarvamFetchJson(
    `${cfg.baseUrl}/translate`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    cfg.apiKey,
    18_000,
  );

  if (!resp.ok) {
    return res.status(resp.status || 502).json({
      error: resp.data?.message || resp.data?.detail || 'Sarvam translation failed.',
      upstream: resp.data,
    });
  }

  return res.status(200).json({
    mode: 'live',
    model,
    endpoint: '/translate',
    latencyMs: resp.latencyMs,
    translatedText: resp.data?.translated_text || '',
    sourceLanguageCode: resp.data?.source_language_code || sourceLanguageCode,
    targetLanguageCode,
    style,
  });
}

export default withCredits(handler);
