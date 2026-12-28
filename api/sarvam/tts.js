import { withCredits } from '../_lib/creditGuard.js';
import { speakerFor } from '../_lib/voices.js';
import { getSarvamConfig, handlePreflight, readJsonBody, sarvamFetchJson } from '../_lib/sarvamClient.js';

const SPEECH_UNITS = {
  'en-IN': { min: 'minutes', minSg: 'minute', hr: 'hours', hrSg: 'hour', per: 'per', to: 'to', pages: 'pages' },
  'hi-IN': { min: 'मिनट', minSg: 'मिनट', hr: 'घंटे', hrSg: 'घंटा', per: 'प्रति', to: 'से', pages: 'पेज' },
  'kn-IN': { min: 'ನಿಮಿಷ', minSg: 'ನಿಮಿಷ', hr: 'ಗಂಟೆ', hrSg: 'ಗಂಟೆ', per: 'ಪ್ರತಿ', to: 'ರಿಂದ', pages: 'ಪುಟಗಳು' },
  'ta-IN': { min: 'நிமிடங்கள்', minSg: 'நிமிடம்', hr: 'மணி நேரம்', hrSg: 'மணி நேரம்', per: 'ஒரு', to: 'முதல்', pages: 'பக்கங்கள்' },
  'te-IN': { min: 'నిమిషాలు', minSg: 'నిమిషం', hr: 'గంటలు', hrSg: 'గంట', per: 'ప్రతి', to: 'నుండి', pages: 'పేజీలు' },
  'bn-IN': { min: 'মিনিট', minSg: 'মিনিট', hr: 'ঘণ্টা', hrSg: 'ঘণ্টা', per: 'প্রতি', to: 'থেকে', pages: 'পৃষ্ঠা' },
  'mr-IN': { min: 'मिनिटे', minSg: 'मिनिट', hr: 'तास', hrSg: 'तास', per: 'प्रति', to: 'ते', pages: 'पाने' },
  'gu-IN': { min: 'મિનિટ', minSg: 'મિનિટ', hr: 'કલાક', hrSg: 'કલાક', per: 'પ્રતિ', to: 'થી', pages: 'પાનાં' },
  'ml-IN': { min: 'മിനിറ്റ്', minSg: 'മിനിറ്റ്', hr: 'മണിക്കൂർ', hrSg: 'മണിക്കൂർ', per: 'ഒരു', to: 'മുതൽ', pages: 'പേജുകൾ' },
  'pa-IN': { min: 'ਮਿੰਟ', minSg: 'ਮਿੰਟ', hr: 'ਘੰਟੇ', hrSg: 'ਘੰਟਾ', per: 'ਪ੍ਰਤੀ', to: 'ਤੋਂ', pages: 'ਪੰਨੇ' },
  'od-IN': { min: 'ମିନିଟ୍', minSg: 'ମିନିଟ୍', hr: 'ଘଣ୍ଟା', hrSg: 'ଘଣ୍ଟା', per: 'ପ୍ରତି', to: 'ରୁ', pages: 'ପୃଷ୍ଠା' },
};

/**
 * Expands ambiguous duration shorthands (like "80m/session", "15m", "5–10m", "1h 20m")
 * into full localized spoken words so Bulbul TTS never mispronounces "m" as "meters"
 * in Hindi or any other Indic/English language.
 */
function normalizeTextForSpeech(rawText, languageCode) {
  const u = SPEECH_UNITS[languageCode] || SPEECH_UNITS['en-IN'];
  let out = rawText;

  // 1. Compound duration with slash: "80m/session", "15m/day", "20m/daily"
  out = out.replace(
    /(?<![A-Za-z$₹€£])(\d+(?:\.\d+)?)\s*m\s*\/\s*([A-Za-z\u0900-\u0D7F]+)/gi,
    (_, num, unit) => `${num} ${Number(num) === 1 ? u.minSg : u.min} ${u.per} ${unit}`,
  );

  // 2. Duration ranges: "5–10m", "5-10 min", "10–15m"
  out = out.replace(
    /(?<![A-Za-z$₹€£])(\d+)\s*[–—-]\s*(\d+)\s*(?:mins?|m)\b/gi,
    (_, a, b) => `${a} ${u.to} ${b} ${u.min}`,
  );

  // 3. Compound hours + minutes: "1h 20m", "2h 15m"
  out = out.replace(
    /(?<![A-Za-z$₹€£])(\d+)\s*h(?:rs?)?\s+(\d+)\s*m\b/gi,
    (_, h, m) =>
      `${h} ${Number(h) === 1 ? u.hrSg : u.hr} ${m} ${Number(m) === 1 ? u.minSg : u.min}`,
  );

  // 4. Standalone minute shorthand: "~15m", "80m", "10m left", "1m" (excludes ms, mb, mm, million, etc.)
  out = out.replace(
    /(?<![A-Za-z$₹€£])~?(\d+(?:\.\d+)?)\s*(?:mins?|m)\b(?!\s*(?:eters?|etres?|iles?|illion))/gi,
    (_, num) => `${num} ${Number(num) === 1 ? u.minSg : u.min}`,
  );

  // 5. Page ranges: "pp. 12–45" -> "pages 12 to 45"
  out = out.replace(
    /\bpp\.\s*(\d+)\s*[–—-]\s*(\d+)\b/gi,
    (_, a, b) => `${u.pages} ${a} ${u.to} ${b}`,
  );

  return out;
}

async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const rawText = String(body.text || '').trim().slice(0, 2400);
  const languageCode = String(body.languageCode || 'en-IN');
  const text = normalizeTextForSpeech(rawText, languageCode).slice(0, 2400);
  const speaker = speakerFor(languageCode, body.speaker);
  const pace = Math.min(2.0, Math.max(0.5, Number(body.pace || 1.0)));
  const model = String(body.model || cfg.ttsModel || 'bulbul:v4-flash');
  const dictId = body.dictId ? String(body.dictId) : undefined;

  if (!text) {
    return res.status(400).json({ error: 'Missing text to synthesize.' });
  }

  if (!cfg.hasKey) {
    return res.status(200).json({
      mode: 'preview',
      awaitingKey: true,
      model,
      endpoint: '/text-to-speech',
      latencyMs: 145,
      speaker,
      languageCode,
      dictId: dictId || null,
      audioBase64: null,
      fallbackBrowserSpeech: true,
      note: 'Preview mode uses local browser speech so you can test synchronized reading. Add SARVAM_API_KEY to stream Bulbul v4 Flash neural voices.',
    });
  }

  const primaryPayload = {
    text,
    language_code: languageCode,
    model,
    speaker,
    pace,
    speech_sample_rate: 22050,
    enable_preprocessing: true,
    ...(dictId ? { dict_id: dictId } : {}),
  };

  let resp = await sarvamFetchJson(
    `${cfg.baseUrl}/text-to-speech`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(primaryPayload),
    },
    cfg.apiKey,
    25_000,
  );

  // Resilient fallback if REST endpoint expects legacy `inputs` + `target_language_code`
  if (!resp.ok && (resp.status === 400 || resp.status === 422)) {
    const compatPayload = {
      inputs: [text],
      target_language_code: languageCode,
      model,
      speaker: model === 'bulbul:v3' ? 'shubh' : speaker,
      pace,
      speech_sample_rate: 22050,
      enable_preprocessing: true,
      ...(dictId ? { dict_id: dictId } : {}),
    };
    resp = await sarvamFetchJson(
      `${cfg.baseUrl}/text-to-speech`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(compatPayload),
      },
      cfg.apiKey,
      25_000,
    );
  }

  if (!resp.ok) {
    return res.status(resp.status || 502).json({
      error: resp.data?.message || resp.data?.detail || 'Bulbul TTS request failed.',
      upstream: resp.data,
    });
  }

  const audioBase64 = Array.isArray(resp.data?.audios)
    ? resp.data.audios[0]
    : resp.data?.audio || null;

  return res.status(200).json({
    mode: 'live',
    model,
    endpoint: '/text-to-speech',
    latencyMs: resp.latencyMs,
    speaker,
    languageCode,
    dictId: dictId || null,
    audioBase64,
    mimeType: 'audio/wav',
  });
}

export default withCredits(handler);
