import { withCredits } from '../_lib/creditGuard.js';
import {
  extractJsonObject,
  getSarvamConfig,
  handlePreflight,
  readJsonBody,
  sarvamFetchJson,
} from '../_lib/sarvamClient.js';

async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const { bookTitle = '', excerpt = '', pronunciations: providedPronunciations = null } = body;
  const started = Date.now();

  const defaultMap = {
    'en-IN': {
      Kahneman: 'Kaa-nuh-mun',
      Tversky: 'Tuh-ver-skee',
      Chanakya: 'Chaa-nuk-ya',
      Arthashastra: 'Ur-tha-shaas-tra',
      Antifragile: 'An-tee-fraj-ile',
      Taleb: 'Taa-leb',
      Mempa: 'Mem-pah',
    },
    'hi-IN': {
      System1: 'सिस्टम वन',
      System2: 'सिस्टम टू',
      Heuristics: 'ह्यूरिस्टिक्स',
      Barbell: 'बारबेल',
    },
  };

  if (!cfg.hasKey) {
    return res.status(200).json({
      mode: 'preview',
      awaitingKey: true,
      model: 'bulbul-pronunciation-dictionary',
      endpoint: '/text-to-speech/pronunciation-dictionary',
      latencyMs: 112,
      dictId: 'preview_book_glossary',
      pronunciations: providedPronunciations || defaultMap,
      note: 'Preview pronunciation dictionary ready. Add SARVAM_API_KEY to register live dict_id on Sarvam TTS.',
    });
  }

  let pronunciations = providedPronunciations;

  // Auto-extract tricky proper nouns & Indic terms from the book via Sarvam 105B
  if (!pronunciations && (bookTitle || excerpt)) {
    const llm = await sarvamFetchJson(
      `${cfg.baseUrl}/v2/chat/completions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'sarvam-105b',
          reasoning_effort: 'none',
          response_format: { type: 'json_object' },
          temperature: 0.2,
          max_tokens: 400,
          messages: [
            {
              role: 'system',
              content:
                'Extract up to 8 tricky author names, acronyms, Sanskrit/Indic words, or technical terms from the book passage that TTS might mispronounce. Return ONLY JSON in the shape {"en-IN": {"Word": "Phonetic"}, "hi-IN": {"Word": "देवनागरी या स्पष्ट उच्चारण"}}.',
            },
            {
              role: 'user',
              content: `Book: ${bookTitle}\nPassage: ${String(excerpt).slice(0, 1200)}`,
            },
          ],
        }),
      },
      cfg.apiKey,
      18_000,
    );
    const parsed = extractJsonObject(llm.data?.choices?.[0]?.message?.content);
    if (parsed && (parsed['en-IN'] || parsed['hi-IN'])) {
      pronunciations = parsed;
    }
  }

  if (!pronunciations) pronunciations = defaultMap;

  const dictJson = JSON.stringify({ pronunciations }, null, 2);
  const form = new FormData();
  form.append(
    'file',
    new Blob([dictJson], { type: 'application/json' }),
    'mempa-book-glossary.json',
  );

  const upload = await sarvamFetchJson(
    `${cfg.baseUrl}/text-to-speech/pronunciation-dictionary`,
    { method: 'POST', body: form },
    cfg.apiKey,
    15_000,
  );

  if (!upload.ok) {
    return res.status(upload.status || 502).json({
      error: upload.data?.message || upload.data?.detail || 'Pronunciation dictionary creation failed.',
      pronunciations,
      upstream: upload.data,
    });
  }

  const dictId = upload.data?.dictionary_id || upload.data?.dict_id || upload.data?.id || null;
  return res.status(200).json({
    mode: 'live',
    model: 'bulbul-pronunciation-dictionary',
    endpoint: '/text-to-speech/pronunciation-dictionary',
    latencyMs: Date.now() - started,
    dictId,
    pronunciations,
  });
}

export default withCredits(handler, { membersOnly: true });
